#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { assertLocalFile, assertUploadUrl, effectiveConfig } from './security.js';
import { pickValue, sendFile } from './uploader.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const server = new McpServer({ name: 'mcp-upload', version });

server.registerTool(
  'upload_file',
  {
    title: '上传本地文件',
    description:
      '读取本机文件并上传到指定 HTTP 接口。multipart 模式走表单上传（默认，字段名默认为 file）；put 模式直接把文件内容写入预签名地址。返回接口状态码、响应内容和可选的文件 URL。',
    inputSchema: {
      file_path: z.string().describe('本地文件路径，绝对路径或相对当前工作目录'),
      upload_url: z.string().describe('上传接口地址，仅支持 http/https'),
      field_name: z.string().optional().describe('multipart 表单字段名，默认 file'),
      form_fields: z
        .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
        .optional()
        .describe('附带的表单字段，例如 { "type": "avatar" }'),
      mode: z
        .enum(['multipart', 'put'])
        .optional()
        .describe('multipart：表单上传（默认）；put：直接 PUT 文件内容到预签名地址'),
      response_url_path: z
        .string()
        .optional()
        .describe('从 JSON 响应中提取文件 URL 的路径，例如 data.url'),
      headers: z
        .record(z.string(), z.string())
        .optional()
        .describe('额外请求头。鉴权头建议放在环境变量 UPLOAD_HEADERS 中，避免写进对话'),
      timeout_ms: z.number().int().positive().optional().describe('超时毫秒数，默认取 UPLOAD_TIMEOUT_MS'),
    },
  },
  async (args) => {
    try {
      const url = assertUploadUrl(args.upload_url);
      const file = assertLocalFile(args.file_path);
      const config = effectiveConfig();
      const headers = { ...config.headers, ...(args.headers ?? {}) };

      const result = await sendFile({
        file,
        url,
        mode: args.mode ?? 'multipart',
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
    description: '返回当前生效的允许目录、主机白名单、大小与超时限制（不返回请求头取值）。',
    inputSchema: {},
  },
  async () => ({
    content: [{ type: 'text', text: JSON.stringify(effectiveConfig().summary, null, 2) }],
  }),
);

const transport = new StdioServerTransport();
await server.connect(transport);