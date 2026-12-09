# 发布到 npm 与 MCP Registry

## 发布前检查

1. `package.json` 的 `name` 在 npm 上是否可用（`npm view @fuwang/mcp-upload`）。
2. 版本号从 `0.1.0` 开始，遵循 semver。
3. 本地 `npm pack --dry-run` 确认打包内容只含 `src`、`docs`、`README.md`。
4. 在客户端里用全局安装方式实际调用一次 `upload_file`。
5. 只在 `main` 分支发布：`git status` 干净、`git branch --show-current` 为 `main`，日常改动必须已经合入。
6. 版本号一致：`package.json`、`server.json`（落地后）、README/CHANGELOG 中的版本必须相同。

## 发布 npm 包

推荐用仓库脚本，它会卡住分支、工作区、tag、版本占用与打包内容，并强制走官方源（项目 `.npmrc` 指向镜像，直接用 `npm publish` 会失败）：

```bash
npm run release -- --dry-run   # 只检查，不发布
npm run release                # 输入版本号确认后发布，并打本地 tag
```

脚本不会自动改版本号，发版前先手动更新 `package.json` 的 `version` 并提交。

需要手动排查时，再用原始命令：

```bash
npm login --registry=https://registry.npmjs.org
npm publish --registry=https://registry.npmjs.org --access public
```

发布后回读验证：

```bash
npm view @fuwang/mcp-upload version   # 应等于本次发布版本
```

再在干净环境 `npm install -g @fuwang/mcp-upload` 后实际调用一次 `upload_file`，确认线上包可用。

发布后用户可直接：

```bash
npm install -g @fuwang/mcp-upload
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
      "identifier": "@fuwang/mcp-upload",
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