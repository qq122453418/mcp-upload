# 安装与配置

## 一、环境要求

- Node.js **>= 18**
- 任意支持 **stdio MCP** 的客户端：Claude Desktop、Cursor、Cherry Studio、Cline 等

确认版本：

```bash
node -v
```

低于 18 会缺少原生 `fetch` / `FormData` / `Blob`，插件无法上传。

## 二、安装方式

### 方式 A：全局安装（推荐）

```bash
npm install -g @fuwang/mcp-upload
mcp-upload
```

安装后 `mcp-upload` 就是可执行命令，客户端里直接用这个名字启动。

### 方式 B：本地克隆后运行

```bash
git clone <仓库地址> mcp-upload
cd mcp-upload
npm install
node src/index.js
```

客户端里 `command` 填 `node`，`args` 填 `src/index.js` 的绝对路径。

### 方式 C：npx 免安装

```bash
npx -y @fuwang/mcp-upload
```

客户端里 `command` 填 `npx`，`args` 填 `["-y", "@fuwang/mcp-upload"]`。每次启动会检查更新，首次略慢。

## 三、客户端配置

### Claude Desktop

配置文件位置：

- Windows：`%APPDATA%\Claude\claude_desktop_config.json`
- macOS：`~/Library/Application Support/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "upload": {
      "command": "mcp-upload",
      "env": {
        "UPLOAD_ALLOWED_DIRS": "C:\\Users\\me\\Pictures;C:\\Users\\me\\Documents",
        "UPLOAD_ALLOWED_HOSTS": "geo-news.local,cdn.example.com",
        "UPLOAD_HEADERS": "{\"Authorization\":\"Bearer xxx\"}"
      }
    }
  }
}
```

Windows 上多目录用 `;` 分隔，macOS / Linux 用 `:`。

### Cursor

在 `~/.cursor/mcp.json`（或项目内 `.cursor/mcp.json`）中登记同上结构：

```json
{
  "mcpServers": {
    "upload": {
      "command": "mcp-upload",
      "env": {
        "UPLOAD_ALLOWED_DIRS": "/Users/me/Pictures"
      }
    }
  }
}
```

配置后重启客户端，在工具列表里应能看到 `check_upload`、`upload_file` 与 `upload_info`。

## 四、环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `UPLOAD_ALLOWED_DIRS` | 当前工作目录 | 允许读取的目录，多个用系统路径分隔符（Windows `;`，macOS/Linux `:`） |
| `UPLOAD_ALLOWED_HOSTS` | 不限制 | 允许上传的主机，逗号分隔；填 `example.com` 会自动放行 `a.example.com` 等子域 |
| `UPLOAD_MAX_BYTES` | `52428800`（50 MB） | 单文件大小上限（字节） |
| `UPLOAD_TIMEOUT_MS` | `60000` | 单次上传请求超时（毫秒） |
| `UPLOAD_HEADERS` | 无 | 附加请求头，JSON 对象字符串，如 `{"Authorization":"Bearer xxx"}` |

注意：

- `UPLOAD_ALLOWED_DIRS` 不配置时只允许读**启动时的工作目录**，换成绝对路径更稳。
- `UPLOAD_HEADERS` 必须是合法 JSON 对象，否则工具调用会直接报配置错误。
- 鉴权头放环境变量，不要作为工具参数从对话里传，避免密钥出现在聊天记录中。

## 五、验证

1. 启动客户端，确认工具列表里有 `check_upload`、`upload_file`、`upload_info`。
2. 先调用 `upload_info`，应返回当前生效的配置，例如：

```json
{
  "allowed_dirs": ["C:\\Users\\me\\Pictures"],
  "allowed_hosts": ["geo-news.local", "cdn.example.com"],
  "max_bytes": 52428800,
  "timeout_ms": 60000,
  "header_names": ["Authorization"]
}
```

3. 让 AI 上传一个允许目录内的小文件到你的接口，观察返回的 `status` 与 `url`。
4. 再故意传一个目录外的路径，应收到「路径不在允许目录内」的错误——说明白名单生效。

## 六、常见问题

**启动就报 `UPLOAD_HEADERS 不是合法 JSON`**
检查 JSON 引号转义。Windows 配置文件里内层引号要写成 `\"`。

**报 `文件不存在` / `不是普通文件`**
路径写错，或指向了目录、符号链接目标不可访问。用绝对路径重试。

**报 `路径不在允许目录内`**
把该目录加进 `UPLOAD_ALLOWED_DIRS`，或把相对路径改成允许目录下的绝对路径。

**报 `upload_url 主机 ... 不在白名单内`**
目标主机不在 `UPLOAD_ALLOWED_HOSTS`。把域名加进去（含所需子域），或不设该项以放开限制。

**上传成功但拿不到 URL**
接口返回结构不是 JSON，或返回字段路径不同。用 `response_url_path` 指定取值路径（如 `data.url`），或先看工具返回的 `response` 原样内容。

**超时**
调大 `UPLOAD_TIMEOUT_MS`，或改用 `raw` 模式直传预签名地址绕过业务接口。