import fs from 'node:fs/promises';
import path from 'node:path';

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.mp4': 'video/mp4',
};

export function guessMime(filePath) {
  return MIME_BY_EXT[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * 发送文件：multipart 走表单（默认），put 直接写文件内容（用于预签名地址）。
 * 返回 { ok, status, body, json }，json 仅在响应是 JSON 时有值。
 */
export async function sendFile({ file, url, mode, fieldName, formFields, headers, timeoutMs }) {
  const buffer = await fs.readFile(file.path);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let response;

    if (mode === 'put') {
      response = await fetch(url, {
        method: 'PUT',
        body: buffer,
        headers: { 'Content-Type': guessMime(file.path), ...headers },
        signal: controller.signal,
      });
    } else {
      const form = new FormData();
      for (const [key, value] of Object.entries(formFields ?? {})) {
        form.append(key, String(value));
      }
      form.append(fieldName, new Blob([buffer], { type: guessMime(file.path) }), file.name);
      response = await fetch(url, {
        method: 'POST',
        body: form,
        headers,
        signal: controller.signal,
      });
    }

    const body = await response.text();
    let json;
    try {
      json = JSON.parse(body);
    } catch {
      json = undefined;
    }

    return { ok: response.ok, status: response.status, body, json };
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error(`请求超时（${timeoutMs}ms）`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** 按 "data.url" 这类路径从响应对象里取值。 */
export function pickValue(source, pathExpr) {
  if (source == null) return undefined;
  return pathExpr
    .split('.')
    .filter(Boolean)
    .reduce((acc, key) => (acc == null ? acc : acc[key]), source);
}