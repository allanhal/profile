// ===== Floating 3D logo for the hero =====
// Ported from logo-lab "option-04-3d-elements.html" (Three.js r160, MIT).
// The ">" / "AP" glyphs are traced from the same monospace font the 2D design
// uses and extruded into real 3D geometry; the cursor bar is a glowing 3D box.
// Adaptations for the hero: ambient float/sway animation instead of orbit
// controls, transparent background (matrix rain shows through), and a flat
// 2D fallback (blinking cursor) when WebGL is unavailable.

const DESIGN = 240; // the logo's design grid (matches the SVG viewBox)
const FACE = 1024; // face texture resolution
const K = FACE / DESIGN; // design units -> texture pixels
const S = 1 / 60; // design units -> world units

const GREEN = 0x7ee787;
const WHITE = 0xe6edf3;
const FONT = '700 60px ui-monospace, Consolas, "Courier New", monospace';

const reduceMotion =
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Test/debug hook: mount status observable from the page and headless screen tests.
function setLogoStatus(status) {
  if (typeof window !== "undefined") window.__logo3d = status;
}

function rrect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// Card chrome (window frame + title bar + dots); letters optional.
function drawFace(c, scale, cursorOn, lettersOn) {
  c.clearRect(0, 0, FACE * scale, FACE * scale);
  c.save();
  c.scale(K * scale, K * scale);
  c.fillStyle = "#0a0e12";
  rrect(c, 0, 0, 240, 240, 28);
  c.fill();
  c.fillStyle = "#161b22";
  rrect(c, 16, 30, 208, 180, 12);
  c.fill();
  c.strokeStyle = "#30363d";
  c.lineWidth = 3;
  c.stroke();
  c.fillStyle = "#21262d";
  rrect(c, 16, 30, 208, 30, 12);
  c.fill();
  const dots = [
    [34, "#7ee787"],
    [50, "#56d364"],
    [66, "#484f58"],
  ];
  for (const [x, col] of dots) {
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, 45, 6, 0, Math.PI * 2);
    c.fill();
  }
  if (lettersOn) {
    c.font = FONT;
    c.textBaseline = "alphabetic";
    c.fillStyle = "#7ee787";
    c.fillText(">", 32, 150);
    const w = c.measureText(">").width;
    c.fillStyle = "#e6edf3";
    c.fillText("AP", 32 + w, 150);
    if (cursorOn) {
      c.fillStyle = "#7ee787";
      c.fillRect(146, 106, 20, 46);
    }
  }
  c.restore();
}

// ---- Trace the glyphs into real 3D shapes --------------------------------------
// Draws ">AP" exactly as the 2D design does, reads the pixels, and extracts
// contours (outer loops + counters) with Moore boundary tracing.
// ---- Geometry helpers (module scope + exported for unit tests) ----------------------

// Corner-smoothing pass pair: each edge contributes two points (0.75/0.25 and 0.25/0.75
// mixes of the edge endpoints). NOTE: x and y components are independent — never swap
// the component indices (a past bug used q[0] in the y term, corrupting all glyph Ys).
export function smooth(loop) {
  let pts = loop;
  for (let it = 0; it < 2; it++) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % n];
      out.push([0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]]);
      out.push([0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]);
    }
    pts = out;
  }
  return pts;
}

export const toWorld = (p) => [(p[0] / K - 120) * S, (120 - p[1] / K) * S];

export function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function traceGlyphShapes(THREE) {
  const W = FACE;
  const H = FACE;
  const g = document.createElement("canvas");
  g.width = W;
  g.height = H;
  const gc = g.getContext("2d", { willReadFrequently: true });
  gc.save();
  gc.scale(K, K);
  gc.font = FONT;
  gc.textBaseline = "alphabetic";
  gc.fillStyle = "#ffffff";
  gc.fillText(">", 32, 150);
  const wgt = gc.measureText(">").width;
  gc.fillText("AP", 32 + wgt, 150);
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
          const jx = j % W;
          const jy = (j / W) | 0;
          const nb = [
            [jx + 1, jy],
            [jx - 1, jy],
            [jx, jy + 1],
            [jx, jy - 1],
          ];
          for (const [nx, ny] of nb) {
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const k = ny * W + nx;
            if (solid[k] === 1 && comp[k] === -1) {
              comp[k] = nComp;
              stack.push(k);
            }
          }
        }
        nComp++;
      }
    }
  }

  // Moore boundary tracing (clockwise, directed-edge Jacob criterion).
  const N8 = [
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
  ];
  function traceLoop(sx, sy, inRegion) {
    const pts = [];
    const seen = new Set();
    let cx = sx;
    let cy = sy;
    let bx = sx - 1;
    let by = sy;
    for (let guard = 0; guard < 400000; guard++) {
      pts.push([cx, cy]);
      let bi = -1;
      for (let i = 0; i < 8; i++) {
        if (cx + N8[i][0] === bx && cy + N8[i][1] === by) {
          bi = i;
          break;
        }
      }
      if (bi === -1) bi = 7; // backtrack out of bounds: assume west
      let ni = -1;
      for (let k = 1; k <= 8; k++) {
        const i = (bi + k) % 8;
        const nx = cx + N8[i][0];
        const ny = cy + N8[i][1];
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && inRegion(nx, ny)) {
          ni = i;
          break;
        }
      }
      if (ni === -1) break;
      const key = (cy * W + cx) * 8 + ni;
      if (seen.has(key)) {
        pts.length--;
        break;
      }
      seen.add(key);
      bx = cx;
      by = cy;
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
          const jx = j % W;
          const jy = (j / W) | 0;
          if (jx === 0 || jy === 0 || jx === W - 1 || jy === H - 1) touchesBorder = true;
          const nb = [
            [jx + 1, jy],
            [jx - 1, jy],
            [jx, jy + 1],
            [jx, jy - 1],
          ];
          for (const [nx, ny] of nb) {
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const k = ny * W + nx;
            if (solid[k] === 0 && !bgVisited[k]) {
              bgVisited[k] = 1;
              stack.push(k);
            }
          }
        }
        if (!touchesBorder && region.length > 40) {
          // topmost-leftmost pixel of this region for a consistent seed
          let sx2 = W;
          let sy2 = H;
          for (const j of region) {
            const px = j % W;
            const py = (j / W) | 0;
            if (py < sy2 || (py === sy2 && px < sx2)) {
              sx2 = px;
              sy2 = py;
            }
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
      const xi = poly[i][0];
      const yi = poly[i][1];
      const xj = poly[j][0];
      const yj = poly[j][1];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  for (const h of holes) {
    const [px, py] = h.loop[0];
    for (const o of outers) {
      if (pointInPoly(px, py, o.loop)) {
        h.ownerComp = o.comp;
        break;
      }
    }
  }

  // Smoothing + world-space conversion live at module scope (exported for unit tests).

  // Sort glyph loops left->right: leftmost is ">", the rest are "AP".
  const items = outers
    .map((o) => {
      const wpts = o.loop.map(toWorld);
      let minX = Infinity;
      for (const p of wpts) minX = Math.min(minX, p[0]);
      return { wpts, minX, comp: o.comp };
    })
    .sort((a, b) => a.minX - b.minX);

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

// ---- Flat 2D fallback (no WebGL): full card face with a blinking cursor --------
function flatFallback(originalCanvas, reason) {
  setLogoStatus({ status: "flat", reason: reason ? String(reason) : "unknown" });
  const flat = document.createElement("canvas");
  flat.id = originalCanvas.id;
  flat.className = originalCanvas.className;
  flat.setAttribute("role", originalCanvas.getAttribute("role") || "img");
  flat.setAttribute("aria-label", originalCanvas.getAttribute("aria-label") || "AP logo");
  const size = 480;
  flat.width = flat.height = size;
  originalCanvas.replaceWith(flat);
  const c = flat.getContext("2d");
  const scale = size / FACE;
  let cursorOn = true;
  const redraw = () => drawFace(c, scale, cursorOn, true);
  redraw();
  if (!reduceMotion) setInterval(() => {
    cursorOn = !cursorOn;
    redraw();
  }, 530);
}

// ---- WebGL scene ----------------------------------------------------------------
async function runWebGL(originalCanvas, THREE) {
  const canvas = originalCanvas;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  // Closer than the logo-lab page (z=7.2) so the card fills the small canvas
  // edge-to-edge like the flat previews, with a little room for the float.
  camera.position.set(0, 0, 6.35);

  // Lights shape the 3D elements; the card face stays unlit so 2D colors are exact.
  scene.add(new THREE.AmbientLight(0xb0c0d0, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.3);
  key.position.set(3, 4, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x58a6ff, 0.55);
  rim.position.set(-4, 2, -3);
  scene.add(rim);
  const glow = new THREE.PointLight(GREEN, 7, 14, 2);
  glow.position.set(0, -2.4, 2.4);
  scene.add(glow);

  // ---- The card slab + face texture -------------------------------------------
  function roundedRectShape(w, h, r) {
    const s = new THREE.Shape();
    const x = -w / 2;
    const y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }

  const cardGroup = new THREE.Group();
  scene.add(cardGroup);

  const slabGeo = new THREE.ExtrudeGeometry(roundedRectShape(4, 4, 28 * S), {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 3,
    curveSegments: 16,
  });
  slabGeo.translate(0, 0, -0.12);
  const slab = new THREE.Mesh(
    slabGeo,
    new THREE.MeshStandardMaterial({ color: 0x0a0e12, roughness: 0.38, metalness: 0.25 })
  );
  cardGroup.add(slab);

  const faceCanvas = document.createElement("canvas");
  faceCanvas.width = faceCanvas.height = FACE;
  drawFace(faceCanvas.getContext("2d"), 1, false, false); // card chrome only — letters are real 3D
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, toneMapped: false })
  );
  face.position.z = 0.147;
  cardGroup.add(face);

  // ---- The 3D letters + cursor --------------------------------------------------
  let cursorMesh = null;
  const traced = traceGlyphShapes(THREE);
  if (traced.letters === 3 && traced.holes === 2) {
    const depths = [0.1, 0.1, 0.1]; // >, then AP glyphs
    const zs = [0.205, 0.195, 0.195]; // slight stagger for parallax relief
    traced.built.forEach((b, i) => {
      const geo = new THREE.ExtrudeGeometry(b.shape, {
        depth: depths[i],
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 2,
      });
      geo.translate(0, 0, -depths[i] / 2);
      const mat = b.green
        ? new THREE.MeshStandardMaterial({
            color: GREEN,
            emissive: GREEN,
            emissiveIntensity: 0.35,
            roughness: 0.3,
            metalness: 0.1,
          })
        : new THREE.MeshStandardMaterial({
            color: WHITE,
            emissive: WHITE,
            emissiveIntensity: 0.12,
            roughness: 0.32,
            metalness: 0.18,
          });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.z = zs[i];
      cardGroup.add(mesh);
    });
    // cursor bar: real 3D box, glowing, blinking
    cursorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(20 * S, 46 * S, 0.12),
      new THREE.MeshStandardMaterial({ color: GREEN, emissive: GREEN, emissiveIntensity: 0.9, roughness: 0.3 })
    );
    cursorMesh.position.set((146 + 10 - 120) * S, (120 - (106 + 23)) * S, 0.22);
    cardGroup.add(cursorMesh);
  } else {
    throw new Error("trace mismatch: " + JSON.stringify({ letters: traced.letters, holes: traced.holes }));
  }
  setLogoStatus({ status: "webgl", letters: traced.letters, holes: traced.holes });

  // ---- Sizing --------------------------------------------------------------------
  function resize() {
    const cssSize = canvas.clientWidth || canvas.width || 90;
    renderer.setSize(cssSize, cssSize, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener("resize", resize);

  // ---- Floating animation loop ----------------------------------------------------
  const clock = new THREE.Clock();
  let cursorOn = true;
  if (reduceMotion) {
    // Static pose: slight tilt for depth, cursor solid on.
    cardGroup.rotation.y = 0.12;
    cardGroup.rotation.x = 0.04;
  }
  function tick() {
    requestAnimationFrame(tick);
    const t = clock.getElapsedTime();
    if (!reduceMotion) {
      // Gentle float: bob, drift, and sway so the extrusion catches the light.
      cardGroup.position.y = 0.08 * Math.sin(t * 0.9);
      cardGroup.position.x = 0.05 * Math.sin(t * 0.5 + 1.3);
      cardGroup.rotation.y = 0.3 * Math.sin(t * 0.45);
      cardGroup.rotation.x = 0.1 * Math.sin(t * 0.62 + 0.8);
      cardGroup.rotation.z = 0.015 * Math.sin(t * 0.6);
      glow.intensity = 7 + Math.sin(t * 2.1) * 2;
      const on = (t % 1.06) < 0.53;
      if (on !== cursorOn) {
        cursorOn = on;
        if (cursorMesh) cursorMesh.visible = on;
      }
    }
    renderer.render(scene, camera);
  }
  tick();
}

// ---- Mount -------------------------------------------------------------------------
export async function mountLogo3D(canvas) {
  setLogoStatus({ status: "mounting" });
  let THREE;
  try {
    THREE = await import("./vendor/three.module.min.js");
  } catch (err) {
    flatFallback(canvas, "three.js import failed: " + (err && err.message));
    return;
  }
  try {
    await runWebGL(canvas, THREE);
  } catch (err) {
    console.warn("[logo3d] WebGL unavailable, using flat face:", err);
    flatFallback(canvas, err && err.message);
  }
}

if (typeof document !== "undefined") {
  const logoCanvas = document.getElementById("logo3d");
  if (logoCanvas) mountLogo3D(logoCanvas);
}