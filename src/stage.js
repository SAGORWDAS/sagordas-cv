// 150 tiles, one per lead tracked in a month. World units are CSS pixels, so
// every formation is pinned to a real element on the page (see `keys`).
import {
  WebGLRenderer, Scene, PerspectiveCamera, InstancedMesh, InstancedBufferAttribute, ShaderMaterial,
  TextureLoader, SRGBColorSpace, Color, Vector3, Quaternion, Euler, Matrix4, DynamicDrawUsage,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const N = 150, COLS = 10, ROWS = 15, FOV = 28;
const col = h => new Color(h);
const C = {
  navy: col('#16255a'), mid: col('#3d56a8'), deep: col('#24377a'), gold: col('#f7b61b'),
  won: col('#e2431e'), wonSoft: col('#f58a63'), white: col('#ffffff'), sky: col('#a9cdf2'),
};
const rand = (i, k = 1) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };

const e = new Euler(), qa = new Quaternion(), UP = new Vector3(0, 0, 1);
const turn = (o, x, y, z = 0) => o.q.setFromEuler(e.set(x, y, z));
// rotate a whole formation
const spin = (o, x, y) => { qa.setFromEuler(e.set(x, y, 0)); o.p.applyQuaternion(qa); o.q.premultiply(qa); };

// Sample a drawing into tile positions
function glyph(draw, w, h) {
  const c = document.createElement('canvas'); c.width = w * 20; c.height = h * 20;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.scale(20, 20); draw(g, w, h);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const at = (x, y) => d[(Math.floor(y * 20) * c.width + Math.floor(x * 20)) * 4 + 3] > 120;
  let pts = [], step = 0.4;
  for (; step < 3; step += 0.02) {
    pts = [];
    for (let y = step / 2; y < h; y += step) for (let x = step / 2; x < w; x += step) if (at(x, y)) pts.push([x - w / 2, h / 2 - y]);
    if (pts.length <= N) break;
  }
  return { pts, step, w, h };
}
const FONT = '800 {}px "Rethink Sans", sans-serif';
const text = (s, size, w, h) => glyph((g) => {
  g.font = FONT.replace('{}', size); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, w / 2, h / 2 + size * 0.05);
}, w, h);
const fromGlyph = (G, tint, sway = 0.28) => ({
  box: [G.w, G.h],
  at(i, t, o) {
    const p = G.pts[i];
    if (p) { o.p.set(p[0], p[1], 0); o.s.setScalar(G.step * 0.92); } else { o.p.set(0, 0, -2); o.s.setScalar(0.001); }
    o.c.copy(tint(i)); turn(o, 0, 0);
    spin(o, Math.sin(t * 0.5) * 0.12, Math.sin(t * 0.4) * sway);
  },
});

// SAGOR DAS in blocks. The O is a ring of 12 around one tile that carries the face.
const FACE = [0.219, 0.559, 0.557, 0.372];
const PIX = {
  S: ['111', '100', '111', '001', '111'], A: ['010', '101', '111', '101', '101'], G: ['111', '100', '101', '101', '111'],
  O: ['01110', '10001', '10001', '10001', '01110'], R: ['110', '101', '110', '101', '101'], D: ['110', '101', '101', '101', '110'], ' ': ['0'],
};
const spell = lines => {
  const pts = [], h = lines.length * 6 - 1, wide = l => [...l].reduce((n, ch) => n + PIX[ch][0].length + 1, -1), w = Math.max(...lines.map(wide));
  let face;
  lines.forEach((l, r) => {
    let x = -wide(l) / 2 + 0.5; const y = h / 2 - 0.5 - r * 6;
    for (const ch of l) {
      PIX[ch].forEach((row, dy) => [...row].forEach((b, dx) => b === '1' && pts.push([x + dx, y - dy])));
      if (ch === 'O') face = [x + 2, y - 2];
      x += PIX[ch][0].length + 1;
    }
  });
  return { pts, face, box: [w + 1, h + 2] };
};
const WIDE = spell(['SAGOR DAS']), TALL = spell(['SAGOR', 'DAS']);
// Career staircase: five columns of 2 x 2 slabs, 148 tiles, plus the face that climbs them
const LEVELS = [3, 5, 7, 10, 12], SLABS = [];
LEVELS.forEach((n, c) => { for (let l = 0; l < n; l++) for (let q = 0; q < 4; q++) SLABS.push([c, l, q]); });
const stepTop = c => LEVELS[c] * 0.86 - 5.6;
const cityDir = ([la, lo], d = Math.PI / 180) => new Vector3(Math.cos(la * d) * Math.sin(lo * d), Math.sin(la * d), Math.cos(la * d) * Math.cos(lo * d));
const CITY = { 0: [-34.9, 138.6], 1: [51.5, -0.1], 2: [40.7, -74], 3: [23.8, 90.4] };
const cityDirs = Object.values(CITY).map(c => cityDir(c));

export function createStage({ canvas, keys, photo, still }) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  const scene = new Scene(), camera = new PerspectiveCamera(FOV, 1, 10, 10000);
  const tex = new TextureLoader().load(photo, () => { tex.ready = true; });
  tex.colorSpace = SRGBColorSpace;

  const geo = new RoundedBoxGeometry(1, 1, 0.18, 2, 0.05);
  const rects = new Float32Array(N * 4), tints = new Float32Array(N * 3), photos = new Float32Array(N);
  const cell = i => [(i % COLS) / COLS, (ROWS - 1 - Math.floor(i / COLS)) / ROWS, 1 / COLS, 1 / ROWS];
  const CELLS = Array.from({ length: N }, (_, i) => cell(i));
  const aRect = new InstancedBufferAttribute(rects, 4).setUsage(DynamicDrawUsage);
  const aTint = new InstancedBufferAttribute(tints, 3).setUsage(DynamicDrawUsage);
  const aPhoto = new InstancedBufferAttribute(photos, 1).setUsage(DynamicDrawUsage);
  geo.setAttribute('aRect', aRect);
  geo.setAttribute('aTint', aTint); geo.setAttribute('aPhoto', aPhoto);

  const mat = new ShaderMaterial({
    uniforms: { map: { value: tex } },
    vertexShader: `
      attribute vec4 aRect; attribute vec3 aTint; attribute float aPhoto;
      varying vec2 vUv2; varying vec3 vN; varying vec3 vTint; varying float vPhoto;
      void main(){
        vUv2 = aRect.xy + (position.xy + .5) * aRect.zw;
        vTint = aTint; vPhoto = aPhoto * step(.5, normal.z);
        mat3 m = mat3(instanceMatrix);
        vN = normalize(normalMatrix * (m * (normal / vec3(dot(m[0],m[0]), dot(m[1],m[1]), dot(m[2],m[2])))));
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D map; varying vec2 vUv2; varying vec3 vN; varying vec3 vTint; varying float vPhoto;
      void main(){
        vec3 n = normalize(vN);
        float key = max(dot(n, normalize(vec3(-.35,.55,.8))), 0.);
        float lit = .5 + .62 * key;
        float face = .55 + .45 * smoothstep(.2, 1., n.z);
        vec3 c = mix(vTint * lit, texture2D(map, vUv2).rgb * face, vPhoto);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new InstancedMesh(geo, mat, N);
  mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  scene.add(mesh);

  let service = 0, serviceAt = -9, wave = 0, waveAt = -9, sent = false;
  const HELD = [[43, 44, 45], [21, 22, 67, 108], [34, 35], [52, 88, 127], [61, 62, 63]];

  const hi = text('Hi', 13, 15, 11);
  const ask = text('?', 17, 10, 14);
  const tick = glyph(g => {
    g.lineWidth = 3; g.lineCap = 'square'; g.lineJoin = 'miter';
    g.beginPath(); g.moveTo(2.4, 5.6); g.lineTo(6, 9); g.lineTo(12.8, 2.4); g.stroke();
  }, 15, 11);

  const forms = {
    portrait: { box: [COLS, ROWS], at(i, t, o) {
      const x = i % COLS, y = Math.floor(i / COLS);
      o.p.set(x - COLS / 2 + 0.5, ROWS / 2 - 0.5 - y, 0); o.s.set(0.985, 0.985, 1);
      const w = still ? 1 : smooth((t - waveAt - (x + y) * 0.045) / 0.9);
      turn(o, 0, (1 - w) * Math.PI * 2); o.p.z = Math.sin(w * Math.PI) * 2.2;
      o.c.copy(wave % 2 ? C.won : C.navy); o.f = 1;
    } },
    swarm: { box: [13, 13], at(i, t, o) {
      const r = 6 * Math.cbrt(rand(i, 3)), a = rand(i) * 6.283, b = Math.acos(2 * rand(i, 2) - 1);
      o.p.set(r * Math.sin(b) * Math.cos(a), r * Math.cos(b), r * Math.sin(b) * Math.sin(a));
      turn(o, t * 0.3 + i, t * 0.22 + i * 2); o.s.setScalar(0.82);
      o.c.copy(i % 5 ? C.sky : C.gold); spin(o, 0.2, t * 0.14);
    } },
    talks: { box: [13, 12], at(i, t, o) {
      if (i < 35) {
        const x = i % 7, y = Math.floor(i / 7);
        o.p.set((x - 3) * 1.7, (2 - y) * 1.9, Math.sin(t * 1.3 + x * 0.7 + y) * 0.7);
        turn(o, 0, Math.sin(t * 1.3 + x * 0.7 + y) * 0.5); o.s.setScalar(1.35); o.c.copy(C.gold);
      } else {
        o.p.set((rand(i) - 0.5) * 17, (rand(i, 2) - 0.5) * 14, -9 - rand(i, 3) * 6);
        turn(o, t * 0.1 + i, i); o.s.setScalar(0.5); o.c.copy(C.mid);
      }
      spin(o, -0.1, -0.35 + Math.sin(t * 0.3) * 0.12);
    } },
    deals: { box: [13, 13], at(i, t, o) {
      if (i < 20) {
        const a = i * 0.46 + t * 0.12;
        o.p.set(Math.cos(a) * 3.6, i * 0.56 - 4.6 + Math.sin(t + i) * 0.06, Math.sin(a) * 3.6);
        turn(o, 0, -a + Math.PI / 2); o.s.set(1.9, 1.25, 1.6); o.c.copy(i < 15 ? C.won : C.wonSoft);
      } else {
        const k = i - 20;
        o.p.set((k % 13 - 6) * 1.12, -5.9, (Math.floor(k / 13) - 4.5) * 1.12);
        turn(o, -Math.PI / 2, 0); o.s.setScalar(0.95); o.c.copy(C.mid);
      }
      spin(o, 0.3, 0.3);
    } },
    months: { box: [9, 17.5], at(i, t, o) {
      if (i < 48) {
        const a = i * 0.42 + t * 0.18;
        o.p.set(Math.cos(a) * 3.4, i * 0.29 - 6.8, Math.sin(a) * 3.4);
        turn(o, 0, -a + Math.PI / 2); o.s.set(1.5, 1.05, 1.3); o.c.copy(i > 31 ? C.gold : C.navy);
      } else { o.p.set(0, i * 0.1 - 10, 0); turn(o, 0, i); o.s.setScalar(0.001); o.c.copy(C.navy); }
      spin(o, 0.16, 0);
    } },
    sheet: { box: [17, 13], at(i, t, o) {
      const x = i % COLS, y = Math.floor(i / COLS), held = HELD[service].includes(i);
      o.p.set((x - 4.5) * 1.5, (7 - y) * 0.78, held ? 1.5 + Math.sin(t * 2 + i) * 0.15 : 0);
      const w = still ? 1 : smooth((t - serviceAt - y * 0.05 - x * 0.02) / 0.6);
      turn(o, (1 - w) * Math.PI, 0); o.s.set(1.42, 0.7, 1);
      o.c.copy(held ? C.gold : y === 0 ? C.navy : C.white);
      spin(o, -0.62, 0.42 + Math.sin(t * 0.35) * 0.08);
    } },
    ask: fromGlyph(ask, i => (i % 7 ? C.navy : C.gold), 0.4),
    globe: { box: [13, 13], at(i, t, o) {
      const R = 5.4; let v = o.p;
      if (i < 4) {
        v.copy(cityDirs[i]);
        o.c.copy(i === 3 ? C.white : C.gold); o.s.set(1.35, 1.35, 2.4);
      } else {
        const y = 1 - (2 * (i - 3.5)) / (N - 4), r = Math.sqrt(1 - y * y), a = i * 2.39996;
        v.set(Math.cos(a) * r, y, Math.sin(a) * r); o.c.copy(C.mid); o.s.setScalar(cityDirs.some(d => d.dot(v) > 0.965) ? 0.001 : 0.72);
      }
      o.q.setFromUnitVectors(UP, v); v.multiplyScalar(i < 4 ? R * 1.07 : R);
      spin(o, 0.25, -1.5 + t * 0.16);
    } },
    rest: { box: [10, 10], at(i, t, o) {
      o.p.set((rand(i) - 0.5) * 24, (rand(i, 2) - 0.5) * 10, -8); turn(o, i, i); o.s.setScalar(0.001); o.c.copy(C.gold);
    } },
    climb: { box: [25, 14.5], at(i, t, o) {
      const b = SLABS[i];
      // the face hops one step up every 1.2 seconds, rests on top, then starts again
      const beat = still ? 5 : (t / 1.2) % 7.5, k = Math.min(Math.floor(beat), 4), f = k < 4 ? smooth((beat - k - 0.35) / 0.65) : 0;
      if (b) {
        const [c, l, q] = b, lit = c === (f > 0.6 ? k + 1 : k) ? 1 : 0;
        o.p.set((c - 2) * 5 + (q % 2 - 0.5) * 1.8, l * 0.86 - 5.6 + 0.4, (q > 1 ? 0.5 : -0.5) * 1.8);
        turn(o, -Math.PI / 2, 0); o.s.set(1.76, 1.76, 4.5);
        if (lit || l === LEVELS[c] - 1) o.c.copy(C.gold); else o.c.copy(C.mid).lerp(C.sky, (c / 4) * 0.75);
      } else if (i === 148) {
        const n = Math.min(k + 1, 4), out = beat > 7 ? 1 - (beat - 7) * 2 : 1, inn = Math.min(1, beat * 5);
        o.p.set((k - 2 + f * (n - k)) * 5, stepTop(k) + (stepTop(n) - stepTop(k)) * f + 1.55 + Math.sin(f * Math.PI) * 2, 0);
        turn(o, 0, f * Math.PI * 2); o.s.set(2.9, 2.9, 2.4).multiplyScalar(Math.max(0.001, still ? 1 : Math.min(out, inn)));
        o.c.copy(C.white); o.f = 1; o.r = FACE;
      } else { o.p.set(10, 0, -3); turn(o, 0, 0); o.s.setScalar(0.001); o.c.copy(C.gold); }
      spin(o, 0.2, still ? -0.1 : Math.sin(t * 0.35) * 0.1);
    } },
    name: { get box() { return (W < 700 ? TALL : WIDE).box; }, at(i, t, o) {
      const L = W < 700 ? TALL : WIDE, p = L.pts[i];
      if (p) {
        const k = still ? 0 : Math.sin(t * 1.1 - p[0] * 0.22), hop = Math.max(0, k) ** 16;
        o.p.set(p[0], p[1], hop * 1.4); turn(o, 0, 0); o.s.set(0.94, 0.94, 3.2);
        o.c.copy(C.gold).lerp(C.won, hop);
      } else if (i === 148) {
        const z = still ? 0 : smooth(((t % 7) - 5.6) / 1.4);
        o.p.set(L.face[0], L.face[1], 0.1 + Math.sin(z * Math.PI) * 2); turn(o, 0, z * Math.PI * 2);
        o.s.set(2.94, 2.94, 2.4); o.c.copy(C.white); o.f = 1; o.r = FACE;
      } else {
        const w = W < 700 ? 24 : 46;
        o.p.set((rand(i) - 0.5) * w, (rand(i, 2) - 0.5) * 12 + Math.sin(t * 0.4 + i) * 0.4, -5 - rand(i, 3) * 7);
        turn(o, t * 0.25 + i, t * 0.2 + i); o.s.setScalar(0.5); o.c.copy(C.mid);
      }
      spin(o, -0.16 + (still ? 0 : Math.sin(t * 0.4) * 0.05), still ? 0.1 : Math.sin(t * 0.3) * 0.14);
    } },
    hello: fromGlyph(hi, i => (i % 6 ? C.navy : C.white)),
    done: fromGlyph(tick, () => C.won, 0.5),
  };

  const slot = () => ({ p: new Vector3(), q: new Quaternion(), s: new Vector3(), c: new Color(), f: 0, r: null });
  const A = slot(), B = slot(), m = new Matrix4(), off = new Vector3(), qp = new Quaternion(), tilt = new Vector3();
  let W = 0, H = 0, marks = [];
  const ptr = { x: 1e5, y: 1e5, tx: 1e5, ty: 1e5 };

  function measure() {
    W = document.documentElement.clientWidth; H = window.innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, W < 700 ? 1.5 : 1.75));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.position.z = H / 2 / Math.tan((FOV * Math.PI) / 360);
    camera.far = camera.position.z * 4; camera.updateProjectionMatrix();
    marks = keys.map(k => {
      const r = k.trigger.getBoundingClientRect(), top = r.top + scrollY, pad = Math.min(r.height / 2, H / 2);
      return { ...k, start: top + pad, end: top + r.height - pad };
    });
    // the footer can never reach mid-screen, so its tiles finish at the end of the page
    const z = marks[marks.length - 1], y = marks[marks.length - 2];
    z.start = z.end = Math.min(z.start, document.documentElement.scrollHeight - H / 2 - 4);
    y.end = Math.min(y.end, z.start - H * 0.4); y.start = Math.min(y.start, y.end);
  }

  const place = (k, form) => {
    const r = k.place.getBoundingClientRect();
    return { x: r.left + r.width / 2 - W / 2, y: H / 2 - (r.top + r.height / 2), u: Math.min(r.width / form.box[0], r.height / form.box[1]) };
  };

  let first = true, onReady = () => {};
  function draw(now) {
    const t = still ? 2.5 : now / 1000, s = scrollY + H / 2;
    let k = 0; while (k < marks.length - 1 && s > marks[k + 1].start) k++;
    const a = marks[k], b = marks[Math.min(k + 1, marks.length - 1)];
    let mix = a === b ? 0 : smooth(((s - a.end) / Math.max(1, b.start - a.end) - 0.14) / 0.72);
    if (still) mix = Math.round(mix);
    const name = f => forms[f === 'hello' && sent ? 'done' : f];
    const fa = name(a.form), fb = name(b.form), pa = place(a, fa), pb = place(b, fb);
    if (ptr.x > 9e4) { ptr.x = ptr.tx; ptr.y = ptr.ty; }
    ptr.x += (ptr.tx - ptr.x) * 0.14; ptr.y += (ptr.ty - ptr.y) * 0.14;

    for (let i = 0; i < N; i++) {
      A.f = B.f = 0; A.r = B.r = CELLS[i];
      fa.at(i, t, A); A.p.multiplyScalar(pa.u); A.p.x += pa.x; A.p.y += pa.y; A.s.multiplyScalar(pa.u);
      if (mix > 0) {
        const d = rand(i, 9) * 0.4, l = smooth((mix - d) / 0.6);
        fb.at(i, t, B); if (!A.f) A.r = B.r; B.p.multiplyScalar(pb.u); B.p.x += pb.x; B.p.y += pb.y; B.s.multiplyScalar(pb.u);
        const arc = Math.sin(l * Math.PI);
        A.p.lerp(B.p, l); A.p.z += arc * (rand(i, 4) - 0.3) * 260; A.p.x += arc * (rand(i, 5) - 0.5) * 160;
        A.q.slerp(B.q, l); A.s.lerp(B.s, l); A.c.lerp(B.c, l); A.f += (B.f - A.f) * l;
      }
      if (!still) {
        const dx = A.p.x - ptr.x, dy = A.p.y - ptr.y, R = 95, g = Math.exp(-(dx * dx + dy * dy) / (2 * R * R));
        if (g > 0.01) {
          A.p.z += g * 46; tilt.set(dy / R, -dx / R, 0);
          const len = tilt.length(); if (len > 0.001) A.q.premultiply(qp.setFromAxisAngle(tilt.divideScalar(len), -g * Math.min(len, 1) * 0.55));
        }
      }
      mesh.setMatrixAt(i, m.compose(A.p, A.q, A.s));
      A.c.toArray(tints, i * 3); photos[i] = A.f; rects.set(A.r, i * 4);
    }
    mesh.instanceMatrix.needsUpdate = aTint.needsUpdate = aPhoto.needsUpdate = aRect.needsUpdate = true;
    renderer.render(scene, camera);
    if (first && tex.ready) { first = false; onReady(); if (!still) waveAt = now / 1000 + 0.5; }
  }

  let raf = 0;
  const loop = now => { draw(now); raf = requestAnimationFrame(loop); };
  const redraw = () => still && requestAnimationFrame(draw);
  measure();
  new ResizeObserver(() => { measure(); redraw(); }).observe(document.body);
  addEventListener('resize', () => { measure(); draw(performance.now()); });
  if (still) { tex.ready ? draw(0) : 0; const w = setInterval(() => { if (tex.ready) { clearInterval(w); draw(0); } }, 60); addEventListener('scroll', redraw, { passive: true }); }
  else {
    raf = requestAnimationFrame(loop);
    document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); if (!document.hidden) raf = requestAnimationFrame(loop); });
    if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', ev => { ptr.tx = ev.clientX - W / 2; ptr.ty = H / 2 - ev.clientY; }, { passive: true });
  }
  const sec = () => performance.now() / 1000;
  return {
    ready: new Promise(r => { onReady = r; }),
    flip() { wave++; waveAt = sec(); },
    service(n) { service = n; serviceAt = sec(); redraw(); },
    sent(v) { sent = v; redraw(); },
  };
}
