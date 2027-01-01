// Screen tests for the 3D hero logo. They spawn headless Chrome against a
// local static server that serves the real project files, then assert on the
// results the harness pages write into their DOM (extracted via --dump-dom).
//
//  1. geometry-harness.html — the ported traceGlyphShapes must produce
//     byte-identical traced geometry to the verbatim logo-lab original
//     (harness/logo-lab-trace-reference.js) in the same engine, and the
//     production path with real three.js must yield 3 letters / 2 holes.
//  2. site-harness.html — the real index.html must boot, render the hero, and
//     mount the logo (window.__logo3d status hook).
//
// Skipped gracefully when no Chrome/Chromium binary is available.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, dirname, extname, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const ROOT = dirname(fileURLToPath(import.meta.url));

// ---- Chrome discovery -----------------------------------------------------------------

function findChrome() {
  const candidates = [];
  const playwrightBase = join(homedir(), "Library", "Caches", "ms-playwright");
  if (existsSync(playwrightBase)) {
    let entries = [];
    try {
      entries = readdirSync(playwrightBase);
    } catch {}
    for (const entry of entries) {
      for (const rel of [
        "chrome-headless-shell-mac-arm64/chrome-headless-shell",
        "chrome-headless-shell-mac-x64/chrome-headless-shell",
      ]) {
        candidates.push({ path: join(playwrightBase, entry, rel), headlessShell: true });
      }
    }
  }
  candidates.push({
    path: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headlessShell: false,
  });
  return candidates.find((candidate) => existsSync(candidate.path)) || null;
}

// ---- static server ----------------------------------------------------------------------

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};

function serve(root) {
  const server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      const filePath = normalize(join(root, pathname));
      if (filePath !== root && !filePath.startsWith(root + sep)) {
        res.writeHead(403).end("forbidden");
        return;
      }
      const body = await readFile(filePath);
      res.writeHead(200, {
        "Content-Type": MIME[extname(filePath)] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      res.end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

// ---- chrome runner ----------------------------------------------------------------------

function runChrome(binary, url, { virtualTime = 20000, timeoutMs = 120000, userDataDir } = {}) {
  return new Promise((resolve, reject) => {
    const args = [
      `--user-data-dir=${userDataDir}`,
      `--virtual-time-budget=${virtualTime}`,
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--enable-unsafe-swiftshader",
      "--dump-dom",
      url,
    ];
    if (binary.headlessShell) {
      args.unshift("--no-sandbox");
    } else {
      args.unshift("--headless=new", "--no-sandbox");
    }
    const child = spawn(binary.path, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`chrome timed out after ${timeoutMs}ms for ${url}`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", () => {
      clearTimeout(timer);
      resolve({ stdout, stderr });
    });
  });
}

function decodeEntities(text) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function extractPre(dom, id) {
  const match = dom.match(new RegExp(`<pre id="${id}">([\\s\\S]*?)</pre>`));
  return match ? decodeEntities(match[1]) : null;
}

// ---- tests --------------------------------------------------------------------------------

test("screen: ported glyph tracing is byte-identical to the logo-lab original", async (t) => {
  const binary = findChrome();
  if (!binary) {
    t.skip("no Chrome/Chromium binary found (playwright cache or /Applications)");
    return;
  }
  const userDataDir = await mkdtemp(join(tmpdir(), "logo3d-chrome-"));
  const server = await serve(ROOT);
  try {
    const { stdout } = await runChrome(
      binary,
      `http://127.0.0.1:${server.address().port}/harness/geometry-harness.html`,
      { virtualTime: 15000, userDataDir }
    );
    const raw = extractPre(stdout, "out");
    assert.ok(raw && raw !== "PENDING", "geometry harness produced no result");
    const data = JSON.parse(raw);
    if (data.verdict !== "IDENTICAL") {
      const ref = JSON.stringify(data.reference);
      const port = JSON.stringify(data.port);
      let at = 0;
      while (at < Math.min(ref.length, port.length) && ref[at] === port[at]) at++;
      assert.fail(
        `traced geometry diverges from the logo-lab original (${data.verdict})\n` +
          `first difference at char ${at}:\n  ref:  ${ref.slice(Math.max(0, at - 60), at + 60)}\n  port: ${port.slice(Math.max(0, at - 60), at + 60)}`
      );
    }
    assert.deepEqual(data.realThree, { letters: 3, holes: 2, built: 3 });
    assert.equal(data.reference.shapes.length, 3);
    assert.deepEqual(
      data.reference.shapes.map((shape) => shape.outer.length),
      [2000, 2776, 2356],
      "trace point counts changed — font metrics may have shifted; review before accepting"
    );
  } finally {
    server.close();
    await rm(userDataDir, { recursive: true, force: true });
  }
});

test("screen: the real site boots and mounts the 3D hero logo", async (t) => {
  const binary = findChrome();
  if (!binary) {
    t.skip("no Chrome/Chromium binary found (playwright cache or /Applications)");
    return;
  }
  const userDataDir = await mkdtemp(join(tmpdir(), "logo3d-chrome-"));
  const server = await serve(ROOT);
  try {
    const { stdout } = await runChrome(
      binary,
      `http://127.0.0.1:${server.address().port}/harness/site-harness.html`,
      { virtualTime: 20000, userDataDir }
    );
    const raw = extractPre(stdout, "out");
    assert.ok(raw && raw !== "PENDING", "site harness produced no result");
    assert.ok(raw.startsWith("RESULT:"), "site harness result malformed");
    const report = JSON.parse(raw.slice("RESULT:".length));

    assert.deepEqual(report.harnessErrors, [], "harness recorded page errors");
    assert.ok(report.iframeLoaded, "index.html never finished loading");
    assert.ok(report.bootCompleted, "boot sequence did not run");
    assert.ok(report.contentVisible, "hero content never became visible");
    assert.ok(
      report.profileMain.exists && report.profileMain.hasPhoto && report.profileMain.hasName,
      `hero not rendered: ${JSON.stringify(report.profileMain)}`
    );
    assert.ok(
      report.logoCanvas.exists && report.logoCanvas.inWrap,
      `logo canvas missing from .hero-logo-wrap: ${JSON.stringify(report.logoCanvas)}`
    );
    assert.ok(report.logo3d, "logo3d.js never reported a mount status (module failed to run?)");
    assert.ok(
      ["webgl", "flat"].includes(report.logo3d.status),
      `unexpected logo status: ${JSON.stringify(report.logo3d)}`
    );
    if (report.logo3d.status === "webgl") {
      assert.equal(report.logoCanvas.width, 90, "WebGL canvas should stay 90x90");
      assert.equal(report.logoCanvas.height, 90);
      assert.equal(report.logo3d.letters, 3, "WebGL trace produced the wrong letter count");
      assert.equal(report.logo3d.holes, 2, "WebGL trace produced the wrong hole count");
    } else {
      // the flat fallback replaces the canvas with a 480x480 2D render
      assert.equal(report.logoCanvas.width, 480);
      assert.equal(report.logoCanvas.height, 480);
      assert.ok(report.logo3d.reason, "flat fallback did not record a reason");
    }
  } finally {
    server.close();
    await rm(userDataDir, { recursive: true, force: true });
  }
});