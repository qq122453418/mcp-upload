import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_MAX_BYTES = 50 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 60_000;

function splitList(raw, separator) {
  if (!raw) return [];
  return raw
    .split(separator)
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseHeaders(raw) {
  if (!raw) return {};
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('环境变量 UPLOAD_HEADERS 不是合法 JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('环境变量 UPLOAD_HEADERS 必须是对象，如 {"Authorization":"Bearer xxx"}');
  }
  const headers = {};
  for (const [key, value] of Object.entries(parsed)) {
    headers[key] = String(value);
  }
  return headers;
}

/** 读取当前生效的配置（含默认值）；summary 用于 upload_info 展示，不含请求头取值。 */
export function effectiveConfig() {
  const roots = splitList(process.env.UPLOAD_ALLOWED_DIRS, path.delimiter).map((dir) => path.resolve(dir));
  const allowedDirs = roots.length > 0 ? roots : [process.cwd()];
  const hosts = splitList(process.env.UPLOAD_ALLOWED_HOSTS, ',');
  const maxBytes = Number(process.env.UPLOAD_MAX_BYTES ?? DEFAULT_MAX_BYTES);
  const timeoutMs = Number(process.env.UPLOAD_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);
  const headers = parseHeaders(process.env.UPLOAD_HEADERS);

  return {
    allowedDirs,
    hosts,
    maxBytes: Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : DEFAULT_MAX_BYTES,
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS,
    headers,
    summary: {
      allowed_dirs: allowedDirs,
      allowed_hosts: hosts.length > 0 ? hosts : '未限制（任意 http/https 主机）',
      max_bytes: Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : DEFAULT_MAX_BYTES,
      timeout_ms: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS,
      header_names: Object.keys(headers),
    },
  };
}

/** 校验上传地址：仅 http/https，可选主机白名单（支持子域）。 */
export function assertUploadUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`upload_url 不是合法 URL：${raw}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`upload_url 仅支持 http/https，当前为 ${url.protocol}`);
  }
  const { hosts } = effectiveConfig();
  if (hosts.length > 0) {
    const matched = hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
    if (!matched) {
      throw new Error(`upload_url 主机 ${url.hostname} 不在白名单内（允许：${hosts.join(', ')}）`);
    }
  }
  return url;
}

/** 校验本地文件：必须位于允许目录内、是普通文件、不超过大小上限。 */
export function assertLocalFile(rawPath) {
  const config = effectiveConfig();
  const resolved = path.resolve(rawPath);
  const inAllowed = config.allowedDirs.some(
    (dir) => resolved === dir || resolved.startsWith(`${dir}${path.sep}`),
  );
  if (!inAllowed) {
    throw new Error(`路径不在允许目录内：${resolved}（允许：${config.allowedDirs.join(', ')}）`);
  }

  const stat = fs.statSync(resolved, { throwIfNoEntry: false });
  if (!stat) throw new Error(`文件不存在：${resolved}`);
  if (!stat.isFile()) throw new Error(`不是普通文件：${resolved}`);
  if (stat.size > config.maxBytes) {
    throw new Error(`文件过大：${stat.size} 字节，上限 ${config.maxBytes} 字节`);
  }

  return { path: resolved, name: path.basename(resolved), size: stat.size };
}