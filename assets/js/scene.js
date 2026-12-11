/* ==========================================================================
   My Money — Scroll-driven 3D scene (Three.js, procedural, no assets)
   --------------------------------------------------------------------------
   A single particle field morphs between four formations as you scroll:

     0  ORB      → hero          : a slowly breathing sphere of "coins"
     1  BARS     → analysis band : particles assemble into a bar chart
     2  WAVE     → screenshots   : a flowing sheet behind the phone mockups
     3  STACKS   → download CTA  : three growing stacks of coins

   Three glossy coin meshes orbit the hero as solid accents.
   Colour lerps from green-on-white to glowing mint when a dark band is on.
   ========================================================================== */

import * as THREE from 'three';

const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = window.matchMedia('(max-width: 767px)').matches || 'ontouchstart' in window;

const COUNT = isMobile ? 620 : 1400;
const COIN_COUNT = isMobile ? 2 : 3;

const LIGHT_COLOR = new THREE.Color('#16a34a');
const DARK_COLOR = new THREE.Color('#4ade80');

/* Camera / group pose per formation */
const POSE = [
  { z: 7.4, rx: 0.0, ry: 0.0, spin: 1.0, ox: 1.15 },   // orb
  { z: 8.6, rx: 0.14, ry: -0.1, spin: 0.12, ox: 0 },   // bars
  { z: 9.2, rx: -0.1, ry: 0.0, spin: 0.08, ox: 0 },    // wave
  { z: 7.8, rx: 0.08, ry: 0.22, spin: 0.3, ox: 0 },    // stacks
];

let renderer, scene, camera, group, points, coinGroup;
let uniforms;
let positions;      // live (morphing) buffer
let targetIndex = 0;
let currentIndex = 0;
let themeMix = 0;
let themeTarget = 0;
let spin = 0;
let rafId = 0;
let clock;
let running = false;

const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
const rnd = new Float32Array(COUNT);
const sizeAttr = new Float32Array(COUNT);

/* ------------------------------------------------------------- formations */

function buildOrb(out) {
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < COUNT; i++) {
    const t = i / (COUNT - 1);
    const y = 1 - t * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    const shell = 1.9 + (rnd[i] - 0.5) * 0.55;
    out[i * 3] = Math.cos(theta) * r * shell;
    out[i * 3 + 1] = y * shell * 0.92;
    out[i * 3 + 2] = Math.sin(theta) * r * shell;
  }
}

function buildBars(out) {
  const heights = [1.5, 2.6, 1.1, 3.4, 2.1, 4.2, 2.9, 1.8];
  const n = heights.length;
  const span = 7.6;
  const step = span / (n - 1);
  const mid = 1.5;
  for (let i = 0; i < COUNT; i++) {
    const col = i % n;
    const h = heights[col] / 4.2;
    const x = -span / 2 + col * step + (rnd[i] - 0.5) * 0.34;
    const y = -mid + rnd[i] * (h * 3.2) + 0.15;
    const z = (rnd[(i + 137) % COUNT] - 0.5) * 0.75;
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
}

function buildWave(out) {
  const cols = 46;
  const rows = Math.ceil(COUNT / cols);
  for (let i = 0; i < COUNT; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const x = -5 + (c / (cols - 1)) * 10;
    const y = -1.9 + (r / Math.max(1, rows - 1)) * 3.8;
    const z = Math.sin(x * 0.85 + y * 1.1) * 0.75 + Math.cos(y * 1.7) * 0.35;
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
}

function buildStacks(out) {
  const stacks = [-2.0, 0, 2.0];
  const coins = [5, 9, 14];
  for (let i = 0; i < COUNT; i++) {
    const s = i % 3;
    const local = Math.floor(i / 3);
    const total = Math.ceil(COUNT / 3);
    const k = Math.min(coins[s], Math.max(4, Math.round(total / 12)));
    const coinIdx = local % k;
    const ring = Math.floor(local / k);
    const ang = ring * 2.399963 + rnd[i] * 0.6;
    const rad = 0.18 + (ring % 7) * 0.11 + rnd[i] * 0.05;
    out[i * 3] = stacks[s] + Math.cos(ang) * rad;
    out[i * 3 + 1] = -2.1 + coinIdx * 0.34 + (rnd[i] - 0.5) * 0.05;
    out[i * 3 + 2] = Math.sin(ang) * rad;
  }
}

const FORMATIONS = [buildOrb, buildBars, buildWave, buildStacks];

/* ------------------------------------------------------------------ setup */

function init() {
  const canvas = document.getElementById('stage-canvas');
  const stage = document.querySelector('.stage');
  if (!canvas || !stage) return;

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: !isMobile,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    stage.classList.add('is-fallback');
    return;
  }

  const w = window.innerWidth;
  const h = window.innerHeight;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
  renderer.setSize(w, h, false);
  renderer.setClearColor(0x000000, 0);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 80);
  camera.position.set(0, 0, POSE[0].z);

  group = new THREE.Group();
  scene.add(group);

  clock = new THREE.Clock();

  /* ---- particle field ---- */
  const geo = new THREE.BufferGeometry();
  const live = new Float32Array(COUNT * 3);
  positions = live;

  for (let i = 0; i < COUNT; i++) {
    rnd[i] = Math.random();
    sizeAttr[i] = 1.4 + Math.random() * 2.6;
  }

  FORMATIONS[0](live); // start at the orb
  geo.setAttribute('position', new THREE.BufferAttribute(live, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizeAttr, 1));

  uniforms = {
    uTime: { value: 0 },
    uScale: { value: (h * renderer.getPixelRatio()) / 62 },
    uMix: { value: 0 },
    uOpacity: { value: 0.92 },
    uColorA: { value: LIGHT_COLOR.clone() },
    uColorB: { value: DARK_COLOR.clone() },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aRand;
      attribute float aSize;
      uniform float uTime;
      uniform float uScale;
      varying float vRand;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.8 + aRand * 6.2831) * 0.055;
        p.y += cos(uTime * 0.65 + aRand * 6.2831) * 0.055;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale / max(0.6, -mv.z);
        vRand = aRand;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uMix;
      uniform float uOpacity;
      uniform float uTime;
      varying float vRand;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.1, d);
        vec3 col = mix(uColorA, uColorB, uMix);
        col = mix(col, col * 1.35, vRand * 0.6);
        float tw = 0.75 + 0.25 * sin(uTime * 1.7 + vRand * 30.0);
        gl_FragColor = vec4(col, a * uOpacity * (0.5 + 0.5 * vRand) * tw);
      }
    `,
  });

  points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  group.add(points);

  /* ---- solid coin accents (hero only) ---- */
  coinGroup = new THREE.Group();
  const coinMat = new THREE.MeshStandardMaterial({
    color: 0x16a34a,
    metalness: 0.55,
    roughness: 0.28,
    transparent: true,
    opacity: 1,
  });
  const faceMat = new THREE.MeshStandardMaterial({
    color: 0xd1fae5,
    metalness: 0.2,
    roughness: 0.45,
    transparent: true,
    opacity: 1,
  });

  const coinGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.08, 44);
  const faceGeo = new THREE.CircleGeometry(0.3, 40);

  for (let i = 0; i < COIN_COUNT; i++) {
    const c = new THREE.Group();
    const body = new THREE.Mesh(coinGeo, coinMat);
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.rotation.x = -Math.PI / 2;
    face.position.y = 0.049;
    const face2 = face.clone();
    face2.rotation.x = Math.PI / 2;
    face2.position.y = -0.049;
    c.add(body, face, face2);
    const a = (i / COIN_COUNT) * Math.PI * 2;
    c.position.set(Math.cos(a) * 2.5, Math.sin(a * 1.7) * 1.3 + 0.3, Math.sin(a) * 1.3);
    c.rotation.set(Math.random() * 0.8, Math.random() * Math.PI, Math.random() * 0.6);
    c.userData.a = a;
    coinGroup.add(c);
  }
  group.add(coinGroup);

  /* ---- lights ---- */
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd1fae5, 1.05));
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(4, 6, 5);
  scene.add(key);
  const rim = new THREE.PointLight(0x22c55e, 12, 24);
  rim.position.set(-4, -2, 3);
  scene.add(rim);

  /* ---- events ---- */
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  applyFormation(0, true);
  start();
}

/* --------------------------------------------------------------- controls */

function onResize() {
  if (!renderer) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
  renderer.setSize(w, h, false);
  uniforms.uScale.value = (h * renderer.getPixelRatio()) / 62;
  if (prefersReduced) renderOnce();
}

function onPointerMove(e) {
  mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.ty = -(e.clientY / window.innerHeight) * 2 + 1;
}

function onVisibility() {
  if (document.hidden) stop();
  else start();
}

/* Choose the formation whose window is closest to the middle of the viewport */
function updateTargetFromScroll() {
  const windows = document.querySelectorAll('[data-scene]');
  if (!windows.length) return;
  const mid = window.innerHeight * 0.5;
  let best = -1;
  let bestScore = -Infinity;

  windows.forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return;
    const centre = r.top + r.height / 2;
    const dist = Math.abs(centre - mid);
    const overlap = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
    const score = overlap - dist * 0.35;
    if (score > bestScore) {
      bestScore = score;
      best = parseInt(el.dataset.scene, 10);
    }
  });

  if (best >= 0 && best !== targetIndex) {
    targetIndex = best;
    document.dispatchEvent(
      new CustomEvent('scene:change', { detail: { index: targetIndex } })
    );
  }
}

function applyFormation(index, immediate) {
  const builder = FORMATIONS[Math.min(index, FORMATIONS.length - 1)];
  const tmp = new Float32Array(COUNT * 3);
  builder(tmp);
  if (immediate) {
    positions.set(tmp);
    points.geometry.attributes.position.needsUpdate = true;
    currentIndex = index;
    morphIndex = index;
    morphTo = null;
    return;
  }
  morphTo = tmp;
  morphIndex = index;
}

let morphTo = null;
let morphIndex = -1;

/* ------------------------------------------------------------------ loop */

let fpsAccum = 0;
let fpsFrames = 0;
let qualityStep = 0;
let lastQualityCheck = 0;

function tick() {
  rafId = requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  /* formation morph */
  if (morphTo) {
    const pos = positions;
    let done = true;
    for (let i = 0; i < pos.length; i++) {
      const d = morphTo[i] - pos[i];
      if (d > 0.002 || d < -0.002) {
        pos[i] += d * 0.1;
        done = false;
      } else {
        pos[i] = morphTo[i];
      }
    }
    points.geometry.attributes.position.needsUpdate = true;
    if (done) {
      morphTo = null;
      currentIndex = morphIndex;
    }
  }

  /* pose lerp */
  const pose = POSE[Math.min(targetIndex, POSE.length - 1)];
  camera.position.z += (pose.z - camera.position.z) * 0.045;

  const offsetX = window.innerWidth < 992 ? 0 : pose.ox || 0;
  group.position.x += (offsetX - group.position.x) * 0.05;

  mouse.x += (mouse.tx - mouse.x) * 0.05;
  mouse.y += (mouse.ty - mouse.y) * 0.05;

  const baseRX = pose.rx + mouse.y * 0.12;
  const baseRY = pose.ry + mouse.x * 0.28;
  group.rotation.x += (baseRX - group.rotation.x) * 0.05;
  spin += dt * 0.16 * pose.spin;
  group.rotation.y += (baseRY + spin - group.rotation.y) * 0.05;

  /* theme (light band ↔ dark band) */
  themeTarget = document.body.dataset.theme === 'dark' ? 1 : 0;
  themeMix += (themeTarget - themeMix) * 0.05;
  uniforms.uMix.value = themeMix;

  /* coins: visible in the hero only */
  const coinOpacity = targetIndex === 0 ? 1 : 0;
  coinGroup.children.forEach((c, i) => {
    c.children.forEach((m) => {
      m.material.opacity += (coinOpacity - m.material.opacity) * 0.06;
      m.visible = m.material.opacity > 0.02;
    });
    if (!prefersReduced) {
      const a = c.userData.a + t * 0.28;
      c.position.x = Math.cos(a) * 2.5;
      c.position.z = Math.sin(a) * 1.3;
      c.position.y = Math.sin(a * 1.7 + i) * 1.3 + 0.3;
      c.rotation.x += dt * 0.5;
      c.rotation.y += dt * 0.35;
    }
  });

  uniforms.uTime.value = prefersReduced ? 0 : t;
  renderer.render(scene, camera);

  /* adaptive quality: drop DPR, then particle count */
  fpsAccum += dt;
  fpsFrames++;
  if (fpsAccum >= 1.5) {
    const fps = fpsFrames / fpsAccum;
    fpsAccum = 0;
    fpsFrames = 0;
    if (t - lastQualityCheck > 3 && fps < 42 && qualityStep < 2) {
      qualityStep++;
      lastQualityCheck = t;
      if (qualityStep === 1) {
        renderer.setPixelRatio(1);
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        uniforms.uScale.value = window.innerHeight / 62;
      } else {
        points.geometry.setDrawRange(0, Math.floor(COUNT * 0.55));
      }
    }
  }
}

function renderOnce() {
  if (!renderer) return;
  uniforms.uTime.value = 0;
  renderer.render(scene, camera);
}

function start() {
  if (running || prefersReduced || !renderer) return;
  running = true;
  clock.getDelta();
  rafId = requestAnimationFrame(tick);
}

function stop() {
  running = false;
  if (rafId) cancelAnimationFrame(rafId);
}

/* ------------------------------------------------------------------ boot */

let scrollScheduled = false;
function onScroll() {
  if (scrollScheduled) return;
  scrollScheduled = true;
  requestAnimationFrame(() => {
    scrollScheduled = false;
    updateTargetFromScroll();
    if (targetIndex !== currentIndex && morphIndex !== targetIndex) {
      applyFormation(targetIndex, prefersReduced);
    }
    if (prefersReduced) renderOnce();
  });
}

function boot() {
  const canvas = document.getElementById('stage-canvas');
  if (!canvas) return;
  init();
  if (!renderer) return;
  updateTargetFromScroll();
  applyFormation(targetIndex, true);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  if (prefersReduced) renderOnce();
}

boot();

/* Lightweight introspection hook for QA / debugging. */
window.__mmScene = {
  get target() { return targetIndex; },
  get current() { return currentIndex; },
  get morphing() { return morphIndex; },
  get ready() { return !!renderer; },
};
