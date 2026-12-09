# 发布到 npm 与 MCP Registry

## 发布前检查

1. `package.json` 的 `name` 在 npm 上是否可用（`npm view mcp-upload`）。
2. 版本号从 `0.1.0` 开始，遵循 semver。
3. 本地 `npm pack --dry-run` 确认打包内容只含 `src`、`docs`、`README.md`。
4. 在客户端里用全局安装方式实际调用一次 `upload_file`。

## 发布 npm 包

```bash
npm login
npm publish --access public
```

发布后用户可直接：

```bash
npm install -g mcp-upload
```

## 登记官方 MCP Registry

1. 在包根目录增加 `server.json`，声明包名、版本与 stdio 传输方式；字段以官方 Registry 当前 schema 为准。
2. 使用 Registry 提供的 CLI 或接口提交，仓库需公开可访问。
3. 审核通过后，Registry 与各目录站可检索到该服务器。

示例（字段以官方文档最新 schema 为准）：

```json
{
  "name": "io.github.<你的用户名>/mcp-upload",
  "description": "通用 MCP 上传工具：读取本地文件并上传到任意 HTTP 接口",
  "version": "0.1.0",
  "packages": [
    {
      "registryType": "npm",
      "identifier": "mcp-upload",
      "version": "0.1.0",
      "transport": { "type": "stdio" }
    }
  ]
}
```

## 第三方目录

Smithery、mcp.so、Glama、PulseMCP 等目录通常提供提交表单或 PR 入口，提交内容为仓库地址 + 一段说明，无人工审核或审核很轻。

## 版本策略

- `0.x`：接口可能调整，参数只增不减。
- `1.0.0` 起：`upload_file` 参数保持向后兼容，新参数以可选形式加入。
- 破坏性变更必须升 minor（0.x）或 major，并在 README 顶部注明迁移方式。

## 不建议现在做的事

- 进 Claude / ChatGPT 官方应用目录：需要公网远程服务、OAuth 授权、隐私政策，属于远程 MCP 形态，与本地 stdio 插件路线不同。
- 全平台打包成 exe / dmg：Node 包已足够，二进制分发留到有明确需求时。