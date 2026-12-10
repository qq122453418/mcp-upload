# mcp-upload

一个通用的 MCP 上传插件：AI 在对话里把**本地文件路径**和**上传接口地址**作为参数传进来，插件读取本机文件、代你完成上传，并把结果（含可选的文件 URL）返回给 AI，供后续调用其他工具时使用。

只做一件事：**读本地文件 → 上传到指定 HTTP 接口 → 返回结果**。不依赖任何特定业务系统，可与任意支持 MCP 的客户端搭配。

- 源码仓库：<https://gitee.com/coder_home/mcp-upload>
- 问题反馈：<https://gitee.com/coder_home/mcp-upload/issues>

## 为什么需要它

AI 客户端与服务端都读不到你本机的磁盘，也没法自己发 multipart 表单。典型链路是：

1. 业务系统给 AI 一个上传接口（例如 `POST /api/uploads`，返回附件地址）；
2. AI 需要把本机的一个文件传上去，拿到附件 URL；
3. 再用这个 URL 去调用其他业务工具完成任务（比如「把这张图设为头像」）。

第 2 步由本插件完成。

## 快速开始

推荐零安装：不用预装，客户端启动时由 `npx` 自动下载并运行。

```json
{
  "mcpServers": {
    "upload": {
      "command": "npx",
      "args": ["-y", "@fuwang/mcp-upload"],
      "env": {
        "UPLOAD_ALLOWED_DIRS": "C:\\Users\\me\\Pictures",
        "UPLOAD_ALLOWED_HOSTS": "geo-news.local,cdn.example.com",
        "UPLOAD_HEADERS": "{\"Authorization\":\"Bearer xxx\"}"
      }
    }
  }
}
```

也可以全局安装后用命令启动：

```bash
npm install -g @fuwang/mcp-upload
mcp-upload
```

此时配置里的 `"command": "npx", "args": ["-y", "@fuwang/mcp-upload"]` 换成 `"command": "mcp-upload"`。

本地跑源码：

```bash
npm install
node src/index.js
```

完整安装与配置见 [docs/installation.md](docs/installation.md)。

## 工具

| 工具 | 作用 |
|---|---|
| `check_upload` | 上传前预检文件与目标地址，不产生上传动作；返回是否可上传、原因、是否需要用户授权 |
| `upload_file` | 读取本地文件并上传到指定接口，返回状态码、响应内容和可选的文件 URL |
| `upload_info` | 查看当前生效的允许目录、主机白名单、大小与超时限制（不返回请求头取值） |

超出白名单时不会静默放行：客户端支持弹窗确认（MCP elicitation）时由用户在确认框中决定是否放行本次上传；不支持时工具返回说明，AI 需先征得用户同意再以 `allow_outside_whitelist=true` 重试。

参数与调用示例见 [docs/tools.md](docs/tools.md)。

## 安全默认值

| 项 | 默认 | 环境变量 |
|---|---|---|
| 允许读取的目录 | 当前工作目录 | `UPLOAD_ALLOWED_DIRS`（多目录用系统路径分隔符） |
| 允许上传的主机 | 不限制（任意 http/https） | `UPLOAD_ALLOWED_HOSTS`（逗号分隔，自动包含子域） |
| 单文件大小上限 | 50 MB | `UPLOAD_MAX_BYTES` |
| 请求超时 | 60 秒 | `UPLOAD_TIMEOUT_MS` |
| 附加请求头 | 无 | `UPLOAD_HEADERS`（JSON 对象，鉴权头放这里而不是写进对话） |

建议至少配置 `UPLOAD_ALLOWED_DIRS` 与 `UPLOAD_ALLOWED_HOSTS`，把插件限制在你真正需要上传的目录和接口上。详见 [docs/security.md](docs/security.md)。

## 项目结构

```
src/index.js      MCP server 入口，注册 check_upload / upload_file / upload_info
src/security.js   配置读取、目录白名单、主机白名单、大小与超时校验
src/uploader.js   multipart / raw 上传、方法与内容类型可指定、MIME 推断、响应取值
docs/             安装、工具、安全、发布四篇文档
```

## 文档

- [安装与配置](docs/installation.md)
- [工具与参数](docs/tools.md)
- [安全模型](docs/security.md)
- [发布与登记](docs/publishing.md)

## 本地验证

不接客户端也能先自测：

```bash
npx @modelcontextprotocol/inspector node src/index.js
```

在 Inspector 里检查四件事：工具列表有 `check_upload` / `upload_file` / `upload_info`；`upload_info` 返回的允许目录与白名单符合预期；用一个允许目录内的文件调 `upload_file`；再传一个目录外路径，确认 `check_upload` 提示需要授权、直接调用 `upload_file` 会被拒绝或弹确认。

## 要求

- Node.js >= 18（使用原生 `fetch` / `FormData` / `Blob`）
- 上传目标接口支持 `multipart/form-data` 表单，或接收原始文件内容（请求方法与 `Content-Type` 可按服务端要求指定）

## 许可

MIT