# 工具与参数

插件提供两个工具：`upload_file` 与 `upload_info`。

## 一、upload_file

读取本地文件并上传到指定 HTTP 接口，返回接口状态码、响应内容和可选的文件 URL。

### 参数

| 参数 | 必填 | 类型 | 说明 |
|---|---|---|---|
| `file_path` | 是 | string | 本地文件路径，绝对路径或相对当前工作目录；必须位于允许目录内 |
| `upload_url` | 是 | string | 上传接口地址，仅支持 http/https；配置了主机白名单时必须命中 |
| `mode` | 否 | `multipart` \| `raw` | `multipart` 表单上传（默认）；`raw` 直接发送文件原始内容 |
| `method` | 否 | string | HTTP 方法，如 `POST`、`PUT`、`PATCH`；默认 `multipart` 用 `POST`，`raw` 用 `PUT` |
| `content_type` | 否 | string | `raw` 模式的 `Content-Type`，默认按扩展名推断；`multipart` 模式由运行时自动生成，此项被忽略 |
| `field_name` | 否 | string | `multipart` 模式下的表单字段名，默认 `file` |
| `form_fields` | 否 | object | 附带的表单字段，值为字符串 / 数字 / 布尔，例如 `{ "type": "avatar" }` |
| `response_url_path` | 否 | string | 从 JSON 响应中提取文件 URL 的路径，例如 `data.url` |
| `headers` | 否 | object | 额外请求头；鉴权头建议放环境变量 `UPLOAD_HEADERS`，避免写进对话 |
| `timeout_ms` | 否 | number | 本次请求超时毫秒数，缺省取 `UPLOAD_TIMEOUT_MS` |

两种模式只决定**请求体怎么编码**，请求方法与 `Content-Type` 按服务端要求由调用方指定：

| 模式 | 请求体 | 默认方法 | 适用场景 |
|---|---|---|---|
| `multipart` | `multipart/form-data`，文件在 `field_name` 字段，`form_fields` 一并提交 | `POST` | 业务系统的普通上传接口（类似浏览器选文件提交表单） |
| `raw` | 文件原始内容 | `PUT` | 预签名直传地址；也可配合 `method` 用于要求 `POST`/`PATCH` 二进制的接口 |

文件类型（`Content-Type`）按扩展名推断，常见类型：jpg/jpeg、png、gif、webp、svg、pdf、txt、md、json、zip、doc/docx、xls/xlsx、mp4；未知扩展名用 `application/octet-stream`。

### 返回

成功时返回一段 JSON 文本：

```json
{
  "ok": true,
  "status": 200,
  "file": "C:\\Users\\me\\Pictures\\avatar.png",
  "size": 20480,
  "url": "https://cdn.example.com/uploads/avatar.png",
  "response": {
    "code": 0,
    "message": "ok",
    "data": { "url": "https://cdn.example.com/uploads/avatar.png" }
  }
}
```

| 字段 | 说明 |
|---|---|
| `ok` | HTTP 状态是否成功（2xx） |
| `status` | HTTP 状态码 |
| `file` | 实际上传的本地绝对路径 |
| `size` | 文件字节数 |
| `url` | 仅当传了 `response_url_path` 时出现，按路径从响应 JSON 中取出 |
| `response` | 响应 JSON 对象；响应不是 JSON 时为文本前 4000 个字符 |

HTTP 非 2xx 时 `ok` 为 `false`，工具以错误形式返回，内容同上，便于 AI 看到接口原始报错。

配置或校验失败（路径越界、文件不存在、URL 非法、主机不在白名单、超时等）时，返回 `上传失败：<原因>` 的错误信息。

### 示例一：multipart 表单上传

业务接口：`POST http://geo-news.local/api/uploads`，表单字段 `file`，额外字段 `type=avatar`，响应 `{"code":0,"data":{"url":"..."}}`。

```json
{
  "file_path": "C:\\Users\\me\\Pictures\\avatar.png",
  "upload_url": "http://geo-news.local/api/uploads",
  "mode": "multipart",
  "field_name": "file",
  "form_fields": { "type": "avatar" },
  "response_url_path": "data.url"
}
```

拿到返回的 `url` 后，AI 便可把它作为参数继续调用其他工具（例如「设置头像」）。

### 示例二：预签名地址直传

对象存储给了你一个带签名的 `PUT` 地址，直接把文件写进去：

```json
{
  "file_path": "C:\\Users\\me\\Documents\\report.pdf",
  "upload_url": "https://bucket.example.com/report.pdf?X-Signature=...",
  "mode": "raw"
}
```

`raw` 模式一般不需要 `response_url_path`：直传地址的最终 URL 就是 `upload_url` 去掉查询参数后的部分，由调用方自行拼接。

### 示例三：自定义方法与 Content-Type

接口要求 `POST` 原始二进制、`Content-Type: application/octet-stream`：

```json
{
  "file_path": "C:\\Users\\me\\Documents\\report.pdf",
  "upload_url": "https://api.example.com/v1/objects/report.pdf",
  "mode": "raw",
  "method": "POST",
  "content_type": "application/octet-stream"
}
```

`method` 也适用于 `multipart` 模式，例如接口要求 `PATCH` 提交表单时传 `"method": "PATCH"`。

### 示例四：鉴权头放在环境变量

客户端配置里写：

```json
"env": {
  "UPLOAD_HEADERS": "{\"Authorization\":\"Bearer xxx\"}"
}
```

工具调用时只传文件与地址，无需在对话中出现密钥：

```json
{
  "file_path": "C:\\Users\\me\\Pictures\\avatar.png",
  "upload_url": "https://api.example.com/v1/uploads",
  "field_name": "file"
}
```

环境变量里的请求头作为底，工具参数 `headers` 可覆盖同名项，用于个别请求的临时附加头。

## 二、upload_info

无参数。返回当前生效的配置摘要，便于排查「为什么这个路径 / 主机被拒」。

```json
{
  "allowed_dirs": ["C:\\Users\\me\\Pictures"],
  "allowed_hosts": ["geo-news.local", "cdn.example.com"],
  "max_bytes": 52428800,
  "timeout_ms": 60000,
  "header_names": ["Authorization"]
}
```

- `allowed_hosts` 未配置时返回字符串「未限制（任意 http/https 主机）」。
- 只返回请求头**名称**，不返回取值，避免密钥泄露。