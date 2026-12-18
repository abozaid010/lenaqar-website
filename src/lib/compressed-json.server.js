import { gzipSync } from "node:zlib";

/**
 * JSON for large public catalogs, gzipped when the browser accepts it.
 *
 * Route-handler responses leave `next start` uncompressed, and the Hostinger nginx only
 * gzips text/html, so the buy-request form's catalogs (~250 KB) used to travel raw.
 * The compressed body is kept per payload object: the catalog caches return the same
 * object until they refresh, so each refresh is compressed once.
 */
const gzipCache = new WeakMap();

export function acceptsGzip(request) {
  return /\bgzip\b/i.test(request?.headers?.get("accept-encoding") || "");
}

export function compressedJson(request, payload, { headers = {}, cacheKey } = {}) {
  const base = {
    "Content-Type": "application/json; charset=utf-8",
    Vary: "Accept-Encoding",
    ...headers,
  };
  if (!acceptsGzip(request)) {
    return new Response(JSON.stringify(payload), { headers: base });
  }
  const key = cacheKey && typeof cacheKey === "object" ? cacheKey : null;
  let body = key ? gzipCache.get(key) : null;
  if (!body) {
    body = gzipSync(Buffer.from(JSON.stringify(payload)), { level: 6 });
    if (key) gzipCache.set(key, body);
  }
  return new Response(body, {
    headers: { ...base, "Content-Encoding": "gzip", "Content-Length": String(body.length) },
  });
}
