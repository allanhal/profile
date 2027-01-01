import { createServer } from "node:http";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const MAX_REDIRECTS = 5;

function isPrivateIPv4(ip) {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

function isPrivateAddress(ip) {
  if (ip.includes(":")) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1" || /^f[cefd]/.test(lower)) return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    return mapped ? isPrivateIPv4(mapped[1]) : false;
  }
  return isPrivateIPv4(ip);
}

// A redirect target is only fetched when it is https (or loopback http for local
// test servers) and never resolves to a private or link-local address.
async function safeTarget(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol === "http:") {
    return host === "127.0.0.1" || host === "::1" || host === "localhost" ? url : null;
  }
  if (url.protocol !== "https:") return null;
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((entry) => entry.address);
  return addresses.length && !addresses.some(isPrivateAddress) ? url : null;
}

export async function checkLink(url, timeout = 8000) {
  try {
    let target = await safeTarget(url);
    if (!target) return { url, status: null };
    for (let hop = 0; ; hop++) {
      const response = await fetch(target, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(timeout),
        headers: { "User-Agent": "Portfolio-Link-Checker/1.0" },
      });
      const status = response.status;
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (status >= 300 && status < 400 && location && hop < MAX_REDIRECTS) {
        target = await safeTarget(new URL(location, target).href);
        if (!target) return { url, status: null };
        continue;
      }
      return { url, status };
    }
  } catch {
    return { url, status: null };
  }
}

export function createStatusServer(urls, { ttl = 900000, check = checkLink } = {}) {
  let cached;
  let expires = 0;
  let pending;

  async function refresh() {
    const queue = [...new Set(urls)];
    const links = [];
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (queue.length) links.push(await check(queue.shift()));
    }));
    cached = { checkedAt: new Date().toISOString(), links };
    expires = Date.now() + ttl;
    return cached;
  }

  function scheduleRefresh() {
    pending ??= refresh().finally(() => { pending = undefined; });
    return pending;
  }

  return createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Type", "application/json");
    if (request.url !== "/api/live-status") {
      response.writeHead(404).end('{"error":"Not found"}');
      return;
    }
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      response.writeHead(405).end('{"error":"Method not allowed"}');
      return;
    }
    try {
      if (!cached) {
        // Cold start: the first visitor waits for the initial check.
        await scheduleRefresh();
      } else if (Date.now() >= expires) {
        // Stale-while-revalidate: serve last known status now, refresh in background.
        scheduleRefresh();
      }
      response.end(JSON.stringify(cached));
    } catch {
      response.writeHead(503).end('{"error":"Link checks unavailable"}');
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = JSON.parse(await readFile(new URL("./data.json", import.meta.url), "utf8"));
  const urls = data.projects.map((project) => project.live).filter(Boolean);
  createStatusServer(urls).listen(3000, "0.0.0.0");
}
