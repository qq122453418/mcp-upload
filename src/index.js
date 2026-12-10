#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { inspectLocalFile, inspectUploadUrl, effectiveConfig } from './security.js';
import { pickValue, sendFile } from './uploader.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const instructions = `mcp-upload 把本机文件上传到 HTTP 接口，解决 AI 读不到本地磁盘的问题。

推荐流程：
1. 首次使用或不确定限制时，先调 upload_info，确认允许目录、主机白名单、大小与超时。
2. 需要先判断可行性时调 check_upload，它不产生上传，按返回的 next_step 决定下一步。
3. 调 upload_file 执行上传，按服务端接口要求选参数：
   - 表单上传（类似浏览器提交）：mode=multipart（默认），method 默认 POST，field_name 为表单字段名（默认 file），附加字段放 form_fields。
   - 预签名地址或原始内容直传：mode=raw，method 默认 PUT；content_type 不填时按扩展名推断。
   - 固定鉴权头放环境变量 UPLOAD_HEADERS；单次临时头用 headers 参数。
4. 响应是 JSON 且需要文件地址时，传 response_url_path（如 data.url），返回结果里的 url 即为提取值。

upload_file 返回 JSON：ok、status、file、size、url（传了 response_url_path 才有）、response。ok=false 时不要用相同参数重试，先看 response 或错误信息修正。

白名单：路径或主机越界时不会静默放行。客户端支持确认框会询问用户；不支持时先向用户说明原因并征得同意，再以 allow_outside_whitelist=true 重试，不要自行放行。`;

const server = new McpServer({ name: 'mcp-upload', version }, { instructions });

/** 收集检查结果中的错误信息与可授权项；只有全部问题都可授权时才值得询问用户。 */
function collectChecks(fileCheck, urlCheck) {
  const results = [fileCheck, urlCheck].filter((item) => !item.ok);
  return {
    violations: results.map((item) => item.error),
    needsConfirmation: results.length > 0 && results.every((item) => item.overridable),
  };
}

/**
 * 通过 MCP elicitation 让客户端弹出确认框，由用户决定是否放行本次上传。
 * 返回 approved / declined / unsupported（客户端不支持弹窗或调用失败）。
 */
async function requestUserConfirmation(violations) {
  const capabilities = server.server.getClientCapabilities?.();
  if (!capabilities?.elicitation) return 'unsupported';

  try {
    const result = await server.server.elicitInput({
      message: [
        '以下上传操作超出当前白名单限制，是否仅本次允许？',
        ...violations.map((item) => `- ${item}`),
      ].join('\n'),
      requestedSchema: {
        type: 'object',
        properties: {
          allow: {
            type: 'boolean',
            title: '允许本次上传',
            description: '仅放行这一次，不修改白名单配置',
          },
        },
        required: ['allow'],
      },
    });
    return result.action === 'accept' && result.content?.allow === true ? 'approved' : 'declined';
  } catch {
    return 'unsupported';
  }
}

server.registerTool(
  'check_upload',
  {
    title: '上传预检',
    description:
      '上传前预检：检查文件与目标地址是否符合白名单和各项限制，不产生任何上传动作。路径或域名不确定、或首次对接某接口时先调用它。返回 uploadable（能否直接传）、needs_user_confirmation、confirmation_dialog_supported（客户端是否支持弹窗）、issues（具体原因）与 next_step（下一步怎么做），按 next_step 执行即可。',
    inputSchema: {
      file_path: z.string().describe('本地文件路径，绝对路径或相对当前工作目录'),
      upload_url: z.string().describe('上传接口地址，仅支持 http/https'),
    },
  },
  async (args) => {
    const fileCheck = inspectLocalFile(args.file_path);
    const urlCheck = inspectUploadUrl(args.upload_url);
    const { violations, needsConfirmation } = collectChecks(fileCheck, urlCheck);
    const capabilities = server.server.getClientCapabilities?.();

    const issues = [];
    if (!fileCheck.ok) issues.push({ scope: 'file', overridable: Boolean(fileCheck.overridable), error: fileCheck.error });
    if (!urlCheck.ok) issues.push({ scope: 'target', overridable: Boolean(urlCheck.overridable), error: urlCheck.error });

    const payload = {
      uploadable: violations.length === 0,
      needs_user_confirmation: needsConfirmation,
      confirmation_dialog_supported: Boolean(capabilities?.elicitation),
      file: fileCheck.ok
        ? { path: fileCheck.file.path, name: fileCheck.file.name, size: fileCheck.file.size }
        : undefined,
      target: urlCheck.ok ? args.upload_url : undefined,
      issues,
      next_step:
        violations.length === 0
          ? '可直接调用 upload_file'
          : needsConfirmation
            ? capabilities?.elicitation
              ? '调用 upload_file，客户端会弹出确认框等待用户授权'
              : '先向用户说明原因并征得同意，再以 allow_outside_whitelist=true 调用 upload_file'
            : '存在无法授权绕过的问题，请先修正文件或地址',
    };

    return {
      content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      isError: false,
    };
  },
);

server.registerTool(
  'upload_file',
  {
    title: '上传本地文件',
    description:
      '读取本机文件并上传到指定 HTTP 接口。mode 决定请求体：multipart 表单上传（默认，字段名 field_name 默认 file，附带字段放 form_fields），raw 直接发送文件原始内容。method 与 content_type 按服务端要求指定，例如普通表单接口用 mode=multipart + method=POST；预签名地址或要求二进制的接口用 mode=raw + method=PUT/POST。返回 JSON：ok、status、file、size、url（传了 response_url_path 时）、response；ok=false 时看 response 中的接口报错，不要原样重试。',
    inputSchema: {
      file_path: z.string().describe('本地文件路径，绝对路径或相对当前工作目录'),
      upload_url: z.string().describe('上传接口地址，仅支持 http/https'),
      field_name: z.string().optional().describe('multipart 表单字段名，默认 file'),
      form_fields: z
        .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
        .optional()
        .describe('附带的表单字段，例如 { "type": "avatar" }'),
      mode: z
        .enum(['multipart', 'raw'])
        .optional()
        .describe('multipart：表单上传（默认）；raw：发送文件原始内容'),
      method: z
        .string()
        .regex(/^[A-Za-z]+$/)
        .optional()
        .describe('HTTP 方法，如 POST、PUT、PATCH；默认 multipart 用 POST，raw 用 PUT'),
      content_type: z
        .string()
        .optional()
        .describe('raw 模式的 Content-Type，默认按文件扩展名推断；multipart 模式由运行时自动生成，此项被忽略'),
      response_url_path: z
        .string()
        .optional()
        .describe('从 JSON 响应中提取文件 URL 的路径，例如 data.url'),
      headers: z
        .record(z.string(), z.string())
        .optional()
        .describe('额外请求头。鉴权头建议放在环境变量 UPLOAD_HEADERS 中，避免写进对话'),
      timeout_ms: z.number().int().positive().optional().describe('超时毫秒数，默认取 UPLOAD_TIMEOUT_MS'),
      allow_outside_whitelist: z
        .boolean()
        .optional()
        .describe('仅在用户明确同意后设为 true：跳过目录与主机白名单。文件不存在、非普通文件、超限等硬性校验仍会执行'),
    },
  },
  async (args) => {
    try {
      let fileCheck = inspectLocalFile(args.file_path);
      let urlCheck = inspectUploadUrl(args.upload_url);

      const blocking = [fileCheck, urlCheck]
        .filter((item) => !item.ok && !item.overridable)
        .map((item) => item.error);
      if (blocking.length > 0) {
        return {
          content: [{ type: 'text', text: `上传未执行：\n${blocking.join('\n')}` }],
          isError: true,
        };
      }

      const { violations } = collectChecks(fileCheck, urlCheck);
      if (violations.length > 0 && !args.allow_outside_whitelist) {
        const outcome = await requestUserConfirmation(violations);
        if (outcome !== 'approved') {
          const hint =
            outcome === 'declined'
              ? '用户已拒绝本次上传，未执行任何操作。'
              : '客户端不支持弹窗确认，请先向用户说明原因并征得同意，再以 allow_outside_whitelist=true 重试。';
          return {
            content: [{ type: 'text', text: `上传未执行：\n${violations.join('\n')}\n\n${hint}` }],
            isError: true,
          };
        }
      }

      if (violations.length > 0) {
        fileCheck = inspectLocalFile(args.file_path, { skipWhitelist: true });
        urlCheck = inspectUploadUrl(args.upload_url, { skipWhitelist: true });
        const blockingAfter = [fileCheck, urlCheck].filter((item) => !item.ok).map((item) => item.error);
        if (blockingAfter.length > 0) {
          return {
            content: [{ type: 'text', text: `上传未执行：\n${blockingAfter.join('\n')}` }],
            isError: true,
          };
        }
      }

      const file = fileCheck.file;
      const config = effectiveConfig();
      const headers = { ...config.headers, ...(args.headers ?? {}) };

      const result = await sendFile({
        file,
        url: urlCheck.url,
        mode: args.mode ?? 'multipart',
        method: args.method ? args.method.toUpperCase() : undefined,
        contentType: args.content_type,
        fieldName: args.field_name ?? 'file',
        formFields: args.form_fields ?? {},
        headers,
        timeoutMs: args.timeout_ms ?? config.timeoutMs,
      });

      const payload = {
        ok: result.ok,
        status: result.status,
        file: file.path,
        size: file.size,
        url: args.response_url_path ? pickValue(result.json, args.response_url_path) : undefined,
        response: result.json ?? result.body.slice(0, 4000),
      };

      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        isError: !result.ok,
      };
    } catch (error) {
      return {
        content: [{ type: 'text', text: `上传失败：${error.message}` }],
        isError: true,
      };
    }
  },
);

server.registerTool(
  'upload_info',
  {
    title: '查看上传配置',
    description:
      '查看当前生效的允许目录、主机白名单、大小与超时限制（不返回请求头取值）。首次使用、或遇到「路径/主机被拒」时先调用，用于确认限制范围。',
    inputSchema: {},
  },
  async () => ({
    content: [{ type: 'text', text: JSON.stringify(effectiveConfig().summary, null, 2) }],
  }),
);

const transport = new StdioServerTransport();
await server.connect(transport);