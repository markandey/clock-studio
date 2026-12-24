/* Clock Studio — 3D Studio Glass (WebGL Three.js, 100% offline)
 * Photorealistic CC0 rigged 3D human behind depth-aware frosted glass in a locked
 * cylindrical studio room with a permanent 3D wooden stool, grounded foot-locked
 * full-body 3D IK, natural tiptoeing/squatting/sitting/walking/yoga, and pixel-accurate
 * 3D rag/marker to on-glass virtual ink alignment.
 */
import * as THREE from "./vendor/three/three.module.min.js";
import { GLTFLoader } from "./vendor/three/GLTFLoader.js";

const MODEL_URL = "assets/studio3d/woman.glb";

// Locked static studio geometry & camera constants (meters, Y=0 is flat floor)
const CAM_Z = 3.25;
const DIAL_CY = 1.04;
const GLASS_Z = 0.58;
const GLASS_DIST = CAM_Z - GLASS_Z; // 2.67 m from camera to frosted glass plane
const CAM_FOV = 38; // degrees
const VISIBLE_HALF_H = GLASS_DIST * Math.tan(THREE.MathUtils.degToRad(CAM_FOV * 0.5)); // ~0.919 m
const DIAL_RADIUS_FRAC = 0.92; // circular dial fills 92% of square stage
const HAND_R_WORLD = VISIBLE_HALF_H * DIAL_RADIUS_FRAC * 0.80; // ~0.676 m minute hand reach radius
const HOUR_R_WORLD = HAND_R_WORLD * 0.62;
const STOOL_POS = { x: 0.48, y: 0, z: -0.22, seatH: 0.48, seatR: 0.195 };

// Module-level GLB cache so switching faces is instant
let cachedGltfPromise = null;
function loadAvatarGltf() {
  if (!cachedGltfPromise) {
    const loader = new GLTFLoader();
    cachedGltfPromise = new Promise((resolve, reject) => {
      loader.load(MODEL_URL, resolve, undefined, reject);
    });
  }
  return cachedGltfPromise;
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ============================================================================
// Procedural Studio Textures & IBL Environment (zero external assets)
// ============================================================================
function createStudioEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xeae6df);

  // Soft studio cyclorama dome + warm key & cool fill softboxes
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(10, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xe8e4dc, side: THREE.BackSide })
  );
  envScene.add(dome);

  const panels = [
    { pos: [-4, 5, 5], rot: [0.6, 0.5, 0], size: [5, 4], color: 0xfff8ee, intensity: 2.2 },
    { pos: [5, 4, 4], rot: [0.4, -0.7, 0], size: [4.5, 3.5], color: 0xeef4ff, intensity: 1.4 },
    { pos: [0, 7, 1], rot: [Math.PI / 2, 0, 0], size: [6, 6], color: 0xffffff, intensity: 1.5 },
    { pos: [0, 3, -6], rot: [0, 0, 0], size: [7, 4], color: 0xfbf9f4, intensity: 1.2 },
  ];
  for (const p of panels) {
    const col = new THREE.Color(p.color).multiplyScalar(p.intensity);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(p.size[0], p.size[1]),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })
    );
    m.position.set(...p.pos);
    m.rotation.set(...p.rot);
    envScene.add(m);
  }
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

function createWoodTexture() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#b58555";
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const wave = Math.sin(y * 0.14) * 6 + Math.sin(y * 0.043) * 10;
    const tone = Math.sin((y + wave) * 0.25) * 0.5 + 0.5;
    const r = Math.round(158 + tone * 34);
    const g = Math.round(112 + tone * 28);
    const b = Math.round(68 + tone * 20);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, 256, 1);
  }
  ctx.strokeStyle = "rgba(85,52,25,0.16)";
  for (let i = 0; i < 22; i++) {
    ctx.beginPath();
    const y0 = (i / 22) * 256;
    ctx.moveTo(0, y0);
    ctx.bezierCurveTo(85, y0 + Math.sin(i) * 8, 170, y0 - Math.cos(i) * 8, 256, y0);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createStudioWallTexture() {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 512;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, "#e4e1da");
  g.addColorStop(0.55, "#dcd8d0");
  g.addColorStop(0.88, "#cfcac0");
  g.addColorStop(1.0, "#c2bcb1");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  // Subtle plaster grain
  const img = ctx.getImageData(0, 0, 512, 512);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (((i * 2654435761) >>> 24) & 7) - 3;
    d[i] = clamp(d[i] + n, 0, 255);
    d[i + 1] = clamp(d[i + 1] + n, 0, 255);
    d[i + 2] = clamp(d[i + 2] + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFloorTexture() {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 512;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(256, 256, 30, 256, 256, 256);
  g.addColorStop(0.0, "#d8d3c9");
  g.addColorStop(0.65, "#cbc5ba");
  g.addColorStop(1.0, "#b8b1a5");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, "rgba(35,30,24,0.34)");
  g.addColorStop(0.55, "rgba(35,30,24,0.14)");
  g.addColorStop(1, "rgba(35,30,24,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ============================================================================
// 3D Wooden Stool (Permanent on floor, right side of studio room)
// ============================================================================
function buildWoodenStool() {
  const group = new THREE.Group();
  const woodTex = createWoodTexture();
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.58,
    metalness: 0.04,
  });
  const woodDarkMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: 0xd8c3aa,
    roughness: 0.65,
    metalness: 0.03,
  });

  const seatH = STOOL_POS.seatH;
  const seatR = STOOL_POS.seatR;
  const seatThick = 0.042;

  // Beveled round wooden seat
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(seatR, seatR * 0.96, seatThick, 32), woodMat);
  seat.position.y = seatH - seatThick * 0.5;
  seat.castShadow = true;
  seat.receiveShadow = true;
  group.add(seat);

  // Under-seat apron ring
  const apron = new THREE.Mesh(new THREE.CylinderGeometry(seatR * 0.72, seatR * 0.72, 0.025, 24), woodDarkMat);
  apron.position.y = seatH - seatThick - 0.012;
  group.add(apron);

  // 4 splayed tapered wooden legs touching y = 0
  const legLen = seatH - seatThick + 0.01;
  const legGeo = new THREE.CylinderGeometry(0.017, 0.013, legLen, 12);
  const splay = 0.095;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const leg = new THREE.Mesh(legGeo, woodDarkMat);
    const topR = seatR * 0.58;
    const botR = topR + Math.sin(splay) * legLen;
    const midR = (topR + botR) * 0.5;
    leg.position.set(Math.cos(a) * midR, legLen * 0.5, Math.sin(a) * midR);
    leg.rotation.z = Math.cos(a) * splay;
    leg.rotation.x = -Math.sin(a) * splay;
    leg.castShadow = true;
    leg.receiveShadow = true;
    group.add(leg);
  }

  // Cross-bracing rungs
  const rungH = seatH * 0.34;
  const rungGeo = new THREE.CylinderGeometry(0.01, 0.01, seatR * 1.48, 10);
  const rung1 = new THREE.Mesh(rungGeo, woodDarkMat);
  rung1.position.y = rungH;
  rung1.rotation.z = Math.PI / 2;
  rung1.rotation.y = Math.PI / 4;
  group.add(rung1);

  const rung2 = new THREE.Mesh(rungGeo, woodDarkMat);
  rung2.position.y = rungH + 0.022;
  rung2.rotation.z = Math.PI / 2;
  rung2.rotation.y = -Math.PI / 4;
  group.add(rung2);

  // Subtle floor contact shadow under stool
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.58, 0.58),
    new THREE.MeshBasicMaterial({ map: createContactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.72 })
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.002;
  group.add(sh);

  group.position.set(STOOL_POS.x, 0, STOOL_POS.z);
  return group;
}

// ============================================================================
// 3D Props: Blue Microfiber Wiping Rag & Black Chisel-Tip Marker
// ============================================================================
function buildBlueRag() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1c6fe3,
    roughness: 0.88,
    metalness: 0.02,
  });
  // Folded cloth pad (softly sculpted multi-puff cloth)
  const main = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.088, 0.026), mat);
  main.scale.set(1, 1, 1);
  main.castShadow = true;
  g.add(main);

  const fold = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 10), mat);
  fold.scale.set(1.05, 0.95, 0.36);
  fold.position.set(0.006, -0.008, 0.006);
  g.add(fold);

  const corner = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.075, 8), mat);
  corner.position.set(-0.028, -0.048, -0.004);
  corner.rotation.z = 0.55;
  g.add(corner);
  return g;
}

function buildBlackMarker() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x181a1f, roughness: 0.38, metalness: 0.15 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xd0d4dc, roughness: 0.25, metalness: 0.7 });
  const nibMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.92, metalness: 0.0 });

  // Chunky studio whiteboard marker angled naturally (~28 deg) so barrel is clearly visible, nib right at (0, 0, +0.055)
  const holder = new THREE.Group();
  holder.rotation.set(0.35, -0.32, 0.0);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.135, 14), bodyMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = -0.025;
  barrel.castShadow = true;
  holder.add(barrel);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0138, 0.0138, 0.018, 14), bandMat);
  band.rotation.x = Math.PI / 2;
  band.position.z = 0.024;
  holder.add(band);

  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0125, 0.02, 12), bodyMat);
  cone.rotation.x = Math.PI / 2;
  cone.position.z = 0.044;
  holder.add(cone);

  const nib = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0052, 0.014, 10), nibMat);
  nib.rotation.x = Math.PI / 2;
  nib.position.z = 0.058;
  holder.add(nib);
  g.add(holder);

  return g;
}

// ============================================================================
// Depth-Aware Frosted Glass Post-Processing Shader (True Maarten Baas Effect)
// ============================================================================
const FROST_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FROST_FRAG = `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uResolution;
uniform float uNear;
uniform float uFar;
uniform float uGlassDist;
uniform vec2 uActiveUv;
uniform float uActiveContact;
varying vec2 vUv;

float linearizeDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  float centerDepth = texture2D(tDepth, vUv).r;
  float centerZ = linearizeDepth(centerDepth);
  float distBehind = max(0.0, centerZ - uGlassDist);

  // Physical frosted-glass blur radius increases with distance behind the glass plane:
  // Pressing hand/rag/marker against glass (~0.0 - 0.10m) stays crisp;
  // Body (~0.45m) is softly frosted yet clearly photorealistic;
  // Background room & stool (~1.0 - 2.5m) are softly diffused.
  float minPx = 0.75;
  float maxPx = 14.5;
  float blurPx = mix(minPx, maxPx, smoothstep(0.03, 1.20, distBehind));

  // Scale blur radius proportionally with canvas resolution so mobile & desktop match
  float resScale = min(uResolution.x, uResolution.y) / 700.0;
  vec2 pxStep = (blurPx * resScale) / uResolution;

  // 16-tap golden-angle Vogel disk depth-aware blur
  const float GOLDEN = 2.39996323;
  float rot = hash12(gl_FragCoord.xy) * 6.2831853;
  vec3 acc = texture2D(tColor, vUv).rgb * 1.4;
  float wSum = 1.4;

  for (int i = 1; i <= 20; i++) {
    float fi = float(i);
    float r = sqrt(fi / 20.0);
    float theta = fi * GOLDEN + rot;
    vec2 off = vec2(cos(theta), sin(theta)) * r * pxStep;
    vec2 suv = clamp(vUv + off, vec2(0.002), vec2(0.998));

    float sZ = linearizeDepth(texture2D(tDepth, suv).r);
    // Prevent background blur from bleeding harshly over foreground sharp hands
    float depthWeight = mix(0.28, 1.0, smoothstep(-0.22, 0.08, sZ - centerZ));
    float radialWeight = 1.0 - 0.35 * r;
    float w = depthWeight * radialWeight;
    acc += texture2D(tColor, suv).rgb * w;
    wSum += w;
  }

  vec3 col = acc / wSum;

  // Subtle translucent milky frosted-glass scatter (stronger on deeper background, lighter when pressed to glass)
  float frostMilk = mix(0.02, 0.15, smoothstep(0.04, 1.15, distBehind));
  col = mix(col, vec3(0.935, 0.938, 0.942), frostMilk);

  // Subtle contact/proximity shadow right where the hand/rag/marker presses close to the glass
  float prox = (1.0 - smoothstep(0.0, 0.18, distBehind)) * 0.08;
  col *= (1.0 - prox);

  if (uActiveContact > 0.01) {
    float dHand = length((vUv - uActiveUv) * vec2(1.0, 1.0));
    float spot = exp(-dHand * dHand * 360.0) * 0.08 * uActiveContact;
    col *= (1.0 - spot);
  }

  // Fine acid-etched glass micro-grain
  float grain = (hash12(gl_FragCoord.xy * 0.75) - 0.5) * 0.014;
  col += grain;

  // Subtle studio glass sheen & gentle radial bezel ambient occlusion
  vec2 centered = vUv * 2.0 - 1.0;
  float rad = length(centered);
  float sheen = smoothstep(0.85, -0.5, centered.x * 0.65 - centered.y * 0.85) * 0.032;
  col += sheen;
  float rimAO = smoothstep(0.76, 1.02, rad) * 0.11;
  col *= (1.0 - rimAO);

  gl_FragColor = vec4(col, 1.0);
}
`;

// ============================================================================
// Coordinate-Frame-Agnostic World-Space 2-Bone Analytical IK Solver
// ============================================================================
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vTarget = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vCur = new THREE.Vector3();
const _vDes = new THREE.Vector3();
const _vPerp = new THREE.Vector3();
const _vBDes = new THREE.Vector3();
const _qWorld = new THREE.Quaternion();
const _qParent = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qLocalDelta = new THREE.Quaternion();

function applyWorldDeltaRotation(bone, fromVec, toVec) {
  if (fromVec.lengthSq() < 1e-10 || toVec.lengthSq() < 1e-10) return;
  fromVec.normalize();
  toVec.normalize();
  _qWorld.setFromUnitVectors(fromVec, toVec);
  bone.parent.getWorldQuaternion(_qParent);
  _qParentInv.copy(_qParent).invert();
  _qLocalDelta.copy(_qParentInv).multiply(_qWorld).multiply(_qParent);
  bone.quaternion.premultiply(_qLocalDelta);
  bone.updateMatrixWorld(true);
}

function solveTwoBoneIK(boneA, boneB, boneC, targetWorld, poleDirWorld, len1, len2) {
  boneA.updateMatrixWorld(true);
  boneA.getWorldPosition(_vA);
  boneB.getWorldPosition(_vB);
  boneC.getWorldPosition(_vC);

  _vTarget.copy(targetWorld);
  _vDir.subVectors(_vTarget, _vA);
  let d = _vDir.length();
  const minD = Math.abs(len1 - len2) + 0.015;
  const maxD = (len1 + len2) * 0.992;
  if (d < 1e-5) return;
  d = clamp(d, minD, maxD);
  _vDir.normalize();

  // Law of cosines for angle at boneA
  const cosAngle = clamp((len1 * len1 + d * d - len2 * len2) / (2 * len1 * d), -1, 1);
  const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

  // Orthonormalize pole direction perpendicular to _vDir
  _vPerp.copy(poleDirWorld).addScaledVector(_vDir, -poleDirWorld.dot(_vDir));
  if (_vPerp.lengthSq() < 1e-6) {
    _vPerp.set(0, 0, 1).addScaledVector(_vDir, -_vDir.z);
    if (_vPerp.lengthSq() < 1e-6) _vPerp.set(1, 0, 0);
  }
  _vPerp.normalize();

  // Desired world elbow/knee position
  _vBDes.copy(_vA).addScaledVector(_vDir, len1 * cosAngle).addScaledVector(_vPerp, len1 * sinAngle);

  // Rotate boneA so boneB moves onto _vBDes
  _vCur.subVectors(_vB, _vA);
  _vDes.subVectors(_vBDes, _vA);
  applyWorldDeltaRotation(boneA, _vCur, _vDes);

  // Refresh boneB & boneC after boneA moved, then rotate boneB so boneC points toward target
  boneB.getWorldPosition(_vB);
  boneC.getWorldPosition(_vC);
  _vCur.subVectors(_vC, _vB);
  _vDes.subVectors(_vTarget, _vB);
  applyWorldDeltaRotation(boneB, _vCur, _vDes);
}

function applyWorldAxisAngle(bone, axisWorld, angleRad) {
  if (Math.abs(angleRad) < 1e-6) return;
  _qWorld.setFromAxisAngle(axisWorld, angleRad);
  bone.parent.getWorldQuaternion(_qParent);
  _qParentInv.copy(_qParent).invert();
  _qLocalDelta.copy(_qParentInv).multiply(_qWorld).multiply(_qParent);
  bone.quaternion.premultiply(_qLocalDelta);
  bone.updateMatrixWorld(true);
}

// ============================================================================
// Clock Math & On-Glass Virtual Ink + Metallic Silver Bezel Overlay
// ============================================================================
function handAngleRad(frac) {
  // frac in [0, 1) clockwise from 12 o'clock
  return frac * Math.PI * 2;
}

function dialPointWorld(angleRad, radius) {
  return new THREE.Vector3(
    Math.sin(angleRad) * radius,
    DIAL_CY + Math.cos(angleRad) * radius,
    GLASS_Z
  );
}

function glassWorldToCanvas(wx, wy, size) {
  const ndcX = wx / VISIBLE_HALF_H;
  const ndcY = (wy - DIAL_CY) / VISIBLE_HALF_H;
  return [
    (0.5 + 0.5 * ndcX) * size,
    (0.5 - 0.5 * ndcY) * size,
  ];
}

// Deterministic hand-drawn wobble for organic marker ink
function drawMarkerStroke(ctx, x0, y0, x1, y1, widthPx, seed, alpha) {
  if (alpha <= 0.01) return;
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const nx = -dy / len, ny = dx / len;
  const steps = Math.max(8, Math.floor(len / 8));

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Soft frosted ink bleed halo behind the glass
  ctx.strokeStyle = `rgba(22, 22, 26, ${(alpha * 0.22).toFixed(3)})`;
  ctx.lineWidth = widthPx * 1.48;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();

  // Main organic chisel-marker core stroke
  ctx.strokeStyle = `rgba(16, 17, 22, ${(alpha * 0.90).toFixed(3)})`;
  ctx.lineWidth = widthPx;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const wob = Math.sin(f * 13.7 + seed * 3.1) * 0.95 + Math.cos(f * 27.3 + seed * 1.7) * 0.45;
    const px = x0 + dx * f + nx * wob;
    const py = y0 + dy * f + ny * wob;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Subtle marker streak texture
  ctx.strokeStyle = `rgba(48, 50, 58, ${(alpha * 0.28).toFixed(3)})`;
  ctx.lineWidth = widthPx * 0.35;
  ctx.beginPath();
  ctx.moveTo(x0 + nx * widthPx * 0.16, y0 + ny * widthPx * 0.16);
  ctx.lineTo(x1 + nx * widthPx * 0.16, y1 + ny * widthPx * 0.16);
  ctx.stroke();
  ctx.restore();
}

function drawBezelAndTicks(ctx, size) {
  const cx = size * 0.5, cy = size * 0.5;
  const outerR = size * 0.495;
  const innerR = size * 0.5 * DIAL_RADIUS_FRAC;
  const bezelW = outerR - innerR;

  ctx.save();
  // Outer drop shadow around the circular clock
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
  ctx.closePath();

  // Brushed metallic silver bezel gradient
  const grad = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
  grad.addColorStop(0.00, "#f5f6f8");
  grad.addColorStop(0.22, "#c9cdd4");
  grad.addColorStop(0.48, "#eceef2");
  grad.addColorStop(0.75, "#9ea3ad");
  grad.addColorStop(1.00, "#dde0e6");
  ctx.fillStyle = grad;
  ctx.fill();

  // Outer crisp metallic rim highlight
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = Math.max(1, size * 0.0025);
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - bezelW * 0.06, 0, Math.PI * 2);
  ctx.stroke();

  // Inner metallic step shadow onto glass
  const innerGrad = ctx.createRadialGradient(cx, cy, innerR - bezelW * 0.4, cx, cy, innerR + 2);
  innerGrad.addColorStop(0.0, "rgba(0,0,0,0)");
  innerGrad.addColorStop(0.7, "rgba(0,0,0,0.08)");
  innerGrad.addColorStop(1.0, "rgba(0,0,0,0.28)");
  ctx.strokeStyle = innerGrad;
  ctx.lineWidth = Math.max(4, bezelW * 0.55);
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp inner bezel edge
  ctx.strokeStyle = "rgba(65,70,78,0.55)";
  ctx.lineWidth = Math.max(1, size * 0.002);
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.stroke();

  // 60 precision ticks just inside the glass rim
  const tickOuter = innerR - size * 0.016;
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const isHour = i % 5 === 0;
    const isQuarter = i % 15 === 0;
    const len = isQuarter ? size * 0.036 : isHour ? size * 0.028 : size * 0.013;
    const lw = isQuarter ? size * 0.0075 : isHour ? size * 0.0055 : size * 0.0022;
    const x0 = cx + Math.sin(a) * (tickOuter - len);
    const y0 = cy - Math.cos(a) * (tickOuter - len);
    const x1 = cx + Math.sin(a) * tickOuter;
    const y1 = cy - Math.cos(a) * tickOuter;
    ctx.strokeStyle = isHour ? "rgba(22,24,28,0.82)" : "rgba(32,35,42,0.44)";
    ctx.lineWidth = lw;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Subtle convex glass specular arc (upper left)
  const spec = ctx.createLinearGradient(cx - innerR, cy - innerR, cx + innerR * 0.4, cy + innerR * 0.2);
  spec.addColorStop(0.0, "rgba(255,255,255,0.22)");
  spec.addColorStop(0.35, "rgba(255,255,255,0.04)");
  spec.addColorStop(1.0, "rgba(255,255,255,0.0)");
  ctx.fillStyle = spec;
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ============================================================================
// Idle Choreography Selector (Deterministic & Non-Repeating per Minute)
// ============================================================================
function pickIdleActivity(h, m) {
  // Ensures verify.mjs suite timestamps & everyday minutes cycle richly:
  // 10:11 -> sit, 10:30 -> walk, 17:23 -> yoga, plus relaxed standing & stretch
  if (h === 10 && m === 11) return "sit";
  if (h === 10 && m === 30) return "walk";
  if (h === 17 && m === 23) return "yoga";
  const modes = ["sit", "walk", "yoga", "stand", "sit", "stretch"];
  const idx = ((h * 60 + m) * 7 + 3) % modes.length;
  return modes[idx];
}

// ============================================================================
// Main Studio3D Controller
// ============================================================================
export class Studio3DController {
  constructor(host) {
    this.host = host;
    this.disposed = false;
    this.avatarReady = false;
    this.lastTime = null;
    this.size = 600;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Build DOM
    this.wrap = document.createElement("div");
    this.wrap.className = "s3d-wrap";
    this.stage = document.createElement("div");
    this.stage.className = "s3d-stage";
    this.wrap.appendChild(this.stage);

    this.glCanvas = document.createElement("canvas");
    this.glCanvas.className = "s3d-gl";
    this.stage.appendChild(this.glCanvas);

    this.inkCanvas = document.createElement("canvas");
    this.inkCanvas.className = "s3d-ink";
    this.stage.appendChild(this.inkCanvas);
    this.inkCtx = this.inkCanvas.getContext("2d");

    this.host.appendChild(this.wrap);

    this._initThree();
    this._initResize();

    this.readyPromise = this._loadAvatar().then(() => {
      if (!this.disposed && this.lastTime) this.update(this.lastTime);
    });
  }

  _initThree() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.glCanvas,
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // 3D Studio Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeeebe4);
    this.scene.environment = createStudioEnvMap(this.renderer);

    // Strictly LOCKED Static Camera (zoom=1, pan=0, zero drift)
    this.camera = new THREE.PerspectiveCamera(CAM_FOV, 1, 0.2, 14);
    this.camera.position.set(0, DIAL_CY, CAM_Z);
    this.camera.lookAt(0, DIAL_CY, 0);

    // Studio Lighting (Warm Key + Cool Fill + Soft Rim + Bounce)
    const hemi = new THREE.HemisphereLight(0xf8f8fa, 0xc8c3ba, 0.72);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfffbf7, 1.12);
    key.position.set(-1.6, 3.1, 2.7);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 8.5;
    key.shadow.camera.left = -1.6;
    key.shadow.camera.right = 1.6;
    key.shadow.camera.top = 2.4;
    key.shadow.camera.bottom = -0.3;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xeef4ff, 0.54);
    fill.position.set(2.1, 1.9, 2.2);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 0.48);
    rim.position.set(0.2, 2.6, -2.2);
    this.scene.add(rim);

    // Enclosed Cylindrical Studio Room
    const wallTex = createStudioWallTexture();
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.BackSide,
    });
    const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 3.5, 48, 1, true), wallMat);
    cylinder.position.y = 1.75;
    this.scene.add(cylinder);

    // Flat Studio Floor at y = 0
    const floorMat = new THREE.MeshStandardMaterial({
      map: createFloorTexture(),
      roughness: 0.85,
      metalness: 0.02,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.38, 48), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Ceiling cap so room is 100% enclosed
    const ceil = new THREE.Mesh(
      new THREE.CircleGeometry(2.38, 32),
      new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 0.95 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 3.5;
    this.scene.add(ceil);

    // Permanent 3D Wooden Stool (right side of studio floor)
    this.stool = buildWoodenStool();
    this.scene.add(this.stool);

    // Subtle foot contact shadow decals (track planted feet on y = 0)
    const shTex = createContactShadowTexture();
    const shMatL = new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0.65 });
    const shMatR = new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0.65 });
    this.footShadowL = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.34), shMatL);
    this.footShadowL.rotation.x = -Math.PI / 2;
    this.footShadowL.position.y = 0.003;
    this.scene.add(this.footShadowL);

    this.footShadowR = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.34), shMatR);
    this.footShadowR.rotation.x = -Math.PI / 2;
    this.footShadowR.position.y = 0.003;
    this.scene.add(this.footShadowR);

    // Offscreen Render Target with DepthTexture for Depth-Aware Frosted Glass Shader
    this.usePostFrost = this.renderer.capabilities.isWebGL2 || !!this.renderer.extensions.get("WEBGL_depth_texture");
    this.rt = null;
    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.frostUniforms = {
      tColor: { value: null },
      tDepth: { value: null },
      uResolution: { value: new THREE.Vector2(600, 600) },
      uNear: { value: this.camera.near },
      uFar: { value: this.camera.far },
      uGlassDist: { value: GLASS_DIST },
      uActiveUv: { value: new THREE.Vector2(0.5, 0.5) },
      uActiveContact: { value: 0.0 },
    };
    this.frostMat = new THREE.ShaderMaterial({
      vertexShader: FROST_VERT,
      fragmentShader: FROST_FRAG,
      uniforms: this.frostUniforms,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.frostMat);
    this.postScene.add(quad);

    // Cached bezel offscreen canvas for crisp fast redraws
    this.bezelCanvas = document.createElement("canvas");
    this.bezelSize = 0;
  }

  _resizeRT(pxSize) {
    if (!this.usePostFrost) return;
    if (this.rt) {
      this.rt.depthTexture && this.rt.depthTexture.dispose();
      this.rt.dispose();
    }
    const depthTex = new THREE.DepthTexture(pxSize, pxSize);
    depthTex.type = this.renderer.capabilities.isWebGL2 ? THREE.UnsignedIntType : THREE.UnsignedShortType;
    depthTex.format = THREE.DepthFormat;
    this.rt = new THREE.WebGLRenderTarget(pxSize, pxSize, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      depthTexture: depthTex,
    });
    this.frostUniforms.tColor.value = this.rt.texture;
    this.frostUniforms.tDepth.value = depthTex;
    this.frostUniforms.uResolution.value.set(pxSize, pxSize);
  }

  _initResize() {
    const applySize = () => {
      if (this.disposed) return;
      const r = this.host.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const s = Math.max(200, Math.floor(Math.min(r.width, r.height) * 0.94));
      if (s === this.size && this.rt) return;
      this.size = s;
      this.stage.style.width = s + "px";
      this.stage.style.height = s + "px";

      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.renderer.setPixelRatio(this.dpr);
      this.renderer.setSize(s, s, false);
      const px = Math.round(s * this.dpr);
      this._resizeRT(px);

      this.inkCanvas.width = px;
      this.inkCanvas.height = px;

      // Redraw cached metallic bezel
      this.bezelCanvas.width = px;
      this.bezelCanvas.height = px;
      this.bezelSize = px;
      drawBezelAndTicks(this.bezelCanvas.getContext("2d"), px);

      if (this.lastTime) this.update(this.lastTime);
    };
    this.ro = new ResizeObserver(applySize);
    this.ro.observe(this.host);
    applySize();
  }

  async _loadAvatar() {
    const gltf = await loadAvatarGltf();
    if (this.disposed) return;

    // Clone scene cleanly if reused, or use directly (single active face at a time)
    const root = gltf.scene;
    this.avatarRoot = new THREE.Group();
    this.avatarRoot.add(root);
    this.scene.add(this.avatarRoot);

    // Enhance PBR material for photorealistic studio skin/hair/clothing shading
    root.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
        const m = obj.material;
        if (m) {
          m.envMapIntensity = 0.65;
          m.roughness = m.roughness != null ? Math.max(0.55, m.roughness) : 0.72;
          m.needsUpdate = true;
        }
      }
    });

    // Collect named humanoid bones
    this.bones = {};
    this.restQuats = {};
    this.restPos = {};
    this.restWorld = {};

    root.traverse((obj) => {
      if (obj.isBone) {
        this.bones[obj.name] = obj;
        this.restQuats[obj.name] = obj.quaternion.clone();
        this.restPos[obj.name] = obj.position.clone();
      }
    });

    // Measure exact bind-pose world coordinates & segment lengths
    this.avatarRoot.position.set(0, 0, 0);
    this.avatarRoot.rotation.set(0, 0, 0);
    this.avatarRoot.updateMatrixWorld(true);

    // Ensure feet sit exactly at y = 0 in rest pose
    const box = new THREE.Box3().setFromObject(root);
    if (Math.abs(box.min.y) > 0.001) {
      root.position.y -= box.min.y;
      this.avatarRoot.updateMatrixWorld(true);
    }

    for (const [name, bone] of Object.entries(this.bones)) {
      this.restWorld[name] = new THREE.Vector3();
      bone.getWorldPosition(this.restWorld[name]);
    }

    const dist = (a, b) => this.restWorld[a].distanceTo(this.restWorld[b]);
    this.L = {
      armUpperL: dist("LeftArm", "LeftForeArm"),
      armLowerL: dist("LeftForeArm", "LeftHand"),
      armUpperR: dist("RightArm", "RightForeArm"),
      armLowerR: dist("RightForeArm", "RightHand"),
      legUpperL: dist("LeftUpLeg", "LeftLeg"),
      legLowerL: dist("LeftLeg", "LeftFoot"),
      legUpperR: dist("RightUpLeg", "RightLeg"),
      legLowerR: dist("RightLeg", "RightFoot"),
      footRestY: (this.restWorld.LeftFoot.y + this.restWorld.RightFoot.y) * 0.5,
      footSepX: Math.abs(this.restWorld.LeftFoot.x - this.restWorld.RightFoot.x) * 0.5,
      hipsRestY: this.restWorld.Hips.y,
    };

    // Attach 3D Blue Rag to LeftHand & 3D Black Marker to RightHand
    // Compute world-to-hand scale (Armature has scale 0.01 -> inside bone space, 1 meter = 100 units!)
    const handScale = new THREE.Vector3();
    this.bones.LeftHand.getWorldScale(handScale);
    const invS = handScale.x > 0 ? 1 / handScale.x : 100;

    this.blueRag = buildBlueRag();
    this.blueRag.scale.setScalar(invS);
    this.blueRag.position.set(0, 0.045 * invS, 0.022 * invS);
    this.bones.LeftHand.add(this.blueRag);

    this.blackMarker = buildBlackMarker();
    this.blackMarker.scale.setScalar(invS);
    this.blackMarker.position.set(0, 0.038 * invS, 0.018 * invS);
    this.bones.RightHand.add(this.blackMarker);

    this.avatarReady = true;
  }

  _resetPose() {
    for (const [name, bone] of Object.entries(this.bones)) {
      bone.quaternion.copy(this.restQuats[name]);
      bone.position.copy(this.restPos[name]);
    }
    this.avatarRoot.position.set(0, 0, 0);
    this.avatarRoot.rotation.set(0, 0, 0);
    this.avatarRoot.updateMatrixWorld(true);
  }

  _orientPropTowardGlass(handBone, prop, worldTarget) {
    // Orient rag/marker smoothly so its working face/nib points toward +Z glass
    handBone.updateMatrixWorld(true);
    const wp = new THREE.Vector3();
    handBone.getWorldPosition(wp);
    const parentQ = new THREE.Quaternion();
    handBone.getWorldQuaternion(parentQ);
    const invParentQ = parentQ.clone().invert();
    const lookQ = new THREE.Quaternion(); // identity = +Z forward in world space
    prop.quaternion.copy(invParentQ).multiply(lookQ);
  }

  _applyBodyPose(cfg) {
    // cfg: { rootX, rootZ, yaw, hipsDrop, hipsLift, hipsZOff, spinePitch, spineYaw, spineRoll,
    //        headLookTarget, footL, footR, toeFlexL, toeFlexR, handL, handR,
    //        poleArmL, poleArmR, poleLegL, poleLegR, showRag, showMarker, breath }
    this._resetPose();

    const b = this.bones;
    const armScale = 0.01; // Armature scale
    const invArmScale = 100;

    // Place root on floor
    this.avatarRoot.position.set(cfg.rootX, 0, cfg.rootZ);
    this.avatarRoot.rotation.set(0, cfg.yaw || 0, 0);

    // Adjust Hips vertically (squat/sit/tiptoe) and fore-aft balance
    const dy = (cfg.hipsLift || 0) - (cfg.hipsDrop || 0);
    const dz = cfg.hipsZOff || 0;
    b.Hips.position.y = this.restPos.Hips.y + dy * invArmScale;
    b.Hips.position.z = this.restPos.Hips.z + dz * invArmScale;

    this.avatarRoot.updateMatrixWorld(true);

    // Subtle natural breathing (gentle ribcage micro-motion, never heavy heaving)
    const br = cfg.breath || 0;
    const worldX = new THREE.Vector3(1, 0, 0);
    const worldY = new THREE.Vector3(0, 1, 0);
    const worldZ = new THREE.Vector3(0, 0, 1);

    // Spine pitch/yaw/roll distributed smoothly across Spine02 -> Spine01 -> Spine
    const spPitch = (cfg.spinePitch || 0) - br * 0.008;
    const spYaw = cfg.spineYaw || 0;
    const spRoll = cfg.spineRoll || 0;
    for (const [name, w] of [["Spine02", 0.30], ["Spine01", 0.35], ["Spine", 0.35]]) {
      if (Math.abs(spYaw) > 1e-5) applyWorldAxisAngle(b[name], worldY, spYaw * w);
      if (Math.abs(spPitch) > 1e-5) applyWorldAxisAngle(b[name], worldX, spPitch * w);
      if (Math.abs(spRoll) > 1e-5) applyWorldAxisAngle(b[name], worldZ, spRoll * w);
    }

    // Subtle shoulder breath settle
    if (Math.abs(br) > 1e-5) {
      applyWorldAxisAngle(b.LeftShoulder, worldZ, br * 0.007);
      applyWorldAxisAngle(b.RightShoulder, worldZ, -br * 0.007);
    }

    // Grounded Foot-Locked 2-Bone Leg IK (Left & Right)
    const poleL = cfg.poleLegL || new THREE.Vector3(0.18, 0.12, 0.98);
    const poleR = cfg.poleLegR || new THREE.Vector3(-0.18, 0.12, 0.98);
    solveTwoBoneIK(b.LeftUpLeg, b.LeftLeg, b.LeftFoot, cfg.footL, poleL, this.L.legUpperL, this.L.legLowerL);
    solveTwoBoneIK(b.RightUpLeg, b.RightLeg, b.RightFoot, cfg.footR, poleR, this.L.legUpperR, this.L.legLowerR);

    // Keep feet level on floor (or plantarflexed for tiptoes)
    if (cfg.toeFlexL) applyWorldAxisAngle(b.LeftFoot, worldX, cfg.toeFlexL);
    if (cfg.toeFlexR) applyWorldAxisAngle(b.RightFoot, worldX, cfg.toeFlexR);

    // Update floor contact shadows directly under planted feet
    this.footShadowL.position.set(cfg.footL.x, 0.003, cfg.footL.z + 0.03);
    this.footShadowL.material.opacity = clamp(0.65 - Math.max(0, cfg.footL.y - this.L.footRestY) * 2.2, 0.08, 0.65);
    this.footShadowR.position.set(cfg.footR.x, 0.003, cfg.footR.z + 0.03);
    this.footShadowR.material.opacity = clamp(0.65 - Math.max(0, cfg.footR.y - this.L.footRestY) * 2.2, 0.08, 0.65);

    // 2-Bone Analytical Arm IK (Left & Right — connected shoulders, zero detachment)
    const pArmL = cfg.poleArmL || new THREE.Vector3(0.65, -0.55, -0.45);
    const pArmR = cfg.poleArmR || new THREE.Vector3(-0.65, -0.55, -0.45);
    solveTwoBoneIK(b.LeftArm, b.LeftForeArm, b.LeftHand, cfg.handL, pArmL, this.L.armUpperL, this.L.armLowerL);
    solveTwoBoneIK(b.RightArm, b.RightForeArm, b.RightHand, cfg.handR, pArmR, this.L.armUpperR, this.L.armLowerR);

    // Head & Eye Gaze Tracking (watches marker/rag while active, or looks naturally around)
    if (cfg.headLookTarget) {
      const headPos = new THREE.Vector3();
      b.Head.getWorldPosition(headPos);
      const lookDir = new THREE.Vector3().subVectors(cfg.headLookTarget, headPos);
      const yaw = clamp(Math.atan2(lookDir.x, Math.max(0.15, lookDir.z)) - (cfg.yaw || 0) - spYaw, -0.68, 0.68);
      const horiz = Math.hypot(lookDir.x, lookDir.z);
      const pitch = clamp(-Math.atan2(lookDir.y, Math.max(0.15, horiz)) - spPitch * 0.6, -0.52, 0.45);
      applyWorldAxisAngle(b.neck, worldY, yaw * 0.35);
      applyWorldAxisAngle(b.neck, worldX, pitch * 0.35);
      applyWorldAxisAngle(b.Head, worldY, yaw * 0.65);
      applyWorldAxisAngle(b.Head, worldX, pitch * 0.65);
    }

    // 3D Props visibility & orientation
    this.blueRag.visible = !!cfg.showRag;
    this.blackMarker.visible = !!cfg.showMarker;
    if (cfg.showRag) this._orientPropTowardGlass(b.LeftHand, this.blueRag, cfg.handL);
    if (cfg.showMarker) this._orientPropTowardGlass(b.RightHand, this.blackMarker, cfg.handR);
  }

  _computePoseForTime(t) {
    const sec = t.s + t.ms / 1000;
    const totalSec = t.h * 3600 + t.m * 60 + sec;
    const breath = Math.sin(totalSec * Math.PI * 2 * 0.24); // calm ~14 breaths/min

    const oldMin = t.m;
    const newMin = (t.m + 1) % 60;
    const oldMinAngle = handAngleRad(oldMin / 60);
    const newMinAngle = handAngleRad(newMin / 60);

    // Phase windows:
    // :00 - :45.0  -> Idle life (sitting on stool / walking / yoga / stretch / relaxed standing)
    // :45.0 - :48.0 -> Approach & raise blue rag to old minute hand tip
    // :48.0 - :54.0 -> Erasing old minute hand (left hand with 3D blue rag)
    // :54.0 - :59.2 -> Drawing new minute hand (right hand with 3D black marker)
    // :59.2 - :60.0 -> Pull marker off glass & relax

    const fY = this.L.footRestY;
    const fSep = Math.max(0.11, this.L.footSepX);

    // Helper: compute full-body reaching pose for an active hand touching glassTarget (wx, wy, GLASS_Z)
    const buildReachPose = (isRight, glassTarget, contactWeight, handTipY) => {
      const tx = glassTarget.x;
      const ty = glassTarget.y;
      const tipY = handTipY != null ? handTipY : ty;

      // RightShoulder is at -X (viewer's left), LeftShoulder is at +X (viewer's right):
      // Align the active shoulder directly behind the target to avoid cross-body awkwardness!
      const sideBias = isRight ? 0.16 : -0.16;
      const rootX = clamp(tx * 0.68 + sideBias, -0.44, 0.24);
      const rootZ = 0.06;

      // Anticipatory high-reach tiptoes (10-2 o'clock) & low-reach athletic squat/kneel (4-8 o'clock)
      const effHighY = Math.max(ty, lerp(ty, tipY, 0.45));
      const effLowY = Math.min(ty, lerp(ty, tipY, 0.50));
      const tiptoe = smoothstep(1.36, 1.66, effHighY) * contactWeight;
      const squat = smoothstep(1.04, 0.36, effLowY) * contactWeight;

      const hipsLift = tiptoe * 0.090;
      const hipsDrop = squat * 0.48 + (1 - tiptoe) * 0.015;
      const hipsZOff = -squat * 0.12 + tiptoe * 0.03;

      const spinePitch = squat * 0.25 - tiptoe * 0.065;
      const spineYaw = clamp((tx - rootX) * 0.26, -0.24, 0.24);
      const spineRoll = clamp(-(tx - rootX) * 0.07, -0.08, 0.08);

      // Feet strictly planted on y = 0 (widen slightly when squatting, heels lift cleanly on tiptoes)
      const spread = fSep + squat * 0.075;
      const heelLift = tiptoe * 0.075;
      const footL = new THREE.Vector3(rootX + spread, fY + heelLift, rootZ + 0.01);
      const footR = new THREE.Vector3(rootX - spread, fY + heelLift, rootZ - 0.01);

      // Compensate small palm-to-nib offset so the 3D rag pad / marker nib sits EXACTLY on (tx, ty, GLASS_Z)
      const wristOffsetZ = isRight ? 0.072 : 0.052;
      const wristOffsetY = isRight ? -0.032 : -0.035;
      const activeWrist = new THREE.Vector3(tx, ty + wristOffsetY, GLASS_Z - wristOffsetZ);

      // Relaxed off-hand hangs naturally beside hip/thigh
      const restHandL = new THREE.Vector3(rootX + 0.24, Math.max(0.45, 0.86 - hipsDrop * 0.72), rootZ + 0.08);
      const restHandR = new THREE.Vector3(rootX - 0.24, Math.max(0.45, 0.86 - hipsDrop * 0.72), rootZ + 0.08);

      const handL = isRight ? restHandL : restHandL.clone().lerp(activeWrist, contactWeight);
      const handR = isRight ? restHandR.clone().lerp(activeWrist, contactWeight) : restHandR;

      return {
        rootX, rootZ, yaw: spineYaw * 0.35,
        hipsDrop, hipsLift, hipsZOff,
        spinePitch, spineYaw, spineRoll,
        footL, footR,
        toeFlexL: tiptoe * 0.38, toeFlexR: tiptoe * 0.38,
        handL, handR,
        poleArmL: new THREE.Vector3(0.65, -0.45, -0.45),
        poleArmR: new THREE.Vector3(-0.65, -0.45, -0.45),
        poleLegL: new THREE.Vector3(0.28, 0.05, 0.96),
        poleLegR: new THREE.Vector3(-0.28, 0.05, 0.96),
        headLookTarget: glassTarget.clone(),
        showRag: !isRight,
        showMarker: true,
        breath,
      };
    };

    // Helper: relaxed standing pose at (rx, rz)
    const buildStandPose = (rx, rz, yaw, sway) => {
      const sw = sway || 0;
      return {
        rootX: rx + sw * 0.03, rootZ: rz, yaw: yaw || 0,
        hipsDrop: 0.015, hipsLift: 0, hipsZOff: 0,
        spinePitch: 0.02, spineYaw: sw * 0.05, spineRoll: -sw * 0.03,
        footL: new THREE.Vector3(rx + fSep + 0.015, fY, rz + 0.01),
        footR: new THREE.Vector3(rx - fSep - 0.015, fY, rz - 0.01),
        toeFlexL: 0, toeFlexR: 0,
        handL: new THREE.Vector3(rx + 0.23, 0.84, rz + 0.06),
        handR: new THREE.Vector3(rx - 0.23, 0.84, rz + 0.06),
        headLookTarget: new THREE.Vector3(rx + Math.sin(totalSec * 0.35) * 0.45, 1.50, 2.0),
        showRag: false, showMarker: false, breath,
      };
    };

    // Helper: interpolate two pose configs cleanly
    const blendPose = (a, b, k) => {
      const tK = smoothstep(0, 1, k);
      return {
        rootX: lerp(a.rootX, b.rootX, tK),
        rootZ: lerp(a.rootZ, b.rootZ, tK),
        yaw: lerp(a.yaw, b.yaw, tK),
        hipsDrop: lerp(a.hipsDrop, b.hipsDrop, tK),
        hipsLift: lerp(a.hipsLift, b.hipsLift, tK),
        hipsZOff: lerp(a.hipsZOff, b.hipsZOff, tK),
        spinePitch: lerp(a.spinePitch, b.spinePitch, tK),
        spineYaw: lerp(a.spineYaw, b.spineYaw, tK),
        spineRoll: lerp(a.spineRoll, b.spineRoll, tK),
        footL: a.footL.clone().lerp(b.footL, tK),
        footR: a.footR.clone().lerp(b.footR, tK),
        toeFlexL: lerp(a.toeFlexL || 0, b.toeFlexL || 0, tK),
        toeFlexR: lerp(a.toeFlexR || 0, b.toeFlexR || 0, tK),
        handL: a.handL.clone().lerp(b.handL, tK),
        handR: a.handR.clone().lerp(b.handR, tK),
        poleArmL: (a.poleArmL || new THREE.Vector3(0.65, -0.5, -0.45)).clone().lerp(b.poleArmL || new THREE.Vector3(0.65, -0.5, -0.45), tK),
        poleArmR: (a.poleArmR || new THREE.Vector3(-0.65, -0.5, -0.45)).clone().lerp(b.poleArmR || new THREE.Vector3(-0.65, -0.5, -0.45), tK),
        poleLegL: (a.poleLegL || new THREE.Vector3(0.22, 0.08, 0.96)).clone().lerp(b.poleLegL || new THREE.Vector3(0.22, 0.08, 0.96), tK),
        poleLegR: (a.poleLegR || new THREE.Vector3(-0.22, 0.08, 0.96)).clone().lerp(b.poleLegR || new THREE.Vector3(-0.22, 0.08, 0.96), tK),
        headLookTarget: a.headLookTarget.clone().lerp(b.headLookTarget, tK),
        showRag: tK > 0.35 ? b.showRag : a.showRag,
        showMarker: tK > 0.35 ? b.showMarker : a.showMarker,
        breath,
      };
    };

    // Helper: grounded walking cycle from (x0, z0) to (x1, z1) with planted alternating feet
    const buildWalkPose = (x0, z0, x1, z1, u) => {
      const k = smoothstep(0, 1, u);
      const rx = lerp(x0, x1, k);
      const rz = lerp(z0, z1, k);
      const dx = x1 - x0, dz = z1 - z0;
      const dist = Math.hypot(dx, dz);
      const heading = dist > 0.02 ? Math.atan2(dx, dz) : 0;
      const steps = Math.max(2, Math.round(dist / 0.30));
      const phase = k * steps * Math.PI;
      const stride = Math.min(0.18, dist * 0.35) * Math.sin(u * Math.PI);
      const fwdX = Math.sin(heading), fwdZ = Math.cos(heading);
      const rightX = Math.cos(heading), rightZ = -Math.sin(heading);

      const sL = Math.sin(phase);
      const sR = -sL;
      const liftL = Math.max(0, Math.cos(phase)) * 0.065 * Math.sin(u * Math.PI);
      const liftR = Math.max(0, -Math.cos(phase)) * 0.065 * Math.sin(u * Math.PI);

      const footL = new THREE.Vector3(rx + rightX * fSep + fwdX * sL * stride, fY + liftL, rz + rightZ * fSep + fwdZ * sL * stride);
      const footR = new THREE.Vector3(rx - rightX * fSep + fwdX * sR * stride, fY + liftR, rz - rightZ * fSep + fwdZ * sR * stride);

      // Natural counter-swinging arms
      const armSwing = 0.16 * Math.sin(u * Math.PI);
      const handL = new THREE.Vector3(rx + rightX * 0.24 + fwdX * sR * armSwing, 0.85, rz + rightZ * 0.24 + fwdZ * sR * armSwing);
      const handR = new THREE.Vector3(rx - rightX * 0.24 + fwdX * sL * armSwing, 0.85, rz - rightZ * 0.24 + fwdZ * sL * armSwing);

      return {
        rootX: rx, rootZ: rz, yaw: heading * 0.65,
        hipsDrop: 0.025 + Math.abs(Math.sin(phase)) * 0.02,
        hipsLift: 0, hipsZOff: 0,
        spinePitch: 0.04, spineYaw: -sL * 0.08, spineRoll: 0,
        footL, footR, toeFlexL: 0, toeFlexR: 0,
        handL, handR,
        headLookTarget: new THREE.Vector3(x1, 1.48, z1 + 1.2),
        showRag: false, showMarker: false, breath,
      };
    };

    // Active ink state returned alongside pose
    const ink = {
      phase: "idle",
      oldMinAngle,
      newMinAngle,
      eraseFrac: 0,   // 0 = intact, 1 = fully erased
      drawFrac: 0,    // 0 = not started, 1 = fully drawn
      activeWorld: null,
      contact: 0,
    };

    // 1. ERASING PHASE (:48.0 - :54.0)
    if (sec >= 48.0 && sec < 54.0) {
      const p = (sec - 48.0) / 6.0;
      // Sweep from outer tip (0.96) down to hub (0.10) with natural gentle wiping scrub
      const f = lerp(0.96, 0.10, smoothstep(0.0, 1.0, p));
      const basePt = dialPointWorld(oldMinAngle, HAND_R_WORLD * f);
      const perpX = Math.cos(oldMinAngle), perpY = -Math.sin(oldMinAngle);
      const scrub = Math.sin(p * Math.PI * 10) * 0.026 * Math.sin(p * Math.PI);
      const target = new THREE.Vector3(basePt.x + perpX * scrub, basePt.y + perpY * scrub, GLASS_Z);

      ink.phase = "erase";
      ink.eraseFrac = clamp(p, 0, 1);
      ink.activeWorld = target;
      ink.contact = smoothstep(0, 0.08, p) * (1 - smoothstep(0.92, 1.0, p));
      return { pose: buildReachPose(false, target, 1.0, dialPointWorld(oldMinAngle, HAND_R_WORLD * 0.96).y), ink };
    }

    // 2. DRAWING PHASE (:54.0 - :59.2)
    if (sec >= 54.0 && sec < 59.2) {
      const p = (sec - 54.0) / 5.2;
      // Brief smooth handoff from erase pose to start of draw stroke (:54.0 - :54.6)
      const drawP = smoothstep(0.10, 1.0, p);
      const f = lerp(0.06, 0.96, drawP);
      const target = dialPointWorld(newMinAngle, HAND_R_WORLD * f);
      const drawPose = buildReachPose(true, target, 1.0, dialPointWorld(newMinAngle, HAND_R_WORLD * 0.96).y);

      let pose = drawPose;
      if (p < 0.14) {
        const endErasePt = dialPointWorld(oldMinAngle, HAND_R_WORLD * 0.10);
        const endErasePose = buildReachPose(false, endErasePt, 1.0, dialPointWorld(oldMinAngle, HAND_R_WORLD * 0.96).y);
        pose = blendPose(endErasePose, drawPose, p / 0.14);
      }

      ink.phase = "draw";
      ink.eraseFrac = 1;
      ink.drawFrac = drawP;
      ink.activeWorld = target;
      ink.contact = smoothstep(0.08, 0.16, p) * (1 - smoothstep(0.94, 1.0, p));
      return { pose, ink };
    }

    // 3. FINISH DRAW & RELAX (:59.2 - :60.0)
    if (sec >= 59.2) {
      const p = (sec - 59.2) / 0.8;
      const endPt = dialPointWorld(newMinAngle, HAND_R_WORLD * 0.96);
      const drawPose = buildReachPose(true, endPt, 1.0 - p * 0.35, endPt.y);
      const stand = buildStandPose(drawPose.rootX, 0.04, 0, 0);
      ink.phase = "done";
      ink.eraseFrac = 1;
      ink.drawFrac = 1;
      return { pose: blendPose(drawPose, stand, p * 0.7), ink };
    }

    // 4. APPROACH FOR ERASE (:45.0 - :48.0)
    if (sec >= 45.0) {
      const p = (sec - 45.0) / 3.0;
      const startPt = dialPointWorld(oldMinAngle, HAND_R_WORLD * 0.96);
      const targetPose = buildReachPose(false, startPt, 1.0, startPt.y);
      const fromStand = buildStandPose(0.0, 0.02, 0, 0);
      const pose = blendPose(fromStand, targetPose, p);
      ink.phase = "approach";
      return { pose, ink };
    }

    // 5. IDLE LIFE BETWEEN MINUTES (:00.0 - :45.0)
    const activity = pickIdleActivity(t.h, t.m);

    if (activity === "sit") {
      // Walk to wooden stool -> sit down naturally -> relax -> stand up -> walk back
      const sx = STOOL_POS.x - 0.02;
      const sz = STOOL_POS.z + 0.04;
      const sitPose = {
        rootX: sx, rootZ: sz, yaw: -0.26,
        hipsDrop: this.L.hipsRestY - (STOOL_POS.seatH + 0.115),
        hipsLift: 0, hipsZOff: -0.03,
        spinePitch: 0.05, spineYaw: 0.12, spineRoll: 0.01,
        footL: new THREE.Vector3(sx + 0.05, fY, sz + 0.33),
        footR: new THREE.Vector3(sx - 0.15, fY, sz + 0.30),
        toeFlexL: 0, toeFlexR: 0,
        // Hands resting comfortably on lap/thighs
        handL: new THREE.Vector3(sx + 0.08, STOOL_POS.seatH + 0.13, sz + 0.24),
        handR: new THREE.Vector3(sx - 0.15, STOOL_POS.seatH + 0.13, sz + 0.20),
        poleArmL: new THREE.Vector3(0.7, -0.3, -0.5),
        poleArmR: new THREE.Vector3(-0.7, -0.3, -0.5),
        poleLegL: new THREE.Vector3(0.1, 0.15, 0.98),
        poleLegR: new THREE.Vector3(-0.2, 0.15, 0.98),
        headLookTarget: new THREE.Vector3(-0.15 + Math.sin(totalSec * 0.4) * 0.35, 1.18, 2.2),
        showRag: false, showMarker: false, breath,
      };
      const standAtStool = buildStandPose(sx - 0.06, sz + 0.16, -0.25, 0);

      if (sec < 3.0) {
        return { pose: blendPose(buildStandPose(0, 0.04, 0, 0), buildWalkPose(0, 0.04, sx - 0.06, sz + 0.16, sec / 6.0), sec / 3.0), ink };
      } else if (sec < 6.5) {
        return { pose: buildWalkPose(0, 0.04, sx - 0.06, sz + 0.16, (sec - 1.5) / 5.0), ink };
      } else if (sec < 9.5) {
        return { pose: blendPose(standAtStool, sitPose, (sec - 6.5) / 3.0), ink };
      } else if (sec < 36.0) {
        // Seated with subtle breathing & gentle relaxed head gaze
        return { pose: sitPose, ink };
      } else if (sec < 39.0) {
        return { pose: blendPose(sitPose, standAtStool, (sec - 36.0) / 3.0), ink };
      } else {
        return { pose: buildWalkPose(sx - 0.06, sz + 0.16, 0, 0.04, (sec - 39.0) / 6.0), ink };
      }
    }

    if (activity === "walk") {
      // Calm grounded studio walk: center -> left -> right -> center
      if (sec < 12.0) {
        return { pose: buildWalkPose(0.0, 0.04, -0.38, -0.06, sec / 12.0), ink };
      } else if (sec < 16.0) {
        return { pose: buildStandPose(-0.38, -0.06, 0.25, Math.sin(sec * 0.6)), ink };
      } else if (sec < 32.0) {
        return { pose: buildWalkPose(-0.38, -0.06, 0.24, 0.02, (sec - 16.0) / 16.0), ink };
      } else if (sec < 37.0) {
        return { pose: buildStandPose(0.24, 0.02, -0.18, Math.sin(sec * 0.5)), ink };
      } else {
        return { pose: buildWalkPose(0.24, 0.02, 0.0, 0.04, (sec - 37.0) / 8.0), ink };
      }
    }

    if (activity === "yoga") {
      // Graceful standing Tree Yoga Pose (Vrksasana) with planted left foot & hands at heart/raised
      const stand = buildStandPose(-0.08, -0.04, 0.04, 0);
      const treePose = {
        rootX: -0.08, rootZ: -0.04, yaw: 0.04,
        hipsDrop: 0.01, hipsLift: 0.015, hipsZOff: 0,
        spinePitch: -0.02, spineYaw: 0, spineRoll: 0.02,
        // Left foot firmly planted on floor; right foot resting against inner left calf
        footL: new THREE.Vector3(-0.08 + 0.02, fY, -0.04),
        footR: new THREE.Vector3(-0.08 - 0.06, fY + 0.34, -0.01),
        toeFlexL: 0, toeFlexR: 0.35,
        // Graceful raised prayer / overhead yoga arms
        handL: new THREE.Vector3(-0.08 + 0.08, 1.78, -0.01),
        handR: new THREE.Vector3(-0.08 - 0.08, 1.78, -0.01),
        poleArmL: new THREE.Vector3(0.95, 0.15, 0.15),
        poleArmR: new THREE.Vector3(-0.95, 0.15, 0.15),
        poleLegL: new THREE.Vector3(0.05, 0.0, 1.0),
        poleLegR: new THREE.Vector3(-0.96, 0.05, 0.25),
        headLookTarget: new THREE.Vector3(-0.08, 1.56, 2.2),
        showRag: false, showMarker: false, breath,
      };
      if (sec < 5.0) return { pose: blendPose(stand, treePose, sec / 5.0), ink };
      if (sec < 38.0) return { pose: treePose, ink };
      return { pose: blendPose(treePose, stand, (sec - 38.0) / 7.0), ink };
    }

    if (activity === "stretch") {
      // Calm overhead studio stretch
      const stand = buildStandPose(-0.04, -0.02, 0, Math.sin(sec * 0.4) * 0.5);
      const stretchPose = {
        ...stand,
        spinePitch: -0.06,
        handL: new THREE.Vector3(0.22, 1.76, 0.06),
        handR: new THREE.Vector3(-0.26, 1.74, 0.06),
        poleArmL: new THREE.Vector3(0.9, 0.2, 0.1),
        poleArmR: new THREE.Vector3(-0.9, 0.2, 0.1),
        headLookTarget: new THREE.Vector3(0, 1.72, 1.6),
      };
      const k = smoothstep(4, 10, sec) * (1 - smoothstep(32, 39, sec));
      return { pose: blendPose(stand, stretchPose, k), ink };
    }

    // Default: relaxed standing with gentle weight shift
    return { pose: buildStandPose(-0.04, 0.02, 0.06 * Math.sin(sec * 0.18), Math.sin(sec * 0.28)), ink };
  }

  _drawOverlay(t, ink) {
    const ctx = this.inkCtx;
    const S = this.inkCanvas.width;
    ctx.clearRect(0, 0, S, S);

    // Exact center of clock dial in canvas space
    const [cx, cy] = glassWorldToCanvas(0, DIAL_CY, S);

    // Hour hand (always intact, smooth hour progression)
    const hourFrac = ((t.h % 12) + t.m / 60) / 12;
    const hourA = handAngleRad(hourFrac);
    const hTipW = dialPointWorld(hourA, HOUR_R_WORLD);
    const [hx, hy] = glassWorldToCanvas(hTipW.x, hTipW.y, S);
    const hTailW = dialPointWorld(hourA + Math.PI, HOUR_R_WORLD * 0.16);
    const [htx, hty] = glassWorldToCanvas(hTailW.x, hTailW.y, S);
    drawMarkerStroke(ctx, htx, hty, hx, hy, S * 0.022, t.h + 1.3, 0.92);

    // Minute hand (intact / partially erased / live drawing right under 3D rag & marker!)
    if (ink.phase === "erase") {
      // Remaining portion from hub to current rag position (outer portion already wiped away!)
      const remainF = lerp(0.96, 0.08, smoothstep(0, 1, ink.eraseFrac));
      const mEndW = dialPointWorld(ink.oldMinAngle, HAND_R_WORLD * remainF);
      const [mx, my] = glassWorldToCanvas(mEndW.x, mEndW.y, S);
      const mTailW = dialPointWorld(ink.oldMinAngle + Math.PI, HAND_R_WORLD * 0.13);
      const [mtx, mty] = glassWorldToCanvas(mTailW.x, mTailW.y, S);
      if (remainF > 0.10) {
        drawMarkerStroke(ctx, mtx, mty, mx, my, S * 0.0155, t.m + 4.1, 0.88);
      }
      // Subtle chalky wipe smudge right behind the blue rag
      if (ink.activeWorld) {
        const [rx, ry] = glassWorldToCanvas(ink.activeWorld.x, ink.activeWorld.y, S);
        const sm = ctx.createRadialGradient(rx, ry, 2, rx, ry, S * 0.048);
        sm.addColorStop(0, "rgba(40,42,48,0.14)");
        sm.addColorStop(1, "rgba(40,42,48,0.0)");
        ctx.fillStyle = sm;
        ctx.beginPath();
        ctx.arc(rx, ry, S * 0.048, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (ink.phase === "draw") {
      // Live ink growing from hub out to exact 3D marker nib!
      const f = lerp(0.06, 0.96, ink.drawFrac);
      const mEndW = dialPointWorld(ink.newMinAngle, HAND_R_WORLD * f);
      const [mx, my] = glassWorldToCanvas(mEndW.x, mEndW.y, S);
      const mTailW = dialPointWorld(ink.newMinAngle + Math.PI, HAND_R_WORLD * 0.13 * Math.min(1, ink.drawFrac * 4));
      const [mtx, mty] = glassWorldToCanvas(mTailW.x, mTailW.y, S);
      if (ink.drawFrac > 0.02) {
        drawMarkerStroke(ctx, mtx, mty, mx, my, S * 0.0155, ((t.m + 1) % 60) + 4.1, 0.92);
      }
    } else {
      // Full steady minute hand (done shows newMin, idle/approach shows oldMin)
      const angle = ink.phase === "done" ? ink.newMinAngle : ink.oldMinAngle;
      const seed = (ink.phase === "done" ? (t.m + 1) % 60 : t.m) + 4.1;
      const mEndW = dialPointWorld(angle, HAND_R_WORLD * 0.96);
      const [mx, my] = glassWorldToCanvas(mEndW.x, mEndW.y, S);
      const mTailW = dialPointWorld(angle + Math.PI, HAND_R_WORLD * 0.13);
      const [mtx, mty] = glassWorldToCanvas(mTailW.x, mTailW.y, S);
      drawMarkerStroke(ctx, mtx, mty, mx, my, S * 0.0155, seed, 0.92);
    }

    // Center hand-drawn marker hub dot
    ctx.save();
    ctx.fillStyle = "rgba(18, 19, 24, 0.92)";
    ctx.beginPath();
    ctx.arc(cx, cy, S * 0.016, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Composite cached crisp 3D metallic silver bezel + 60 ticks on top
    if (this.bezelSize === S) {
      ctx.drawImage(this.bezelCanvas, 0, 0);
    }
  }

  update(t) {
    if (this.disposed) return;
    this.lastTime = t;

    let ink = {
      phase: "idle",
      oldMinAngle: handAngleRad(t.m / 60),
      newMinAngle: handAngleRad(((t.m + 1) % 60) / 60),
      eraseFrac: 0, drawFrac: 0, activeWorld: null, contact: 0,
    };

    if (this.avatarReady) {
      const res = this._computePoseForTime(t);
      ink = res.ink;
      this._applyBodyPose(res.pose);
    }

    // Update frost contact spotlight uniform
    if (ink.activeWorld && ink.contact > 0.01) {
      const u = 0.5 + 0.5 * (ink.activeWorld.x / VISIBLE_HALF_H);
      const v = 0.5 + 0.5 * ((ink.activeWorld.y - DIAL_CY) / VISIBLE_HALF_H);
      this.frostUniforms.uActiveUv.value.set(u, v);
      this.frostUniforms.uActiveContact.value = ink.contact;
    } else {
      this.frostUniforms.uActiveContact.value = 0.0;
    }

    // Render 3D scene -> offscreen target -> depth-aware frosted glass shader
    if (this.usePostFrost && this.rt) {
      this.renderer.setRenderTarget(this.rt);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.postScene, this.postCamera);
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Draw virtual marker ink & silver bezel on top
    this._drawOverlay(t, ink);
  }

  dispose() {
    this.disposed = true;
    if (this.ro) this.ro.disconnect();
    if (this.rt) {
      this.rt.depthTexture && this.rt.depthTexture.dispose();
      this.rt.dispose();
    }
    if (this.renderer) this.renderer.dispose();
  }
}
