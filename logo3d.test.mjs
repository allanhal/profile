// Unit tests for the 3D hero logo (logo3d.js) and its static wiring.
// Pure Node — no browser needed. Browser/screen-level tests live in
// browser.test.mjs (they verify traced geometry against the logo-lab
// original and boot the real site in headless Chrome).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { smooth, signedArea, toWorld, traceGlyphShapes, mountLogo3D } from "./logo3d.js";

const ROOT = dirname(fileURLToPath(import.meta.url));

// ---- module surface ----------------------------------------------------------------

test("logo3d.js is importable in Node and exports its API", () => {
  assert.equal(typeof mountLogo3D, "function");
  assert.equal(typeof traceGlyphShapes, "function");
  assert.equal(typeof smooth, "function");
  assert.equal(typeof signedArea, "function");
  assert.equal(typeof toWorld, "function");
});

// ---- smooth(): the function that contained the q[0]/q[1] bug -------------------------

test("smooth keeps x and y components independent (regression: q[0] in y term)", () => {
  // x lives in [0, 10], y in [100, 110]. A component mix-up would put x-scale
  // values (0..10) into y — the exact bug that corrupted the traced "AP".
  const loop = [
    [0, 100],
    [10, 100],
    [10, 110],
    [0, 110],
  ];
  const out = smooth(loop);
  assert.equal(out.length, 16); // 4 points -> 2 passes -> x4
  for (const [x, y] of out) {
    assert.ok(x >= 0 && x <= 10, `x ${x} escaped [0,10]`);
    assert.ok(y >= 100 && y <= 110, `y ${y} escaped [100,110] — component mix-up?`);
  }
});

test("smooth produces exact values for a 2-point loop (two 0.75/0.25 passes)", () => {
  // pass 1: [[2.5,0],[7.5,0],[7.5,0],[2.5,0]]
  // pass 2: each adjacent pair mixed again (all values exact binary fractions)
  assert.deepEqual(smooth([
    [0, 0],
    [10, 0],
  ]), [
    [3.75, 0],
    [6.25, 0],
    [7.5, 0],
    [7.5, 0],
    [6.25, 0],
    [3.75, 0],
    [2.5, 0],
    [2.5, 0],
  ]);
});

test("smooth preserves the mean of a closed loop", () => {
  const loop = [
    [0, 0],
    [10, 2],
    [6, 9],
    [-3, 5],
  ];
  const mean = (pts) => [
    pts.reduce((sum, p) => sum + p[0], 0) / pts.length,
    pts.reduce((sum, p) => sum + p[1], 0) / pts.length,
  ];
  const [mx, my] = mean(loop);
  const [ox, oy] = mean(smooth(loop));
  assert.ok(Math.abs(mx - ox) < 1e-9, `mean x drifted: ${mx} -> ${ox}`);
  assert.ok(Math.abs(my - oy) < 1e-9, `mean y drifted: ${my} -> ${oy}`);
});

test("smooth output stays inside the input bounding box", () => {
  const loop = [
    [2, 3],
    [8, 1],
    [9, 7],
    [4, 9],
    [1, 6],
  ];
  const xs = loop.map((p) => p[0]);
  const ys = loop.map((p) => p[1]);
  for (const [x, y] of smooth(loop)) {
    assert.ok(x >= Math.min(...xs) && x <= Math.max(...xs), `x ${x} out of bounds`);
    assert.ok(y >= Math.min(...ys) && y <= Math.max(...ys), `y ${y} out of bounds`);
  }
});

// ---- signedArea(): winding detection used to orient glyph contours --------------------

test("signedArea: CCW positive, CW negative, degenerate zero", () => {
  assert.equal(signedArea([[0, 0], [1, 0], [1, 1], [0, 1]]), 1); // CCW unit square
  assert.equal(signedArea([[0, 0], [0, 1], [1, 1], [1, 0]]), -1); // CW unit square
  assert.equal(signedArea([[0, 0], [2, 0], [2, 2], [0, 2]]), 4); // scaled
  assert.equal(signedArea([[0, 0], [1, 1], [2, 2]]), 0); // collinear
});

// ---- toWorld(): FACE-space pixels -> world units --------------------------------------

test("toWorld maps the face center to the origin and corners to +/-2", () => {
  assert.deepEqual(toWorld([512, 512]), [0, 0]); // FACE center
  assert.deepEqual(toWorld([0, 0]), [-2, 2]); // top-left
  assert.deepEqual(toWorld([1024, 0]), [2, 2]); // top-right
  assert.deepEqual(toWorld([0, 1024]), [-2, -2]); // bottom-left
  assert.deepEqual(toWorld([1024, 1024]), [2, -2]); // bottom-right
});

// ---- static wiring: HTML, CSS, vendored three.js --------------------------------------

test("index.html wires the logo canvas and module script", async () => {
  const html = await readFile(join(ROOT, "index.html"), "utf8");
  assert.match(html, /<canvas id="logo3d" width="90" height="90"/);
  assert.match(html, /<div class="hero-logo-wrap">/);
  assert.match(html, /<script type="module" src="logo3d\.js"><\/script>/);
});

test("index.css sizes the canvas at 90px and hides the wrap on mobile", async () => {
  const css = await readFile(join(ROOT, "index.css"), "utf8");
  const logoRule = css.slice(css.indexOf("#logo3d"));
  assert.match(logoRule.slice(0, 200), /width:\s*90px/);
  assert.match(logoRule.slice(0, 200), /height:\s*90px/);
  const mediaBlock = css.slice(css.indexOf("@media (max-width: 600px)"));
  assert.match(mediaBlock.slice(0, 600), /\.hero-logo-wrap\s*{\s*display:\s*none/);
});

test("logo3d.js dynamically imports the vendored three.js by relative path", async () => {
  const source = await readFile(join(ROOT, "logo3d.js"), "utf8");
  assert.ok(source.includes('import("./vendor/three.module.min.js")'));
});

test("vendored three.js exists, parses in Node, and is r160", async () => {
  assert.ok(existsSync(join(ROOT, "vendor", "three.module.min.js")), "vendor/three.module.min.js missing");
  const three = await import("./vendor/three.module.min.js");
  assert.equal(three.REVISION, "160");
  assert.equal(typeof three.Shape, "function");
  assert.equal(typeof three.Path, "function");
  assert.equal(typeof three.Vector2, "function");
});

test("logo-lab reference fixture exists and is unmodified boilerplate", async () => {
  const reference = await readFile(join(ROOT, "harness", "logo-lab-trace-reference.js"), "utf8");
  assert.match(reference, /VERBATIM REFERENCE/);
  assert.match(reference, /option-04-3d-elements\.html/);
  assert.ok(reference.includes("function traceGlyphShapes"));
});