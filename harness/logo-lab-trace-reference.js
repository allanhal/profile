// VERBATIM REFERENCE — DO NOT EDIT (except when re-syncing from upstream).
//
// Source:  https://allanhal.github.io/logo-lab/option-04-3d-elements.html
//          (the user's logo-lab repo; fetched 2026-02-14)
// Purpose: ground truth for the ported traceGlyphShapes in /logo3d.js.
//          browser.test.mjs runs this function and the port side-by-side in the
//          same browser engine and requires byte-identical traced geometry.
//
// This file is a classic script: it expects the harness to define the globals
// FACE, K, S and the THREE stub before it runs, and it declares a global
// function traceGlyphShapes() when loaded.
//
// To re-sync: fetch the page, extract traceGlyphShapes verbatim, replace the
// body below the header, and re-run `node --test` (the geometry screen test
// will fail until the port is updated to match — that is the point).

function traceGlyphShapes() {
  const W = FACE, H = FACE;
  const g = document.createElement('canvas');
  g.width = W; g.height = H;
  const gc = g.getContext('2d', { willReadFrequently: true });
  gc.save();
  gc.scale(K, K);
  gc.font = '700 60px ui-monospace, Consolas, "Courier New", monospace';
  gc.textBaseline = 'alphabetic';
  gc.fillStyle = '#ffffff';
  gc.fillText('>', 32, 150);
  const wgt = gc.measureText('>').width;
  gc.fillText('AP', 32 + wgt, 150);
  gc.restore();
  const data = gc.getImageData(0, 0, W, H).data;

  const solid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) solid[i] = data[i * 4 + 3] > 127 ? 1 : 0;

  // Label 4-connected solid components (the three glyphs).
  const comp = new Int32Array(W * H).fill(-1);
  const stack = [];
  let nComp = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (solid[i] === 1 && comp[i] === -1) {
        comp[i] = nComp;
        stack.length = 0;
        stack.push(i);
        while (stack.length) {
          const j = stack.pop();
          const jx = j % W, jy = (j / W) | 0;
          const nb = [[jx + 1, jy], [jx - 1, jy], [jx, jy + 1], [jx, jy - 1]];
          for (const [nx, ny] of nb) {
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const k = ny * W + nx;
            if (solid[k] === 1 && comp[k] === -1) { comp[k] = nComp; stack.push(k); }
          }
        }
        nComp++;
      }
    }
  }

  // Moore boundary tracing (clockwise, directed-edge Jacob criterion).
  const N8 = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];
  function traceLoop(sx, sy, inRegion) {
    const pts = [];
    const seen = new Set();
    let cx = sx, cy = sy;
    let bx = sx - 1, by = sy;
    for (let guard = 0; guard < 400000; guard++) {
      pts.push([cx, cy]);
      let bi = -1;
      for (let i = 0; i < 8; i++) {
        if (cx + N8[i][0] === bx && cy + N8[i][1] === by) { bi = i; break; }
      }
      if (bi === -1) bi = 7; // backtrack out of bounds: assume west
      let ni = -1;
      for (let k = 1; k <= 8; k++) {
        const i = (bi + k) % 8;
        const nx = cx + N8[i][0], ny = cy + N8[i][1];
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && inRegion(nx, ny)) { ni = i; break; }
      }
      if (ni === -1) break;
      const key = (cy * W + cx) * 8 + ni;
      if (seen.has(key)) { pts.length--; break; }
      seen.add(key);
      bx = cx; by = cy;
      cx += N8[ni][0];
      cy += N8[ni][1];
    }
    return pts;
  }

  // Outer loops, one per glyph component (topmost-leftmost seed per component).
  const seedOf = new Array(nComp).fill(null);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = comp[y * W + x];
      if (c !== -1 && seedOf[c] === null) seedOf[c] = [x, y];
    }
  }
  const outers = [];
  const compSize = new Array(nComp).fill(0);
  for (let i = 0; i < W * H; i++) if (comp[i] !== -1) compSize[comp[i]]++;
  for (let c = 0; c < nComp; c++) {
    if (compSize[c] < 150 || !seedOf[c]) continue; // ignore specks
    const loop = traceLoop(seedOf[c][0], seedOf[c][1], (x, y) => comp[y * W + x] === c);
    if (loop.length > 16) outers.push({ loop, comp: c });
  }

  // Enclosed background regions = counters (holes) of the glyphs.
  const bgVisited = new Uint8Array(W * H);
  const holes = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (solid[i] === 0 && !bgVisited[i]) {
        const region = [];
        let touchesBorder = false;
        stack.length = 0;
        stack.push(i);
        bgVisited[i] = 1;
        while (stack.length) {
          const j = stack.pop();
          region.push(j);
          const jx = j % W, jy = (j / W) | 0;
          if (jx === 0 || jy === 0 || jx === W - 1 || jy === H - 1) touchesBorder = true;
          const nb = [[jx + 1, jy], [jx - 1, jy], [jx, jy + 1], [jx, jy - 1]];
          for (const [nx, ny] of nb) {
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const k = ny * W + nx;
            if (solid[k] === 0 && !bgVisited[k]) { bgVisited[k] = 1; stack.push(k); }
          }
        }
        if (!touchesBorder && region.length > 40) {
          // topmost-leftmost pixel of this region for a consistent seed
          let sx2 = W, sy2 = H;
          for (const j of region) {
            const px = j % W, py = (j / W) | 0;
            if (py < sy2 || (py === sy2 && px < sx2)) { sx2 = px; sy2 = py; }
          }
          const inR = new Uint8Array(W * H);
          for (const j of region) inR[j] = 1;
          const loop = traceLoop(sx2, sy2, (x2, y2) => inR[y2 * W + x2] === 1);
          if (loop.length > 12) holes.push({ loop, ownerComp: -1 });
        }
      }
    }
  }

  // Assign each hole to the glyph that encloses it.
  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  for (const h of holes) {
    const [px, py] = h.loop[0];
    for (const o of outers) {
      if (pointInPoly(px, py, o.loop)) { h.ownerComp = o.comp; break; }
    }
  }

  // Smoothing + world-space conversion.
  function smooth(loop) {
    let pts = loop;
    for (let it = 0; it < 2; it++) {
      const out = [];
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const p = pts[i], q = pts[(i + 1) % n];
        out.push([0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]]);
        out.push([0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]);
      }
      pts = out;
    }
    return pts;
  }
  const toWorld = (p) => [(p[0] / K - 120) * S, (120 - p[1] / K) * S];
  function signedArea(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a / 2;
  }

  // Sort glyph loops left→right: leftmost is ">", the rest are "AP".
  const items = outers.map((o) => {
    const wpts = o.loop.map(toWorld);
    let minX = Infinity;
    for (const p of wpts) minX = Math.min(minX, p[0]);
    return { wpts, minX, comp: o.comp };
  }).sort((a, b) => a.minX - b.minX);

  const built = [];
  const shapeByComp = new Map();
  items.forEach((item, idx) => {
    let pts = smooth(item.wpts);
    if (signedArea(pts) < 0) pts = pts.slice().reverse(); // outer: CCW
    const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
    built.push({ shape, green: idx === 0 });
    shapeByComp.set(item.comp, built.length - 1);
  });
  let holeCount = 0;
  for (const h of holes) {
    const si = shapeByComp.get(h.ownerComp);
    if (si === undefined) continue;
    let hp = smooth(h.loop.map(toWorld));
    if (signedArea(hp) > 0) hp = hp.slice().reverse(); // hole: CW
    built[si].shape.holes.push(new THREE.Path(hp.map((p) => new THREE.Vector2(p[0], p[1]))));
    holeCount++;
  }

  return { built, letters: built.length, holes: holeCount };
}
