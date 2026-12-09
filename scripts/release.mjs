#!/usr/bin/env node
/**
 * 最小发布脚本：只做校验、发布、回读与打 tag，不自动改版本号。
 *
 *   npm run release              交互确认后发布，并在本地打 tag
 *   npm run release -- --yes     跳过确认
 *   npm run release -- --dry-run 只跑检查与打包预览，不发布、不打 tag
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';

const REGISTRY = 'https://registry.npmjs.org';
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const tag = `v${pkg.version}`;
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const skipConfirm = args.includes('--yes') || dryRun;

function fail(message) {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

function ok(message) {
  console.log(`✓ ${message}`);
}

function execFile(file, fileArgs, { inherit = false, shell = false } = {}) {
  return spawnSync(file, fileArgs, {
    stdio: inherit ? 'inherit' : 'pipe',
    encoding: 'utf8',
    shell,
  });
}

function git(...cmdArgs) {
  const result = execFile('git', cmdArgs);
  if (result.error || result.status !== 0) {
    fail(`git ${cmdArgs.join(' ')} 失败：${(result.stderr || result.error?.message || '').trim()}`);
  }
  return (result.stdout || '').trim();
}

function npm(cmdArgs, { inherit = false, allowFail = false } = {}) {
  const base = process.env.npm_execpath
    ? { file: process.execPath, prefix: [process.env.npm_execpath], shell: false }
    : {
        file: process.platform === 'win32' ? 'npm.cmd' : 'npm',
        prefix: [],
        shell: process.platform === 'win32',
      };
  const result = execFile(base.file, [...base.prefix, ...cmdArgs], { inherit, shell: base.shell });
  if (!allowFail && (result.error || result.status !== 0)) {
    fail(`npm ${cmdArgs.join(' ')} 失败：${(result.stderr || result.error?.message || '').trim()}`);
  }
  return result;
}

// dist-tags 走独立接口，通常比完整包索引更早可见，用于回读兜底
async function readDistTag(name) {
  const encoded = name.split('/').map(encodeURIComponent).join('%2f');
  try {
    const response = await fetch(`${REGISTRY}/-/package/${encoded}/dist-tags`, {
      headers: { 'user-agent': 'mcp-upload-release' },
    });
    if (!response.ok) return '';
    const tags = await response.json();
    return tags.latest || '';
  } catch {
    return '';
  }
}

console.log(`发布目标：${pkg.name}@${pkg.version} → ${REGISTRY}${dryRun ? '（dry-run）' : ''}`);

const branch = git('branch', '--show-current');
if (branch !== 'main') fail(`当前分支是 ${branch}，发布只允许在 main 上执行`);

const dirty = git('status', '--porcelain');
if (dirty) fail(`工作区不干净，先提交或还原：\n${dirty}`);
ok('分支为 main，工作区干净');

if (git('tag', '--list', tag)) fail(`tag ${tag} 已存在`);
ok(`tag ${tag} 未被占用`);

const versionsResult = npm(['view', pkg.name, 'versions', '--json', '--registry', REGISTRY], {
  allowFail: true,
});
let versions = [];
try {
  const parsed = JSON.parse((versionsResult.stdout || '').trim());
  versions = Array.isArray(parsed) ? parsed : [parsed];
} catch {
  versions = [];
}
if (versions.includes(pkg.version)) fail(`${pkg.name}@${pkg.version} 已存在于 npm 官方源`);
ok(`版本 ${pkg.version} 尚未发布`);

const packResult = npm(['pack', '--dry-run', '--json', '--registry', REGISTRY]);
let packed;
try {
  packed = JSON.parse(packResult.stdout)[0];
} catch {
  fail('无法解析 npm pack --dry-run 的输出');
}
const files = packed.files.map((file) => file.path);
for (const required of ['package.json', 'README.md', 'src/index.js']) {
  if (!files.includes(required)) fail(`打包内容缺少 ${required}`);
}
ok(`打包内容 ${files.length} 个文件，解压后 ${(packed.unpackedSize / 1024).toFixed(1)} kB`);

if (dryRun) {
  console.log('· dry-run：跳过登录检查与发布');
} else {
  const whoami = npm(['whoami', '--registry', REGISTRY], { allowFail: true });
  const user = (whoami.stdout || '').trim();
  if (whoami.status !== 0 || !user) {
    fail(`npm 未登录官方源。先执行：npm login --registry=${REGISTRY}`);
  }
  ok(`已登录 npm：${user}`);
}

if (!skipConfirm) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`输入版本号 ${pkg.version} 确认发布：`);
  rl.close();
  if (answer.trim() !== pkg.version) fail('已取消发布');
}

if (dryRun) {
  console.log('\n干跑结束：检查全部通过，未发布、未打 tag。');
  process.exit(0);
}

console.log('\n▶ npm publish');
npm(['publish', '--registry', REGISTRY, '--access', 'public'], { inherit: true });

let online = '';
for (let attempt = 0; attempt < 5; attempt += 1) {
  const view = npm(['view', `${pkg.name}@${pkg.version}`, 'version', '--registry', REGISTRY], {
    allowFail: true,
  });
  online = (view.stdout || '').trim();
  if (online === pkg.version) break;
  await new Promise((resolve) => setTimeout(resolve, 2000));
}
if (online === pkg.version) {
  ok(`官方源回读版本 ${online}`);
} else if ((await readDistTag(pkg.name)) === pkg.version) {
  ok(`官方源 dist-tags 已返回 ${pkg.version}（完整索引仍在 CDN 缓存中）`);
} else {
  console.warn(`\n! npm publish 已返回成功，但官方源索引暂未刷新出 ${pkg.version}`);
  console.warn('  通常是 CDN 延迟，稍后用 npm view 复查即可；继续打 tag。');
}

git('tag', '-a', tag, '-m', tag);
console.log(`\n✔ ${pkg.name}@${pkg.version} 已发布，本地已打 tag ${tag}`);
console.log('  下一步（手动）：git push origin main --follow-tags');