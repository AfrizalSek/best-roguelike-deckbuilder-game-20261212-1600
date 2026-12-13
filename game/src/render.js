// Canvas renderer for JURU POS — 3D presentation layer: perspective postal
// road to a vanishing point, volumetric figures with rim light and breathing,
// fanned tilting cards that fly to their target, beveled panels, a glowing
// stamp orb for energy, 3D intent bubbles and a receding gate map.
// Draws whatever state combat.js holds; logic modules are untouched.

import { CARD_KINDS, cardView } from './cards.js';
import { intentText, intentColor } from './enemies.js';
import { ACTS, NODE_INFO, reachableNodes, nodeAt } from './runmap.js';
import { RELIC_BY_ID } from './relics.js';
import { comboThreshold } from './combat.js';

export const INK = '#2b1d12';
export const PAPER = '#f3e5c3';
export const RED = '#b3372a';

let NOW = 0; // view.t mirrored for figure/card animation; fixed in staged shots

export function makeView(canvas) {
  const ctx = canvas.getContext('2d');
  const view = {
    canvas, ctx, W: 1280, H: 480, hits: [], t: 0, staged: false,
    px: -999, py: -999, flight: null, shake: 0, shakeAt: -9,
    lungeAt: -9, hitAt: new Map(), floaterSeen: new WeakMap(),
    cardRects: [], enemyRects: [], courierRect: null, hoverDraft: -1,
  };
  view.resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    view.W = window.innerWidth; view.H = window.innerHeight;
    canvas.width = view.W * dpr; canvas.height = view.H * dpr;
    canvas.style.width = view.W + 'px'; canvas.style.height = view.H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  view.portrait = () => view.H > view.W;
  view.hit = (x, y, w, h, action, data) => view.hits.push({ x, y, w, h, action, data });
  return view;
}

// ---------- small helpers ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, s, x, y, size, color = INK, bold = false, align = 'left') {
  ctx.fillStyle = color;
  ctx.font = `${bold ? '700 ' : ''}${size}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}

function textOut(ctx, s, x, y, size, fill, align = 'center', lw = 4) {
  ctx.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(43,29,18,0.9)'; ctx.lineWidth = lw; ctx.lineJoin = 'round';
  ctx.strokeText(s, x, y);
  ctx.fillStyle = fill; ctx.fillText(s, x, y);
}

function text3d(ctx, s, x, y, size, top, bottom, depth = 4) {
  ctx.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = depth; i >= 1; i--) { ctx.fillStyle = 'rgba(43,29,18,0.55)'; ctx.fillText(s, x, y + i); }
  const g = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
  g.addColorStop(0, top); g.addColorStop(1, bottom);
  ctx.fillStyle = g; ctx.fillText(s, x, y);
}

function wrap(ctx, s, x, y, maxW, size, color = INK, lh = null) {
  ctx.font = `${size}px Georgia, serif`;
  const words = s.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => text(ctx, l, x, y + i * (lh || size * 1.25), size, color));
  return lines.length;
}

// Beveled panel: gradient face, light top-left edge, dark bottom-right edge.
function panel3d(ctx, x, y, w, h, r, cTop, cBot, edge = INK) {
  ctx.save();
  ctx.shadowColor = 'rgba(43,29,18,0.4)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, cTop); g.addColorStop(1, cBot);
  ctx.fillStyle = g; rr(ctx, x, y, w, h, r); ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,248,230,0.75)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + r, y + 1.5); ctx.lineTo(x + w - r, y + 1.5);
  ctx.moveTo(x + 1.5, y + r); ctx.lineTo(x + 1.5, y + h - r); ctx.stroke();
  ctx.strokeStyle = 'rgba(43,29,18,0.35)';
  ctx.beginPath(); ctx.moveTo(x + r, y + h - 1.5); ctx.lineTo(x + w - r, y + h - 1.5);
  ctx.moveTo(x + w - 1.5, y + r); ctx.lineTo(x + w - 1.5, y + h - r); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = edge; ctx.lineWidth = 2; rr(ctx, x, y, w, h, r); ctx.stroke();
}

function button3d(ctx, x, y, w, h, cTop, cBot, r = 10) {
  panel3d(ctx, x, y, w, h, r, cTop, cBot);
  ctx.save();
  rr(ctx, x + 3, y + 3, w - 6, h * 0.42, r - 2); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.20)'; ctx.fillRect(x, y, w, h * 0.45);
  ctx.restore();
}

// ---------- scenery: layered dusk postal road ----------
// Deep dusk sky, volcano silhouette, tree-lined ridges, a lantern-lit guard
// post near the vanishing point, textured road with grass tufts and stones.
// Everything is hash-seeded so staged shots stay byte-stable.
function drawScene(view, horizonFrac) {
  const { ctx, W, H } = view;
  const horizon = H * horizonFrac;
  const vx = W * 0.56; // vanishing point x
  // dusk sky: indigo top melting into ember orange at the horizon
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#3d2c5e'); sky.addColorStop(0.38, '#8a4460');
  sky.addColorStop(0.68, '#d9704a'); sky.addColorStop(1, '#f2a65a');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, horizon + 2);
  // early stars in the upper sky
  for (let i = 0; i < 26; i++) {
    const sx = hash(i * 17 + 3) * W, sy = horizon * hash(i * 23 + 5) * 0.34;
    ctx.fillStyle = `rgba(255,246,220,${0.35 + hash(i * 7) * 0.5})`;
    ctx.beginPath(); ctx.arc(sx, sy, 0.8 + hash(i * 11) * 1.1, 0, 7); ctx.fill();
  }
  // low sun with layered glow and horizontal rays
  const sunX = W * 0.80, sunY = horizon * 0.62, sunR = Math.min(46, H * 0.085);
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, H * 0.42);
  glow.addColorStop(0, 'rgba(255,240,190,0.95)'); glow.addColorStop(0.22, 'rgba(255,196,110,0.5)'); glow.addColorStop(1, 'rgba(255,196,110,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, horizon + 2);
  ctx.fillStyle = 'rgba(255,220,150,0.35)';
  ctx.fillRect(sunX - sunR * 3.4, sunY - 1.5, sunR * 6.8, 3);
  ctx.fillRect(sunX - sunR * 2.2, sunY + sunR * 0.55, sunR * 4.4, 2);
  const sunG = ctx.createRadialGradient(sunX - sunR * 0.3, sunY - sunR * 0.3, 2, sunX, sunY, sunR);
  sunG.addColorStop(0, '#fff8dc'); sunG.addColorStop(0.7, '#ffd98a'); sunG.addColorStop(1, '#f7a94e');
  ctx.fillStyle = sunG; ctx.beginPath(); ctx.arc(sunX, sunY, sunR, 0, 7); ctx.fill();
  // dusk clouds: dark violet bellies, ember-lit tops
  for (let i = 0; i < 6; i++) {
    const cx = (hash(i * 3 + 1) * 1.15 - 0.07) * W, cy = horizon * (0.10 + hash(i * 7) * 0.34), cw = 70 + hash(i * 5) * 130;
    ctx.fillStyle = 'rgba(61,44,94,0.55)';
    ctx.beginPath(); ctx.ellipse(cx, cy + 3, cw, cw * 0.15, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,130,0.5)';
    ctx.beginPath(); ctx.ellipse(cx, cy, cw * 0.92, cw * 0.13, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,220,170,0.55)';
    ctx.beginPath(); ctx.ellipse(cx + cw * 0.25, cy - cw * 0.05, cw * 0.5, cw * 0.09, 0, 0, 7); ctx.fill();
  }
  // birds heading home
  ctx.strokeStyle = 'rgba(43,29,18,0.75)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const bx = W * (0.14 + i * 0.055) + hash(i * 31) * 18, by = horizon * (0.22 + hash(i * 13) * 0.14), bs = 4 + hash(i * 7) * 3;
    ctx.beginPath();
    ctx.moveTo(bx - bs, by); ctx.quadraticCurveTo(bx - bs * 0.4, by - bs * 0.55, bx, by);
    ctx.quadraticCurveTo(bx + bs * 0.4, by - bs * 0.55, bx + bs, by); ctx.stroke();
  }
  // far volcano with a smoke plume (the road crosses volcanic Java)
  const volX = W * 0.24, volW = W * 0.30, volH = horizon * 0.52;
  ctx.fillStyle = 'rgba(122,74,96,0.75)';
  ctx.beginPath();
  ctx.moveTo(volX - volW / 2, horizon + 2);
  ctx.quadraticCurveTo(volX - volW * 0.16, horizon - volH * 0.72, volX - volW * 0.045, horizon - volH);
  ctx.lineTo(volX + volW * 0.045, horizon - volH);
  ctx.quadraticCurveTo(volX + volW * 0.16, horizon - volH * 0.72, volX + volW / 2, horizon + 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,214,170,0.5)'; // sunlit eastern flank
  ctx.beginPath();
  ctx.moveTo(volX, horizon - volH); ctx.lineTo(volX + volW * 0.045, horizon - volH);
  ctx.quadraticCurveTo(volX + volW * 0.16, horizon - volH * 0.72, volX + volW / 2, horizon + 2);
  ctx.lineTo(volX + volW * 0.1, horizon + 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(240,230,225,0.55)';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(volX + 6 + i * 9, horizon - volH - 5 - i * 6, 7 + i * 4, 3.4 + i * 1.4, 0, 0, 7); ctx.fill();
  }
  // mountain ridge layers with tree-line texture (far pale, near deep)
  const ridge = (base, amp, color, seed, trees) => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, horizon + 2);
    const pts = [];
    for (let x = 0; x <= W; x += 22) {
      const y = base - amp * (0.35 + 0.65 * Math.abs(Math.sin(x * 0.008 + seed) * Math.sin(x * 0.0021 + seed * 2)));
      pts.push([x, y]); ctx.lineTo(x, y);
    }
    ctx.lineTo(W, horizon + 2); ctx.closePath(); ctx.fill();
    if (trees) {
      ctx.fillStyle = color;
      for (const [x, y] of pts) {
        if (hash(x * 0.37 + seed) < 0.45) continue;
        const th = 5 + hash(x * 1.7 + seed) * 8;
        ctx.beginPath(); ctx.moveTo(x - 3, y + 1); ctx.lineTo(x, y - th); ctx.lineTo(x + 3, y + 1); ctx.closePath(); ctx.fill();
      }
    }
  };
  ridge(horizon - 4, H * 0.15, 'rgba(160,96,96,0.6)', 1.7, false);
  ridge(horizon - 2, H * 0.105, 'rgba(128,74,58,0.85)', 4.2, true);
  ridge(horizon, H * 0.062, '#6e4526', 8.9, true);
  // ground plane: warm earth darkening toward the viewer
  const gnd = ctx.createLinearGradient(0, horizon, 0, H);
  gnd.addColorStop(0, '#b97f3e'); gnd.addColorStop(0.45, '#c98d4e'); gnd.addColorStop(1, '#8a5a2e');
  ctx.fillStyle = gnd; ctx.fillRect(0, horizon, W, H - horizon);
  const projY = (d) => horizon + (H - horizon) * Math.pow(d, 1.7);
  // ploughed field bands on both verges
  ctx.strokeStyle = 'rgba(90,54,26,0.35)'; ctx.lineWidth = 2;
  for (let i = 1; i <= 6; i++) {
    const y = projY(i / 6.5);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W * 0.30, y - 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W * 0.72, y - 2); ctx.lineTo(W, y); ctx.stroke();
  }
  // the road: trapezoid to the vanishing point, stone-textured
  const nearHW = W * 0.40, farHW = 9;
  const roadGrad = ctx.createLinearGradient(0, horizon, 0, H);
  roadGrad.addColorStop(0, '#e8b06a'); roadGrad.addColorStop(0.6, '#d9a05b'); roadGrad.addColorStop(1, '#b97f3e');
  ctx.fillStyle = roadGrad;
  ctx.beginPath();
  ctx.moveTo(vx - farHW, horizon); ctx.lineTo(vx + farHW, horizon);
  ctx.lineTo(vx + nearHW, H); ctx.lineTo(vx - nearHW, H);
  ctx.closePath(); ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(vx - farHW, horizon); ctx.lineTo(vx + farHW, horizon);
  ctx.lineTo(vx + nearHW, H); ctx.lineTo(vx - nearHW, H);
  ctx.closePath(); ctx.clip();
  for (let i = 0; i < 90; i++) { // cobble texture, denser near the viewer
    const d = 0.06 + hash(i * 11 + 4) * 0.92, y = projY(d);
    const hw = lerp(farHW, nearHW, Math.pow(d, 1.4));
    const x = vx + (hash(i * 13 + 2) * 2 - 1) * hw * 0.94;
    const s = 1.6 + d * 6.5;
    ctx.fillStyle = hash(i * 3) < 0.5 ? 'rgba(122,74,38,0.30)' : 'rgba(255,236,190,0.28)';
    ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.42, 0, 0, 7); ctx.fill();
  }
  for (let i = 0; i < 7; i++) { // puddle glints catching the sun
    const d = 0.2 + hash(i * 19 + 1) * 0.7, y = projY(d);
    const hw = lerp(farHW, nearHW, Math.pow(d, 1.4));
    const x = vx + (hash(i * 23) * 2 - 1) * hw * 0.6;
    ctx.fillStyle = 'rgba(255,220,160,0.5)';
    ctx.beginPath(); ctx.ellipse(x, y, 3 + d * 12, 1.4 + d * 3, 0, 0, 7); ctx.fill();
  }
  ctx.restore();
  const edgeLine = (off, color, wdt) => {
    ctx.strokeStyle = color; ctx.lineWidth = wdt;
    ctx.beginPath();
    ctx.moveTo(vx + off * farHW, horizon); ctx.lineTo(vx + off * nearHW, H); ctx.stroke();
  };
  edgeLine(-1, 'rgba(90,54,26,0.9)', 3.4); edgeLine(1, 'rgba(90,54,26,0.9)', 3.4);
  edgeLine(-0.38, 'rgba(107,68,35,0.45)', 5); edgeLine(0.38, 'rgba(107,68,35,0.45)', 5);
  // center dashes shrinking with depth
  for (let i = 0; i < 6; i++) {
    const d0 = 0.08 + i * 0.16, d1 = d0 + 0.07;
    const y0 = projY(d0), y1 = projY(d1);
    const w0 = lerp(2, W * 0.016, d0), w1 = lerp(2, W * 0.016, d1);
    ctx.fillStyle = 'rgba(243,229,195,0.8)';
    ctx.beginPath();
    ctx.moveTo(vx - w0, y0); ctx.lineTo(vx + w0, y0); ctx.lineTo(vx + w1, y1); ctx.lineTo(vx - w1, y1);
    ctx.closePath(); ctx.fill();
  }
  // grass tufts along both verges
  ctx.strokeStyle = 'rgba(74,92,38,0.8)'; ctx.lineCap = 'round';
  for (let i = 0; i < 34; i++) {
    const d = 0.1 + hash(i * 29 + 6) * 0.88, y = projY(d);
    const hw = lerp(farHW + 10, nearHW + 30, Math.pow(d, 1.4));
    const side = i % 2 === 0 ? -1 : 1;
    const x = vx + side * hw * (0.9 + hash(i * 7) * 0.5);
    const s = 2 + d * 8;
    ctx.lineWidth = 1 + d * 1.6;
    for (let b = -1; b <= 1; b++) {
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + b * s * 0.5, y - s * 0.7, x + b * s * 0.9, y - s); ctx.stroke();
    }
  }
  // guard post (pos jaga) left of the vanishing point: hut, roof, flag, lantern
  {
    const d = 0.40, gy = projY(d);
    const gx = vx - lerp(farHW + 30, nearHW * 0.80, Math.pow(d, 1.4));
    const s = lerp(0.35, 1.05, Math.pow(d, 1.3)) * clamp(H / 460, 0.8, 1.2);
    ctx.fillStyle = 'rgba(43,29,18,0.3)';
    ctx.beginPath(); ctx.ellipse(gx, gy + 2 * s, 34 * s, 6 * s, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#7a5a36'; ctx.fillRect(gx - 20 * s, gy - 34 * s, 40 * s, 34 * s); // hut walls
    ctx.fillStyle = 'rgba(43,29,18,0.25)'; ctx.fillRect(gx - 20 * s, gy - 34 * s, 9 * s, 34 * s);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(gx - 20 * s, gy - 34 * s, 40 * s, 34 * s);
    ctx.fillStyle = '#4a3421'; ctx.fillRect(gx - 6 * s, gy - 22 * s, 12 * s, 22 * s); // door
    const lamp = ctx.createRadialGradient(gx + 13 * s, gy - 26 * s, 1, gx + 13 * s, gy - 26 * s, 16 * s);
    lamp.addColorStop(0, 'rgba(255,230,160,0.95)'); lamp.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = lamp; ctx.fillRect(gx - 4 * s, gy - 44 * s, 34 * s, 34 * s);
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(gx + 13 * s, gy - 26 * s, 3 * s, 0, 7); ctx.fill();
    ctx.fillStyle = '#8a3b2a'; // tiled roof
    ctx.beginPath(); ctx.moveTo(gx - 27 * s, gy - 34 * s); ctx.lineTo(gx, gy - 50 * s); ctx.lineTo(gx + 27 * s, gy - 34 * s); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(43,29,18,0.5)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(gx - 18 * s, gy - 40 * s); ctx.lineTo(gx + 18 * s, gy - 40 * s); ctx.stroke();
    ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 2 * s; // flag pole + pennant
    ctx.beginPath(); ctx.moveTo(gx, gy - 50 * s); ctx.lineTo(gx, gy - 66 * s); ctx.stroke();
    ctx.fillStyle = RED;
    ctx.beginPath(); ctx.moveTo(gx, gy - 66 * s); ctx.lineTo(gx + 13 * s, gy - 62 * s); ctx.lineTo(gx, gy - 58 * s); ctx.closePath(); ctx.fill();
    text(ctx, 'POS', gx, gy - 30 * s, Math.max(6, 8 * s), '#fff3c4', true, 'center');
  }
  // telegraph poles receding on the right, wires to the vanishing point
  const poleTops = [];
  for (let i = 0; i < 5; i++) {
    const d = 0.16 + i * 0.21;
    const y = projY(d);
    const x = vx + lerp(farHW + 14, nearHW + W * 0.05, Math.pow(d, 1.4));
    const ph = lerp(16, H * 0.30, Math.pow(d, 1.3));
    const pw = lerp(2, 7, d);
    ctx.fillStyle = '#4a3421'; ctx.fillRect(x - pw / 2, y - ph, pw, ph);
    ctx.fillStyle = '#7a5a36'; ctx.fillRect(x - pw / 2, y - ph, pw * 0.4, ph);
    ctx.fillStyle = '#4a3421'; ctx.fillRect(x - ph * 0.22, y - ph, ph * 0.44, pw * 0.8);
    poleTops.push([x - ph * 0.2, y - ph + 2], [x + ph * 0.2, y - ph + 2]);
  }
  ctx.strokeStyle = 'rgba(43,29,18,0.55)'; ctx.lineWidth = 1.2;
  for (const side of [0, 1]) {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const [x, y] = poleTops[i * 2 + side];
      if (i === 0) ctx.moveTo(vx + (side ? 4 : -4), horizon - 6);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // mileposts as little 3D boxes alternating sides
  [0.22, 0.42, 0.62, 0.84].forEach((d, i) => {
    const y = projY(d);
    const side = i % 2 === 0 ? -1 : 1;
    const x = vx + side * lerp(farHW + 16, nearHW + 26, Math.pow(d, 1.4));
    const w = lerp(7, 26, d), h = lerp(12, 44, d), dep = w * 0.4;
    ctx.fillStyle = 'rgba(43,29,18,0.28)';
    ctx.beginPath(); ctx.ellipse(x, y + 2, w * 0.8, w * 0.22, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#b8a888';
    ctx.beginPath(); ctx.moveTo(x + w / 2, y - h); ctx.lineTo(x + w / 2 + dep, y - h + dep * 0.5);
    ctx.lineTo(x + w / 2 + dep, y + dep * 0.5); ctx.lineTo(x + w / 2, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f3e5c3'; ctx.fillRect(x - w / 2, y - h, w, h);
    ctx.fillStyle = '#fff8e6';
    ctx.beginPath(); ctx.moveTo(x - w / 2, y - h); ctx.lineTo(x - w / 2 + dep, y - h + dep * 0.5);
    ctx.lineTo(x + w / 2 + dep, y - h + dep * 0.5); ctx.lineTo(x + w / 2, y - h); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.strokeRect(x - w / 2, y - h, w, h);
    if (d > 0.35) text(ctx, `${i * 25}`, x, y - h / 2, Math.max(8, w * 0.5), INK, true, 'center');
  });
  // layered tree silhouettes: far row pale, near trees with canopies + rim light
  const treeRow = (dBase, count, color, seed) => {
    for (let i = 0; i < count; i++) {
      const d = dBase + hash(i * 41 + seed) * 0.08;
      const y = projY(d);
      const side = i % 2 === 0 ? -1 : 1;
      const x = vx + side * lerp(farHW + 40, nearHW + W * 0.16, Math.pow(d, 1.4)) * (0.75 + hash(i * 7 + seed) * 0.5);
      const s = lerp(0.3, 1.35, Math.pow(d, 1.3));
      ctx.fillStyle = color;
      ctx.fillRect(x - 2.2 * s, y - 26 * s, 4.4 * s, 26 * s);
      ctx.beginPath(); ctx.arc(x, y - 34 * s, 17 * s, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(x - 12 * s, y - 26 * s, 11 * s, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 12 * s, y - 27 * s, 12 * s, 0, 7); ctx.fill();
    }
  };
  treeRow(0.14, 7, 'rgba(94,58,40,0.75)', 3);
  treeRow(0.34, 5, 'rgba(74,52,33,0.9)', 9);
  for (let i = 0; i < 3; i++) { // near hero trees, sunlit canopies
    const d = 0.62 + i * 0.16;
    const y = projY(d);
    const x = vx - lerp(farHW + 60, nearHW + W * 0.10, Math.pow(d, 1.4)) - hash(i * 3) * 24;
    const s = lerp(0.8, 1.7, Math.pow(d, 1.3));
    ctx.fillStyle = 'rgba(43,29,18,0.3)';
    ctx.beginPath(); ctx.ellipse(x + 8 * s, y + 2, 26 * s, 6 * s, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#4a3421'; ctx.fillRect(x - 3.4 * s, y - 36 * s, 6.8 * s, 36 * s);
    ctx.fillStyle = '#6b4423'; ctx.fillRect(x - 3.4 * s, y - 36 * s, 2.4 * s, 36 * s);
    const cg = ctx.createRadialGradient(x + 10 * s, y - 54 * s, 4, x, y - 46 * s, 30 * s);
    cg.addColorStop(0, '#a8763e'); cg.addColorStop(0.55, '#6e4f28'); cg.addColorStop(1, '#3f2c16');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(x, y - 46 * s, 25 * s, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(x - 17 * s, y - 36 * s, 15 * s, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 16 * s, y - 38 * s, 16 * s, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,210,140,0.75)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y - 46 * s, 24 * s, -0.7, 0.5); ctx.stroke();
  }
  // warm vignette to seat the scene
  const vg = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.3, W / 2, H * 0.5, W * 0.72);
  vg.addColorStop(0, 'rgba(43,29,18,0)'); vg.addColorStop(1, 'rgba(43,29,18,0.20)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  return { horizon, vx };
}

// ---------- volumetric figures ----------
function figure(ctx, x, y, s, phase, draw) {
  const breathe = 1 + 0.018 * Math.sin(NOW * 2.2 + phase);
  const bob = 1.4 * Math.sin(NOW * 2.2 + phase);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  // layered soft shadow
  for (const [w, a] of [[40, 0.10], [32, 0.16], [24, 0.22]]) {
    ctx.fillStyle = `rgba(43,29,18,${a})`;
    ctx.beginPath(); ctx.ellipse(3, 2, w, w * 0.2, 0, 0, 7); ctx.fill();
  }
  ctx.translate(0, bob); ctx.scale(1, breathe);
  draw(ctx);
  ctx.restore();
}

// A readable face at figure scale: eyes, brows, nose, mouth.
// mood: 'hero' (determined smile), 'angry' (enemy scowl), 'sly' (side grin).
function face(ctx, mood, skin = '#c98a5a') {
  ctx.fillStyle = '#2b1d12';
  // eyes with white glint
  for (const sgn of [-1, 1]) {
    ctx.beginPath(); ctx.arc(sgn * 4.6, -78, 1.9, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(sgn * 4.6 + 0.7, -78.7, 0.65, 0, 7); ctx.fill();
    ctx.fillStyle = '#2b1d12';
  }
  ctx.strokeStyle = '#2b1d12'; ctx.lineWidth = 1.7; ctx.lineCap = 'round';
  if (mood === 'angry') { // brows slant down toward the nose
    ctx.beginPath(); ctx.moveTo(-8, -84.5); ctx.lineTo(-2, -82); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, -84.5); ctx.lineTo(2, -82); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-3.4, -69.5); ctx.lineTo(3.4, -69.5); ctx.stroke(); // grim line
    ctx.beginPath(); ctx.moveTo(-3.4, -69.5); ctx.lineTo(-3.4, -67.8); ctx.moveTo(3.4, -69.5); ctx.lineTo(3.4, -67.8); ctx.stroke();
  } else if (mood === 'sly') {
    ctx.beginPath(); ctx.moveTo(-8, -83); ctx.quadraticCurveTo(-4.5, -85, -1.5, -83.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1.5, -83.4); ctx.quadraticCurveTo(4.5, -85.6, 8, -83.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-3, -70); ctx.quadraticCurveTo(1, -67.6, 4.6, -70.6); ctx.stroke(); // smirk
  } else { // hero
    ctx.beginPath(); ctx.moveTo(-8, -83.4); ctx.quadraticCurveTo(-4.5, -85, -1.5, -83.8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1.5, -83.8); ctx.quadraticCurveTo(4.5, -85, 8, -83.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-3.2, -70.4); ctx.quadraticCurveTo(0, -67.8, 3.2, -70.4); ctx.stroke(); // smile
  }
  ctx.strokeStyle = shade(skin, 0.62); ctx.lineWidth = 1.3; // nose
  ctx.beginPath(); ctx.moveTo(0.6, -76); ctx.lineTo(-0.6, -72.6); ctx.stroke();
  ctx.fillStyle = 'rgba(200,110,80,0.35)'; // cheeks
  ctx.beginPath(); ctx.ellipse(-7.6, -72, 2.4, 1.5, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(7.6, -72, 2.4, 1.5, 0, 0, 7); ctx.fill();
}

function body(ctx, coat, skin = '#c98a5a', mood = 'angry') {
  // boots + legs with shading
  ctx.fillStyle = '#2b1d12'; ctx.fillRect(-14, -3, 12, 4); ctx.fillRect(2, -3, 12, 4);
  ctx.fillStyle = shade('#4a3421', 1.15); ctx.fillRect(-13, -20, 10, 18);
  ctx.fillStyle = shade('#4a3421', 0.8); ctx.fillRect(3, -20, 10, 18);
  // arms: shaded sleeves ending in hands (drawn under the coat edge)
  ctx.lineCap = 'round';
  ctx.strokeStyle = shade(coat, 0.8); ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(-14, -58); ctx.quadraticCurveTo(-22, -44, -20, -30); ctx.stroke();
  ctx.strokeStyle = shade(coat, 1.05);
  ctx.beginPath(); ctx.moveTo(14, -58); ctx.quadraticCurveTo(22, -44, 20, -30); ctx.stroke();
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(-20, -28, 4, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(20, -28, 4, 0, 7); ctx.fill();
  // coat: vertical gradient + shaded left side + warm rim on the sun side
  const g = ctx.createLinearGradient(-16, -64, 16, -18);
  g.addColorStop(0, shade(coat, 1.3)); g.addColorStop(0.55, coat); g.addColorStop(1, shade(coat, 0.68));
  ctx.fillStyle = g; rr(ctx, -16, -64, 32, 46, 8); ctx.fill();
  ctx.save(); rr(ctx, -16, -64, 32, 46, 8); ctx.clip();
  ctx.fillStyle = 'rgba(43,29,18,0.22)'; ctx.fillRect(-16, -64, 11, 46);
  ctx.fillStyle = 'rgba(255,230,180,0.20)'; ctx.fillRect(9, -64, 7, 46);
  ctx.fillStyle = 'rgba(43,29,18,0.35)'; ctx.fillRect(-16, -34, 32, 4); // belt
  ctx.fillStyle = '#e0a83a'; ctx.fillRect(-3, -34, 6, 4); // buckle
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(ctx, -16, -64, 32, 46, 8); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,217,160,0.9)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(15.5, -58); ctx.quadraticCurveTo(17, -40, 15.5, -24); ctx.stroke();
  // buttons
  ctx.fillStyle = '#f3e5c3';
  ctx.beginPath(); ctx.arc(0, -56, 1.7, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -47, 1.7, 0, 7); ctx.fill();
  // head: radial skin gradient with highlight, ears, then the face
  ctx.fillStyle = shade(skin, 0.85);
  ctx.beginPath(); ctx.arc(-12, -75, 3, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(12, -75, 3, 0, 7); ctx.fill();
  const hg = ctx.createRadialGradient(4, -80, 2, 0, -76, 14);
  hg.addColorStop(0, shade(skin, 1.25)); hg.addColorStop(0.6, skin); hg.addColorStop(1, shade(skin, 0.72));
  ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0, -76, 12, 0, 7); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,230,190,0.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, -76, 11, -0.9, 0.5); ctx.stroke();
  face(ctx, mood, skin);
}

export function drawCourier(ctx, x, y, s) {
  figure(ctx, x, y, s, 0.7, () => {
    body(ctx, '#2e5f8a', '#c98a5a', 'hero');
    // postal cap: red crown, cream brim, gold badge
    ctx.fillStyle = '#f3e5c3'; ctx.fillRect(-17, -93, 34, 7);
    ctx.fillStyle = 'rgba(43,29,18,0.18)'; ctx.fillRect(-17, -88, 34, 2);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.strokeRect(-17, -93, 34, 7);
    const cg = ctx.createLinearGradient(0, -102, 0, -91);
    cg.addColorStop(0, shade(RED, 1.35)); cg.addColorStop(1, shade(RED, 0.7));
    ctx.fillStyle = cg; rr(ctx, -13, -102, 26, 11, 4); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.4; rr(ctx, -13, -102, 26, 11, 4); ctx.stroke();
    ctx.fillStyle = '#f7d774'; ctx.beginPath(); ctx.arc(0, -96.5, 3, 0, 7); ctx.fill();
    text(ctx, '✉', 0, -96, 5.5, INK, true, 'center');
    // mail bag slung on the shoulder: big, with letters poking out
    ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-10, -62); ctx.lineTo(20, -44); ctx.stroke(); // strap
    const bg = ctx.createLinearGradient(10, -60, 36, -30);
    bg.addColorStop(0, '#b8894f'); bg.addColorStop(1, '#6b4423');
    ctx.fillStyle = bg; rr(ctx, 10, -58, 26, 28, 5); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.8; rr(ctx, 10, -58, 26, 28, 5); ctx.stroke();
    ctx.fillStyle = 'rgba(43,29,18,0.28)'; ctx.fillRect(10, -44, 26, 3.4); // flap line
    ctx.fillStyle = '#f7d774'; ctx.beginPath(); ctx.arc(23, -42.5, 2.2, 0, 7); ctx.fill(); // clasp
    ctx.save(); ctx.translate(17, -58); ctx.rotate(-0.16); // letter 1
    ctx.fillStyle = '#fff8e6'; ctx.fillRect(-6, -9, 12, 9);
    ctx.strokeStyle = 'rgba(179,55,42,0.8)'; ctx.lineWidth = 1; ctx.strokeRect(-6, -9, 12, 9);
    ctx.beginPath(); ctx.moveTo(-6, -9); ctx.lineTo(0, -4); ctx.lineTo(6, -9); ctx.stroke();
    ctx.restore();
    ctx.save(); ctx.translate(27, -58); ctx.rotate(0.2); // letter 2
    ctx.fillStyle = '#f3e5c3'; ctx.fillRect(-5, -7, 10, 7);
    ctx.strokeStyle = 'rgba(43,29,18,0.5)'; ctx.strokeRect(-5, -7, 10, 7);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,217,160,0.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(35, -54); ctx.lineTo(35, -36); ctx.stroke();
    // walking staff with a red tassel
    ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-21, -2); ctx.lineTo(-28, -74); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,230,180,0.7)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-20, -4); ctx.lineTo(-27, -72); ctx.stroke();
    ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(-28, -76, 3.4, 0, 7); ctx.fill();
    ctx.strokeStyle = RED; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-28, -73); ctx.lineTo(-30, -66); ctx.moveTo(-28, -73); ctx.lineTo(-26, -66); ctx.stroke();
  });
}

export function drawEnemyArt(ctx, art, x, y, s, opts = {}) {
  const phase = (x * 0.37) % 6.28;
  const jx = opts.shake ? Math.sin(NOW * 90) * 3 * opts.shake : 0;
  figure(ctx, x + jx, y, s, phase, () => {
    switch (art) {
      case 'mandor': case 'boss-mandor': {
        body(ctx, '#7e2318', '#b57a4a', 'angry');
        // wide foreman hat with gold band
        ctx.fillStyle = '#2b1d12'; ctx.beginPath(); ctx.ellipse(0, -90, 21, 4.6, 0, 0, 7); ctx.fill();
        const hg4 = ctx.createLinearGradient(0, -104, 0, -90);
        hg4.addColorStop(0, '#4a3421'); hg4.addColorStop(1, '#241708');
        ctx.fillStyle = hg4; rr(ctx, -11, -104, 22, 14, 4); ctx.fill();
        ctx.fillStyle = '#e0a83a'; ctx.fillRect(-11, -93, 22, 3.4);
        ctx.strokeStyle = INK; ctx.lineWidth = 1.4; rr(ctx, -11, -104, 22, 14, 4); ctx.stroke();
        // raised rattan whip with motion arcs
        ctx.strokeStyle = '#3a2410'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(19, -34); ctx.quadraticCurveTo(34, -52, 30, -78); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(30, -78); ctx.quadraticCurveTo(38, -88, 46, -84); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,217,160,0.85)'; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(20, -35); ctx.quadraticCurveTo(34, -52, 31, -77); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,180,120,0.55)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(26, -64, 17, -1.9, -0.7); ctx.stroke();
        ctx.beginPath(); ctx.arc(26, -64, 24, -1.8, -0.8); ctx.stroke();
        // tally book tucked under the other arm
        ctx.fillStyle = '#f3e5c3'; rr(ctx, -30, -50, 13, 17, 2); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.3; ctx.strokeRect(-30, -50, 13, 17);
        ctx.strokeStyle = RED; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-27, -44); ctx.lineTo(-20, -44); ctx.moveTo(-27, -40); ctx.lineTo(-20, -40); ctx.stroke();
        if (art === 'boss-mandor') { // gold epaulettes + bigger hat badge
          ctx.fillStyle = '#f7d774';
          ctx.beginPath(); ctx.ellipse(-16, -62, 6, 3.4, 0, 0, 7); ctx.fill();
          ctx.beginPath(); ctx.ellipse(16, -62, 6, 3.4, 0, 0, 7); ctx.fill();
          ctx.beginPath(); ctx.arc(0, -97, 3.4, 0, 7); ctx.fill();
          ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
        }
        break;
      }
      case 'perampok': case 'kepala': {
        body(ctx, '#3a3a44', '#c98a5a', 'sly');
        // bandit mask: covers eyes and nose, knot at the side
        ctx.fillStyle = '#191922'; rr(ctx, -13, -84, 26, 11, 4); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.2; rr(ctx, -13, -84, 26, 11, 4); ctx.stroke();
        ctx.fillStyle = '#f3e5c3';
        ctx.beginPath(); ctx.ellipse(-4.6, -78.6, 2.6, 1.7, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(4.6, -78.6, 2.6, 1.7, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#2b1d12';
        ctx.beginPath(); ctx.arc(-4.6, -78.6, 1.1, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(4.6, -78.6, 1.1, 0, 7); ctx.fill();
        ctx.fillStyle = '#191922'; ctx.beginPath(); ctx.arc(13.5, -80, 2.6, 0, 7); ctx.fill(); // knot
        // stolen mail sack on the back
        const sg2 = ctx.createRadialGradient(-26, -52, 2, -24, -44, 16);
        sg2.addColorStop(0, '#c9a44e'); sg2.addColorStop(1, '#7a5a26');
        ctx.fillStyle = sg2; ctx.beginPath(); ctx.ellipse(-24, -44, 11, 13, 0.3, 0, 7); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.3; ctx.stroke();
        text(ctx, '✉', -24, -44, 9, '#4a3421', true, 'center');
        // big curved blade raised
        ctx.strokeStyle = '#8a94a0'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(19, -32); ctx.quadraticCurveTo(34, -52, 42, -74); ctx.stroke();
        ctx.strokeStyle = '#eef3f8'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(20, -34); ctx.quadraticCurveTo(34, -53, 41, -73); ctx.stroke();
        ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 3.4;
        ctx.beginPath(); ctx.moveTo(16, -28); ctx.lineTo(21, -35); ctx.stroke();
        if (art === 'kepala') { // chief: red headband with tails + gold tooth grin
          ctx.fillStyle = RED; ctx.fillRect(-13, -90, 26, 6);
          ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.strokeRect(-13, -90, 26, 6);
          ctx.fillStyle = RED;
          ctx.beginPath(); ctx.moveTo(13, -88); ctx.lineTo(20, -80); ctx.lineTo(14, -80); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#f7d774'; ctx.fillRect(0.5, -71.5, 2.6, 2.6);
        }
        break;
      }
      case 'banjir': case 'boss-banjir': {
        // towering wave: layered crests, foam, debris, splash droplets
        const wg = ctx.createLinearGradient(0, -118, 0, 0);
        wg.addColorStop(0, '#7fd0f0'); wg.addColorStop(0.45, '#2e8fc4'); wg.addColorStop(1, '#175a80');
        ctx.fillStyle = wg;
        ctx.beginPath(); ctx.moveTo(-52, 0);
        ctx.bezierCurveTo(-50, -64, -26, -44, -16, -82);
        ctx.bezierCurveTo(-8, -114, 14, -106, 24, -78);
        ctx.bezierCurveTo(46, -58, 52, -26, 52, 0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.stroke();
        const wg2 = ctx.createLinearGradient(0, -90, 0, 0);
        wg2.addColorStop(0, 'rgba(160,225,250,0.85)'); wg2.addColorStop(1, 'rgba(46,127,168,0.35)');
        ctx.fillStyle = wg2;
        ctx.beginPath(); ctx.moveTo(-40, 0);
        ctx.bezierCurveTo(-38, -48, -18, -34, -10, -62);
        ctx.bezierCurveTo(-2, -84, 16, -76, 22, -54);
        ctx.bezierCurveTo(36, -40, 40, -16, 40, 0); ctx.closePath(); ctx.fill();
        // foam crest curls
        ctx.strokeStyle = 'rgba(240,252,255,0.98)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(-6, -92, 13, 3.2, 6.6); ctx.stroke();
        ctx.beginPath(); ctx.arc(24, -66, 9, 3.2, 6.6); ctx.stroke();
        ctx.beginPath(); ctx.arc(-28, -52, 7, 3.2, 6.6); ctx.stroke();
        ctx.fillStyle = 'rgba(240,252,255,0.9)';
        for (const [dx, dy, dr] of [[-20, -104, 3.4], [6, -112, 2.8], [34, -84, 3], [-38, -66, 2.4], [44, -40, 2.2]]) {
          ctx.beginPath(); ctx.arc(dx, dy, dr, 0, 7); ctx.fill();
        }
        // menacing face in the wave: glowing eyes + open maw
        ctx.fillStyle = '#eaf9ff';
        ctx.beginPath(); ctx.ellipse(-8, -72, 4.4, 3, -0.3, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(12, -70, 4.4, 3, 0.3, 0, 7); ctx.fill();
        ctx.fillStyle = '#0d3a54';
        ctx.beginPath(); ctx.arc(-8, -72, 1.8, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(12, -70, 1.8, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(13,58,84,0.85)';
        ctx.beginPath(); ctx.ellipse(2, -52, 10, 6.4, 0, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(240,252,255,0.95)';
        ctx.beginPath(); ctx.moveTo(-5, -57); ctx.lineTo(-2, -52); ctx.lineTo(1, -57); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(5, -57); ctx.lineTo(8, -52); ctx.lineTo(11, -57); ctx.closePath(); ctx.fill();
        // debris: broken plank + roof tile riding the wave
        ctx.save(); ctx.translate(-30, -30); ctx.rotate(0.5);
        ctx.fillStyle = '#8a5a2e'; ctx.fillRect(-13, -2.4, 26, 4.8);
        ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.strokeRect(-13, -2.4, 26, 4.8);
        ctx.restore();
        ctx.save(); ctx.translate(28, -22); ctx.rotate(-0.35);
        ctx.fillStyle = '#b3543a'; ctx.beginPath(); ctx.arc(0, 0, 7, Math.PI, 0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.stroke();
        ctx.restore();
        // foam at the base
        ctx.fillStyle = 'rgba(240,252,255,0.85)';
        for (const fx of [-40, -18, 4, 26, 44]) { ctx.beginPath(); ctx.ellipse(fx, -2, 9, 3, 0, 0, 7); ctx.fill(); }
        if (art === 'boss-banjir') { // gold crown of driftwood + red gem
          ctx.fillStyle = '#e0a83a';
          ctx.beginPath(); ctx.moveTo(-12, -108); ctx.lineTo(-8, -122); ctx.lineTo(-2, -112); ctx.lineTo(3, -124); ctx.lineTo(8, -112); ctx.lineTo(13, -120); ctx.lineTo(14, -106); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
          ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(2, -111, 2.6, 0, 7); ctx.fill();
        }
        break;
      }
      case 'tikus': {
        // plague rat: big body, bared teeth, sore spots, sickly fog wisps
        ctx.fillStyle = 'rgba(150,180,120,0.35)';
        for (const [fx, fy, fr] of [[-24, -34, 13], [6, -44, 16], [30, -30, 11]]) {
          ctx.beginPath(); ctx.ellipse(fx, fy, fr, fr * 0.42, 0, 0, 7); ctx.fill();
        }
        ctx.strokeStyle = '#c9a0a0'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-30, -14); ctx.quadraticCurveTo(-58, -18, -62, -38); ctx.stroke();
        ctx.strokeStyle = 'rgba(201,160,160,0.6)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(-58, -28); ctx.lineTo(-66, -30); ctx.stroke();
        const tg = ctx.createRadialGradient(10, -30, 3, 0, -18, 40);
        tg.addColorStop(0, '#a89888'); tg.addColorStop(0.6, '#6e5f52'); tg.addColorStop(1, '#453a30');
        ctx.fillStyle = tg;
        ctx.beginPath(); ctx.ellipse(0, -18, 34, 17, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.7; ctx.stroke();
        // haunch + front leg
        ctx.fillStyle = shade('#6e5f52', 0.8);
        ctx.beginPath(); ctx.ellipse(-16, -10, 11, 8, 0, 0, 7); ctx.fill();
        ctx.fillRect(14, -12, 6, 12);
        ctx.fillStyle = '#c9a0a0'; ctx.fillRect(13, -2, 9, 3);
        // head with snout, ear, red eye, teeth
        ctx.fillStyle = tg;
        ctx.beginPath(); ctx.arc(30, -28, 12, 0, 7); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(38, -30); ctx.lineTo(52, -24); ctx.lineTo(38, -20); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#c9a0a0';
        ctx.beginPath(); ctx.arc(24, -39, 6, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e8b8b8'; ctx.beginPath(); ctx.arc(24, -39, 3, 0, 7); ctx.fill();
        ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(34, -30, 2.8, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(35, -31, 0.9, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff8e6';
        ctx.beginPath(); ctx.moveTo(44, -22); ctx.lineTo(46, -17); ctx.lineTo(48, -22); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(48, -22); ctx.lineTo(50, -18); ctx.lineTo(52, -23); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(240,230,220,0.8)'; ctx.lineWidth = 1.1; // whiskers
        ctx.beginPath(); ctx.moveTo(48, -25); ctx.lineTo(60, -28); ctx.moveTo(48, -23); ctx.lineTo(60, -21); ctx.stroke();
        // plague sores
        ctx.fillStyle = 'rgba(150,190,90,0.8)';
        for (const [sx2, sy2] of [[-8, -28], [4, -22], [-20, -20]]) { ctx.beginPath(); ctx.arc(sx2, sy2, 2.6, 0, 7); ctx.fill(); }
        ctx.strokeStyle = 'rgba(255,230,190,0.7)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(0, -18, 33, 16, 0, -1.2, 0.3); ctx.stroke();
        break;
      }
      case 'anjing': {
        // snarling street dog: bared fangs, raised hackles, curled tail
        ctx.strokeStyle = '#6b4f2e'; ctx.lineWidth = 5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-26, -26); ctx.quadraticCurveTo(-42, -34, -40, -46); ctx.stroke();
        const ag = ctx.createRadialGradient(8, -34, 3, 0, -22, 38);
        ag.addColorStop(0, '#c09a68'); ag.addColorStop(0.6, '#8a6a42'); ag.addColorStop(1, '#5d4429');
        ctx.fillStyle = ag;
        ctx.beginPath(); ctx.ellipse(0, -22, 32, 16, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.7; ctx.stroke();
        ctx.fillStyle = shade('#8a6a42', 0.75);
        ctx.fillRect(-20, -12, 7, 12); ctx.fillRect(12, -12, 7, 12);
        ctx.fillStyle = '#3a2c1c'; ctx.fillRect(-21, -2, 9, 3); ctx.fillRect(11, -2, 9, 3);
        // hackles
        ctx.fillStyle = '#5d4429';
        for (let i = 0; i < 5; i++) {
          const hx = -14 + i * 8;
          ctx.beginPath(); ctx.moveTo(hx, -36); ctx.lineTo(hx + 3, -44); ctx.lineTo(hx + 6, -36); ctx.closePath(); ctx.fill();
        }
        // head: ears, snout, fangs, angry eye
        ctx.fillStyle = ag;
        ctx.beginPath(); ctx.arc(28, -36, 12, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillRect(32, -36, 16, 9); ctx.strokeRect(32, -36, 16, 9);
        ctx.fillStyle = '#3a2c1c'; ctx.beginPath(); ctx.arc(47, -33, 3, 0, 7); ctx.fill(); // nose
        ctx.fillStyle = '#5d4429';
        ctx.beginPath(); ctx.moveTo(20, -44); ctx.lineTo(25, -56); ctx.lineTo(31, -45); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#c9a0a0';
        ctx.beginPath(); ctx.moveTo(23, -46); ctx.lineTo(25.5, -52); ctx.lineTo(28, -46); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#2b1d12'; ctx.beginPath(); ctx.arc(30, -39, 2.2, 0, 7); ctx.fill();
        ctx.strokeStyle = '#2b1d12'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(25, -44); ctx.lineTo(34, -42); ctx.stroke();
        ctx.fillStyle = '#fff8e6'; // fangs
        ctx.beginPath(); ctx.moveTo(38, -27); ctx.lineTo(40, -21); ctx.lineTo(42, -27); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(43, -27); ctx.lineTo(44.6, -22); ctx.lineTo(46, -27); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,230,190,0.7)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(0, -22, 31, 15, 0, -1.2, 0.3); ctx.stroke();
        break;
      }
      case 'penjaga': {
        body(ctx, '#285425', '#c98a5a', 'angry');
        // plumed helmet
        ctx.fillStyle = '#8a94a0'; ctx.beginPath(); ctx.arc(0, -84, 13, Math.PI, 0); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.fillStyle = '#cfd4da'; ctx.fillRect(-13, -86, 26, 3);
        ctx.strokeStyle = RED; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(0, -97); ctx.quadraticCurveTo(6, -104, 12, -102); ctx.stroke();
        // big tower shield with postal emblem
        const sg3 = ctx.createLinearGradient(-38, -70, -14, -22);
        sg3.addColorStop(0, '#c9a44e'); sg3.addColorStop(0.5, '#8a6a2e'); sg3.addColorStop(1, '#5d4429');
        ctx.fillStyle = sg3; rr(ctx, -38, -70, 24, 46, 6); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(ctx, -38, -70, 24, 46, 6); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-36, -68, 6, 42);
        ctx.strokeStyle = '#f3e5c3'; ctx.lineWidth = 1.6; rr(ctx, -33, -64, 14, 10, 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-33, -64); ctx.lineTo(-26, -58); ctx.lineTo(-19, -64); ctx.stroke();
        ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(-26, -42, 5, 0, 7); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
        // spear planted upright
        ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 3.6;
        ctx.beginPath(); ctx.moveTo(24, -2); ctx.lineTo(24, -102); ctx.stroke();
        ctx.fillStyle = '#cfd4da';
        ctx.beginPath(); ctx.moveTo(19, -102); ctx.lineTo(29, -102); ctx.lineTo(24, -118); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(24, -116); ctx.lineTo(24, -104); ctx.stroke();
        break;
      }
      case 'pajak': {
        body(ctx, '#5d4a26', '#d9a06a', 'sly');
        // tax officer: spectacles, ledger, coin sack, quill
        ctx.strokeStyle = '#2b1d12'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(-4.6, -78, 3.6, 0, 7); ctx.stroke();
        ctx.beginPath(); ctx.arc(4.6, -78, 3.6, 0, 7); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-1, -78); ctx.lineTo(1, -78); ctx.stroke();
        ctx.fillStyle = '#fff8e6'; rr(ctx, 12, -62, 26, 32, 2); ctx.fill(); // ledger
        ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(12, -62, 26, 32);
        ctx.fillStyle = 'rgba(43,29,18,0.15)'; ctx.fillRect(12, -62, 4, 32);
        ctx.strokeStyle = '#8a7a5a'; ctx.lineWidth = 1.1;
        for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(18, -55 + i * 6); ctx.lineTo(34, -55 + i * 6); ctx.stroke(); }
        ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(30, -36, 3.4, 0, 7); ctx.fill(); // tax stamp
        // coin sack at the belt
        const cg2 = ctx.createRadialGradient(-24, -34, 2, -22, -28, 12);
        cg2.addColorStop(0, '#e8c96a'); cg2.addColorStop(1, '#9a7a26');
        ctx.fillStyle = cg2; ctx.beginPath(); ctx.ellipse(-22, -28, 9, 10, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.3; ctx.stroke();
        text(ctx, 'ƒ', -22, -28, 10, '#4a3421', true, 'center');
        // quill behind the ear
        ctx.strokeStyle = '#f3e5c3'; ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(11, -82); ctx.quadraticCurveTo(18, -92, 24, -94); ctx.stroke();
        break;
      }
      case 'bandit': {
        // full horse at a gallop: chest, raised head, mane, bent legs, tail;
        // masked rider seated high with blade raised
        ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-40, -40); ctx.quadraticCurveTo(-54, -28, -50, -10); ctx.stroke(); // tail
        const hg5 = ctx.createRadialGradient(6, -44, 3, -6, -34, 50);
        hg5.addColorStop(0, '#a87c4f'); hg5.addColorStop(0.6, '#6e4f28'); hg5.addColorStop(1, '#3f2c16');
        // hind legs driving back, front legs tucked forward
        ctx.strokeStyle = shade('#6e4f28', 0.85); ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(-28, -24); ctx.quadraticCurveTo(-40, -12, -38, -1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-18, -22); ctx.quadraticCurveTo(-24, -10, -20, -1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(22, -24); ctx.quadraticCurveTo(34, -16, 40, -6); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(14, -22); ctx.quadraticCurveTo(22, -12, 30, -4); ctx.stroke();
        ctx.fillStyle = '#2b1d12';
        ctx.beginPath(); ctx.arc(-38, -1, 3.4, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(41, -5, 3.4, 0, 7); ctx.fill();
        // barrel body + chest
        ctx.fillStyle = hg5;
        ctx.beginPath(); ctx.ellipse(-4, -36, 38, 18, -0.06, 0, 7); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.stroke();
        ctx.beginPath(); ctx.arc(26, -38, 13, 0, 7); ctx.fill(); ctx.stroke();
        // neck + head held high
        ctx.beginPath(); ctx.moveTo(28, -46); ctx.quadraticCurveTo(38, -66, 50, -68);
        ctx.lineTo(62, -58); ctx.quadraticCurveTo(50, -50, 40, -36); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(48, -68); ctx.lineTo(52, -78); ctx.lineTo(57, -68); ctx.closePath(); ctx.fill(); // ear
        ctx.fillStyle = '#2b1d12'; ctx.beginPath(); ctx.arc(53, -62, 2.2, 0, 7); ctx.fill(); // eye
        ctx.beginPath(); ctx.arc(60, -56, 2, 0, 7); ctx.fill(); // nostril
        ctx.fillStyle = '#2b1d12'; // mane
        ctx.beginPath(); ctx.moveTo(30, -48); ctx.quadraticCurveTo(36, -68, 48, -70);
        ctx.quadraticCurveTo(40, -60, 36, -44); ctx.closePath(); ctx.fill();
        // saddle blanket under the rider
        ctx.fillStyle = RED; rr(ctx, -20, -56, 28, 13, 3); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.3; ctx.strokeRect(-20, -56, 28, 13);
        ctx.fillStyle = '#f7d774'; ctx.fillRect(-20, -45, 28, 2.4);
        // rider seated on the saddle (legs grip the barrel)
        ctx.save(); ctx.translate(-6, -54); ctx.scale(0.9, 0.9);
        body(ctx, '#3a3a44', '#c98a5a', 'sly');
        ctx.fillStyle = '#191922'; rr(ctx, -13, -84, 26, 11, 4); ctx.fill();
        ctx.fillStyle = '#f3e5c3';
        ctx.beginPath(); ctx.ellipse(-4.6, -78.6, 2.6, 1.7, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(4.6, -78.6, 2.6, 1.7, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#2b1d12';
        ctx.beginPath(); ctx.arc(-4.6, -78.6, 1.1, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(4.6, -78.6, 1.1, 0, 7); ctx.fill();
        ctx.strokeStyle = '#8a94a0'; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(19, -32); ctx.quadraticCurveTo(34, -52, 42, -72); ctx.stroke();
        ctx.strokeStyle = '#eef3f8'; ctx.lineWidth = 1.7;
        ctx.beginPath(); ctx.moveTo(20, -34); ctx.quadraticCurveTo(34, -53, 41, -71); ctx.stroke();
        ctx.restore();
        break;
      }
      case 'ular': {
        // coiled sawah snake: layered coils, raised head, forked tongue
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#1e4420'; ctx.lineWidth = 17;
        ctx.beginPath(); ctx.ellipse(0, -8, 34, 10, 0, 0, 7); ctx.stroke();
        ctx.strokeStyle = '#2c5a2a'; ctx.lineWidth = 15;
        ctx.beginPath(); ctx.ellipse(-2, -16, 26, 8, 0, 0, 7); ctx.stroke();
        ctx.strokeStyle = '#4c9a46'; ctx.lineWidth = 11;
        ctx.beginPath(); ctx.ellipse(-2, -18, 26, 8, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
        // scale bands
        ctx.strokeStyle = 'rgba(20,50,20,0.55)'; ctx.lineWidth = 2;
        for (const bx of [-24, -12, 0, 12, 24]) { ctx.beginPath(); ctx.moveTo(bx, -14); ctx.lineTo(bx + 3, -4); ctx.stroke(); }
        // rising neck + head
        ctx.strokeStyle = '#2c5a2a'; ctx.lineWidth = 13;
        ctx.beginPath(); ctx.moveTo(16, -16); ctx.quadraticCurveTo(30, -34, 36, -52); ctx.stroke();
        ctx.strokeStyle = '#4c9a46'; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(17, -18); ctx.quadraticCurveTo(30, -36, 36, -53); ctx.stroke();
        ctx.fillStyle = '#4c9a46';
        ctx.beginPath(); ctx.ellipse(40, -56, 11, 7, -0.15, 0, 7); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.fillStyle = '#f7d774'; ctx.beginPath(); ctx.arc(38, -59, 2.6, 0, 7); ctx.fill();
        ctx.fillStyle = '#2b1d12'; ctx.fillRect(37.4, -61.4, 1.2, 4.8); // slit pupil
        ctx.strokeStyle = RED; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(50, -55); ctx.lineTo(58, -57); ctx.moveTo(58, -57); ctx.lineTo(63, -60); ctx.moveTo(58, -57); ctx.lineTo(63, -54); ctx.stroke();
        // pale belly arcs
        ctx.strokeStyle = 'rgba(220,240,180,0.6)'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.ellipse(0, -8, 30, 8, 0, 0.25, Math.PI - 0.25); ctx.stroke();
        break;
      }
      case 'hantu': {
        // postal ghost: tall shroud, hollow eyes, drifting mail, cold fog
        ctx.fillStyle = 'rgba(190,215,245,0.30)';
        for (const [fx, fy, fr] of [[-26, -20, 15], [22, -14, 13], [0, -6, 20]]) {
          ctx.beginPath(); ctx.ellipse(fx, fy, fr, fr * 0.36, 0, 0, 7); ctx.fill();
        }
        ctx.save();
        ctx.shadowColor = 'rgba(200,220,255,0.95)'; ctx.shadowBlur = 20;
        const hg6 = ctx.createRadialGradient(7, -88, 4, 0, -56, 48);
        hg6.addColorStop(0, 'rgba(255,255,255,0.99)'); hg6.addColorStop(0.6, 'rgba(228,236,250,0.95)'); hg6.addColorStop(1, 'rgba(180,198,230,0.85)');
        ctx.fillStyle = hg6;
        ctx.beginPath(); ctx.arc(0, -72, 27, Math.PI, 0);
        ctx.lineTo(27, -10); ctx.lineTo(16, -20); ctx.lineTo(6, -9); ctx.lineTo(-4, -20); ctx.lineTo(-14, -9); ctx.lineTo(-22, -19); ctx.lineTo(-27, -10);
        ctx.closePath(); ctx.fill();
        ctx.restore();
        ctx.strokeStyle = 'rgba(120,140,180,0.8)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(0, -72, 27, Math.PI, 0); ctx.stroke();
        // hollow eyes + wailing mouth
        ctx.fillStyle = '#23233a';
        ctx.beginPath(); ctx.ellipse(-9, -76, 4, 5.6, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(9, -76, 4, 5.6, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, -60, 4.6, 7, 0, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(160,220,255,0.9)';
        ctx.beginPath(); ctx.arc(-9, -77, 1.3, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(9, -77, 1.3, 0, 7); ctx.fill();
        // ghostly arms reaching
        ctx.strokeStyle = 'rgba(228,236,250,0.9)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-22, -56); ctx.quadraticCurveTo(-36, -48, -40, -36); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(22, -56); ctx.quadraticCurveTo(36, -48, 40, -36); ctx.stroke();
        // undelivered letter clutched at the chest
        ctx.save(); ctx.translate(0, -42); ctx.rotate(-0.08);
        ctx.fillStyle = '#f3e5c3'; ctx.fillRect(-9, -6, 18, 12);
        ctx.strokeStyle = 'rgba(120,140,180,0.9)'; ctx.lineWidth = 1.2; ctx.strokeRect(-9, -6, 18, 12);
        ctx.beginPath(); ctx.moveTo(-9, -6); ctx.lineTo(0, 1); ctx.lineTo(9, -6); ctx.stroke();
        ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(5.5, 3, 2.4, 0, 7); ctx.fill();
        ctx.restore();
        break;
      }
      case 'boss-gubernur': {
        body(ctx, '#1d2c4a', '#d9a06a', 'angry');
        // gold sash + medals
        const gg = ctx.createLinearGradient(-16, -66, 16, -30);
        gg.addColorStop(0, '#f7d774'); gg.addColorStop(1, '#b8860b');
        ctx.fillStyle = gg;
        ctx.beginPath(); ctx.moveTo(-16, -64); ctx.lineTo(-6, -64); ctx.lineTo(16, -34); ctx.lineTo(16, -26); ctx.lineTo(6, -26); ctx.lineTo(-16, -54); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#e8eef4'; ctx.beginPath(); ctx.arc(-8, -52, 2.6, 0, 7); ctx.fill();
        ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(-8, -44, 2.6, 0, 7); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.arc(-8, -52, 2.6, 0, 7); ctx.stroke();
        ctx.beginPath(); ctx.arc(-8, -44, 2.6, 0, 7); ctx.stroke();
        // bicorne-style governor hat with cockade
        ctx.fillStyle = '#141c2e'; ctx.beginPath(); ctx.ellipse(0, -91, 20, 5, 0, 0, 7); ctx.fill();
        const hg7 = ctx.createLinearGradient(0, -106, 0, -91);
        hg7.addColorStop(0, '#2c3e63'); hg7.addColorStop(1, '#141c2e');
        ctx.fillStyle = hg7; rr(ctx, -12, -106, 24, 15, 4); ctx.fill();
        ctx.fillStyle = '#f7d774'; ctx.fillRect(-12, -94, 24, 3);
        ctx.strokeStyle = INK; ctx.lineWidth = 1.3; rr(ctx, -12, -106, 24, 15, 4); ctx.stroke();
        ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(0, -99, 3.6, 0, 7); ctx.fill();
        ctx.strokeStyle = '#f7d774'; ctx.lineWidth = 1.2; ctx.stroke();
        // mustache
        ctx.strokeStyle = '#2b1d12'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-5, -71); ctx.quadraticCurveTo(0, -73.4, 5, -71); ctx.stroke();
        // raised saber
        ctx.strokeStyle = '#8a94a0'; ctx.lineWidth = 4.2;
        ctx.beginPath(); ctx.moveTo(19, -32); ctx.quadraticCurveTo(34, -54, 40, -80); ctx.stroke();
        ctx.strokeStyle = '#eef3f8'; ctx.lineWidth = 1.7;
        ctx.beginPath(); ctx.moveTo(20, -34); ctx.quadraticCurveTo(34, -55, 39, -79); ctx.stroke();
        ctx.strokeStyle = '#e0a83a'; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.arc(20, -30, 4.4, 0.4, 2.4); ctx.stroke();
        // decree scroll in the other hand
        ctx.fillStyle = '#fff8e6'; rr(ctx, -32, -46, 12, 20, 3); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.strokeRect(-32, -46, 12, 20);
        ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(-26, -31, 2.6, 0, 7); ctx.fill();
        break;
      }
      default: body(ctx, '#6e6259', '#c98a5a', 'angry');
    }
    if (opts.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${0.38 * opts.flash})`;
      ctx.beginPath(); ctx.ellipse(0, -56, 34, 50, 0, 0, 7); ctx.fill();
    }
  });
}

// ---------- cards: 3D fan, tilt, gloss ----------
function drawCardFace(ctx, copy, w, h, opts = {}) {
  const v = cardView(copy);
  const kind = CARD_KINDS[v.kind];
  const x = -w / 2, y = -h / 2;
  // parchment face with diagonal light
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#faf0d2'); g.addColorStop(0.5, PAPER); g.addColorStop(1, '#e2cb96');
  ctx.fillStyle = g; rr(ctx, x, y, w, h, 9); ctx.fill();
  // bevel: light top-left, dark bottom-right
  ctx.save(); rr(ctx, x, y, w, h, 9); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + 8, y + 1.5); ctx.lineTo(x + w - 8, y + 1.5);
  ctx.moveTo(x + 1.5, y + 8); ctx.lineTo(x + 1.5, y + h - 8); ctx.stroke();
  ctx.strokeStyle = 'rgba(43,29,18,0.3)';
  ctx.beginPath(); ctx.moveTo(x + 8, y + h - 1.5); ctx.lineTo(x + w - 8, y + h - 1.5);
  ctx.moveTo(x + w - 1.5, y + 8); ctx.lineTo(x + w - 1.5, y + h - 8); ctx.stroke();
  // moving shine sweep
  const sweep = ((NOW * 55) % (w * 2.6)) - w * 1.3;
  ctx.fillStyle = `rgba(255,255,255,${v.rarity === 'langka' ? 0.20 : 0.10})`;
  ctx.save(); ctx.translate(sweep, 0); ctx.rotate(0.35);
  ctx.fillRect(-w * 0.14, -h, w * 0.28, h * 2); ctx.restore();
  ctx.restore();
  // thick frame in the kind color so the card's family reads at a glance
  ctx.strokeStyle = kind.dark; ctx.lineWidth = 5; rr(ctx, x + 1, y + 1, w - 2, h - 2, 8); ctx.stroke();
  ctx.strokeStyle = kind.color; ctx.lineWidth = 2.6; rr(ctx, x + 4.5, y + 4.5, w - 9, h - 9, 7); ctx.stroke();
  if (v.rarity === 'langka') {
    ctx.strokeStyle = '#c9922a'; ctx.lineWidth = 2; rr(ctx, x + 8, y + 8, w - 16, h - 16, 6); ctx.stroke();
    ctx.fillStyle = '#c9922a'; // corner rivets
    for (const [rx2, ry2] of [[x + 9, y + 9], [x + w - 9, y + 9], [x + 9, y + h - 9], [x + w - 9, y + h - 9]]) {
      ctx.beginPath(); ctx.arc(rx2, ry2, 2.4, 0, 7); ctx.fill();
    }
  }
  // kind band with gradient + gloss
  const bandH = h * 0.145;
  const kg = ctx.createLinearGradient(0, y + 6, 0, y + 6 + bandH);
  kg.addColorStop(0, shade(kind.color, 1.35)); kg.addColorStop(1, shade(kind.color, 0.75));
  ctx.fillStyle = kg; rr(ctx, x + 7, y + 6, w - 14, bandH, 5); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(x + 10, y + 7, w - 20, bandH * 0.32);
  text(ctx, kind.label + (v.rarity === 'langka' ? ' ★' : ''), 8, y + 6 + bandH / 2 + 1, Math.max(8, w * 0.082), '#fff8e6', true, 'center');
  // art panel: a full little scene fills 40% of the card
  const ax = x + 8, ay = y + h * 0.175, aw = w - 16, ah = h * 0.40;
  ctx.save();
  rr(ctx, ax, ay, aw, ah, 5); ctx.clip();
  drawCardScene(ctx, v.art, ax, ay, aw, ah, v.kind);
  ctx.restore();
  ctx.strokeStyle = 'rgba(43,29,18,0.55)'; ctx.lineWidth = 1.8; rr(ctx, ax, ay, aw, ah, 5); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(ax + 3, ay + ah - 1.6); ctx.lineTo(ax + aw - 3, ay + ah - 1.6); ctx.stroke();
  // name embossed under the art, with a kind-colored rule
  let ns = Math.max(9.5, w * 0.102);
  ctx.font = `700 ${ns}px Georgia, serif`;
  while (ctx.measureText(v.name).width > w - 14 && ns > 7) { ns -= 0.5; ctx.font = `700 ${ns}px Georgia, serif`; }
  const nameY = y + h * 0.635;
  text(ctx, v.name, 0, nameY + 1, ns, 'rgba(255,255,255,0.65)', true, 'center');
  text(ctx, v.name, 0, nameY, ns, INK, true, 'center');
  ctx.fillStyle = kind.color; ctx.fillRect(-w * 0.3, nameY + ns * 0.62, w * 0.6, 1.8);
  wrap(ctx, v.text, x + 9, y + h * 0.705, w - 18, Math.max(8.5, w * 0.079), '#4a3421', Math.max(10, w * 0.096));
  // cost badge: big glowing energy orb overlapping the frame corner
  const gx = x + 15, gy = y + 15, gr = Math.max(13, w * 0.115);
  ctx.save();
  if (opts.affordable !== false) { ctx.shadowColor = 'rgba(247,200,115,0.9)'; ctx.shadowBlur = 9; }
  const gem = ctx.createRadialGradient(gx - gr * 0.32, gy - gr * 0.38, 1, gx, gy, gr);
  if (opts.affordable === false) { gem.addColorStop(0, '#b8a888'); gem.addColorStop(1, '#6e5f45'); }
  else { gem.addColorStop(0, '#ffeeb8'); gem.addColorStop(0.55, '#e8b44a'); gem.addColorStop(1, '#9a6a14'); }
  ctx.fillStyle = gem; ctx.beginPath(); ctx.arc(gx, gy, gr, 0, 7); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(gx, gy, gr, 0, 7); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.ellipse(gx - gr * 0.32, gy - gr * 0.4, gr * 0.27, gr * 0.17, -0.6, 0, 7); ctx.fill();
  text(ctx, `${v.cost}`, gx, gy + 1, gr * 1.25, INK, true, 'center');
  // postal stamp corner
  ctx.strokeStyle = 'rgba(179,55,42,0.8)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x + w - 15, y + h - 15, 9.5, 0, 7); ctx.stroke();
  text(ctx, '✉', x + w - 15, y + h - 14, 10.5, 'rgba(179,55,42,0.9)', true, 'center');
}

// Draw a card centered at (cx, cy) with fan rotation + pointer tilt (fake 3D).
function drawCard3d(ctx, copy, cx, cy, w, h, opts = {}) {
  const rot = opts.rot || 0;
  const tiltY = clamp(opts.tiltY || 0, -1, 1);
  const tiltX = clamp(opts.tiltX || 0, -1, 1);
  const lift = opts.lift || 0;
  ctx.save();
  if (opts.dim) ctx.globalAlpha = 0.55;
  ctx.translate(cx, cy);
  // ground shadow grows/shifts with lift + tilt
  ctx.fillStyle = `rgba(43,29,18,${0.34 - lift * 0.003})`;
  ctx.beginPath();
  ctx.ellipse(tiltY * 10, h / 2 + 6 + lift * 0.35, w * (0.52 + lift * 0.004), 8 + lift * 0.12, 0, 0, 7);
  ctx.fill();
  ctx.translate(0, -lift);
  ctx.rotate(rot);
  // fake perspective: rotateY -> horizontal squash + slight skew; rotateX -> vertical squash
  ctx.transform(Math.cos(tiltY * 0.38), tiltX * 0.05, -tiltY * 0.06, Math.cos(tiltX * 0.30), 0, 0);
  ctx.shadowColor = 'rgba(43,29,18,0.4)'; ctx.shadowBlur = 6 + lift * 0.5; ctx.shadowOffsetY = 3 + lift * 0.3;
  drawCardFace(ctx, copy, w, h, opts);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  // tilt gloss: light follows the pointer side
  if (Math.abs(tiltY) > 0.05 || Math.abs(tiltX) > 0.05) {
    const gg = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    const a = 0.16 * Math.abs(tiltY);
    if (tiltY > 0) { gg.addColorStop(0, 'rgba(43,29,18,0.12)'); gg.addColorStop(1, `rgba(255,255,255,${a})`); }
    else { gg.addColorStop(0, `rgba(255,255,255,${a})`); gg.addColorStop(1, 'rgba(43,29,18,0.12)'); }
    ctx.fillStyle = gg; rr(ctx, -w / 2, -h / 2, w, h, 9); ctx.fill();
  }
  ctx.restore();
  // axis-aligned bbox of the rotated card for hit testing
  const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
  const bw = w * c + h * s, bh = w * s + h * c;
  return { x: cx - bw / 2, y: cy - lift - bh / 2, w: bw, h: bh, cx, cy: cy - lift };
}

export function drawCard(ctx, copy, x, y, w, h, opts = {}) {
  return drawCard3d(ctx, copy, x + w / 2, y + h / 2 + (opts.lift || 0), w, h, opts);
}

// Card art: a full miniature scene per card — dusk sky, ridge silhouette,
// ground, and one big subject acting out the card's effect. Drawn inside the
// clipped art panel (ax, ay, aw, ah); subjects use local units where the
// panel height is ~100 and the ground line sits at y=0.
function drawCardScene(ctx, art, ax, ay, aw, ah, kind) {
  const horizon = ay + ah * 0.66;
  // sky mood by kind: serang ember, tahan steel dawn, siasat violet, bekal green-gold
  const skies = {
    serang: ['#7a2e3a', '#c4522e', '#f2a65a'],
    tahan: ['#2c4a6e', '#5d84a8', '#c9d9e4'],
    siasat: ['#3d2c5e', '#6b4a9e', '#c9a0e0'],
    bekal: ['#2e5a34', '#6a9a4a', '#f2d488'],
  };
  const [s0, s1, s2] = skies[kind] || skies.siasat;
  const sky = ctx.createLinearGradient(0, ay, 0, horizon);
  sky.addColorStop(0, s0); sky.addColorStop(0.6, s1); sky.addColorStop(1, s2);
  ctx.fillStyle = sky; ctx.fillRect(ax, ay, aw, ah);
  // sun/moon disc
  const sunX = ax + aw * 0.78, sunY = ay + ah * 0.30, sunR = ah * 0.13;
  const sg = ctx.createRadialGradient(sunX, sunY, 1, sunX, sunY, sunR * 2.6);
  sg.addColorStop(0, 'rgba(255,244,196,0.9)'); sg.addColorStop(1, 'rgba(255,244,196,0)');
  ctx.fillStyle = sg; ctx.fillRect(ax, ay, aw, ah * 0.7);
  ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(sunX, sunY, sunR, 0, 7); ctx.fill();
  // ridge silhouette + tree bumps
  ctx.fillStyle = 'rgba(43,29,18,0.35)';
  ctx.beginPath(); ctx.moveTo(ax, horizon);
  for (let px = 0; px <= aw; px += aw / 8) {
    ctx.lineTo(ax + px, horizon - ah * (0.10 + 0.10 * Math.abs(Math.sin(px * 0.05 + aw))));
  }
  ctx.lineTo(ax + aw, horizon); ctx.closePath(); ctx.fill();
  // ground
  const gg = ctx.createLinearGradient(0, horizon, 0, ay + ah);
  gg.addColorStop(0, '#a8743a'); gg.addColorStop(1, '#6e4a26');
  ctx.fillStyle = gg; ctx.fillRect(ax, horizon, aw, ay + ah - horizon);
  ctx.fillStyle = 'rgba(255,230,180,0.25)'; ctx.fillRect(ax, horizon, aw, 1.6);

  const u = ah / 100; // local unit
  const cx = ax + aw / 2, gy = ay + ah * 0.94;
  ctx.save(); ctx.translate(cx, gy); ctx.scale(u, u);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const shadow = (w2) => { ctx.fillStyle = 'rgba(43,29,18,0.35)'; ctx.beginPath(); ctx.ellipse(0, 1, w2, w2 * 0.16, 0, 0, 7); ctx.fill(); };
  const letter = (lx, ly, lw, lh, rot = 0, seal = true) => {
    ctx.save(); ctx.translate(lx, ly); ctx.rotate(rot);
    ctx.fillStyle = '#fff8e6'; ctx.fillRect(-lw / 2, -lh / 2, lw, lh);
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(-lw / 2, -lh / 2, lw, lh);
    ctx.beginPath(); ctx.moveTo(-lw / 2, -lh / 2); ctx.lineTo(0, lh * 0.08); ctx.lineTo(lw / 2, -lh / 2); ctx.stroke();
    if (seal) { ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(lw * 0.24, lh * 0.16, lw * 0.13, 0, 7); ctx.fill(); }
    ctx.restore();
  };
  const burst = (bx, by, r, color = '#f7c873') => {
    ctx.strokeStyle = color; ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      ctx.beginPath();
      ctx.moveTo(bx + Math.cos(a) * r * 0.45, by + Math.sin(a) * r * 0.45);
      ctx.lineTo(bx + Math.cos(a) * r, by + Math.sin(a) * r); ctx.stroke();
    }
  };
  const heart = (hx, hy, s2) => {
    ctx.fillStyle = '#e0483a';
    ctx.beginPath();
    ctx.moveTo(hx, hy + s2 * 0.9);
    ctx.bezierCurveTo(hx - s2 * 1.3, hy, hx - s2 * 0.7, hy - s2, hx, hy - s2 * 0.35);
    ctx.bezierCurveTo(hx + s2 * 0.7, hy - s2, hx + s2 * 1.3, hy, hx, hy + s2 * 0.9);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.ellipse(hx - s2 * 0.4, hy - s2 * 0.35, s2 * 0.22, s2 * 0.13, -0.6, 0, 7); ctx.fill();
  };
  const shield = (sx2, sy2, s2, c1 = '#4a90c4', c2 = '#1d4062') => {
    const g2 = ctx.createLinearGradient(sx2, sy2 - s2, sx2, sy2 + s2);
    g2.addColorStop(0, c1); g2.addColorStop(1, c2);
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.moveTo(sx2, sy2 - s2); ctx.lineTo(sx2 + s2 * 0.8, sy2 - s2 * 0.7);
    ctx.lineTo(sx2 + s2 * 0.8, sy2 + s2 * 0.25);
    ctx.quadraticCurveTo(sx2 + s2 * 0.8, sy2 + s2 * 0.8, sx2, sy2 + s2);
    ctx.quadraticCurveTo(sx2 - s2 * 0.8, sy2 + s2 * 0.8, sx2 - s2 * 0.8, sy2 + s2 * 0.25);
    ctx.lineTo(sx2 - s2 * 0.8, sy2 - s2 * 0.7); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx2 - s2 * 0.55, sy2 - s2 * 0.7); ctx.lineTo(sx2 - s2 * 0.55, sy2 + s2 * 0.3); ctx.stroke();
  };
  const stampMark = (mx, my, r) => {
    ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(mx, my, r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#7e2318'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, '✉', mx, my + 1, r * 1.15, '#fff8e6', true, 'center');
  };

  switch (art) {
    case 'tongkat': { // courier swings his staff, impact star
      shadow(30);
      ctx.save(); ctx.translate(-12, 0); ctx.scale(0.62, 0.62); body(ctx, '#2e5f8a', '#c98a5a', 'hero'); ctx.restore();
      ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-6, -38); ctx.lineTo(26, -58); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,200,120,0.75)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(-2, -34, 30, -1.5, -0.5); ctx.stroke();
      burst(30, -58, 15, '#ffe9a8');
      break;
    }
    case 'karung': { // mail sack swung hard, letters bursting out
      shadow(32);
      ctx.save(); ctx.translate(2, -34); ctx.rotate(0.35);
      const g2 = ctx.createLinearGradient(-20, -20, 20, 20);
      g2.addColorStop(0, '#c9a44e'); g2.addColorStop(1, '#7a5a26');
      ctx.fillStyle = g2; rr(ctx, -21, -20, 42, 40, 10); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.4; rr(ctx, -21, -20, 42, 40, 10); ctx.stroke();
      ctx.fillStyle = 'rgba(43,29,18,0.3)'; ctx.fillRect(-21, -4, 42, 4);
      text(ctx, '✉', 0, 10, 17, '#4a3421', true, 'center');
      ctx.restore();
      letter(-24, -58, 20, 14, -0.4); letter(24, -62, 18, 13, 0.5); letter(2, -72, 16, 11, 0.1);
      burst(26, -30, 13, '#ffe9a8');
      break;
    }
    case 'pena': { // quill pen stabbing through a letter
      shadow(30);
      letter(0, -26, 52, 36, -0.06);
      ctx.save(); ctx.translate(6, -34); ctx.rotate(0.7);
      ctx.fillStyle = '#f3e5c3';
      ctx.beginPath(); ctx.moveTo(0, 16); ctx.quadraticCurveTo(-9, -18, 2, -44); ctx.quadraticCurveTo(11, -18, 4, 14); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#8a7a5a'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(1, 12); ctx.lineTo(2, -40); ctx.stroke();
      ctx.fillStyle = '#2b2b38'; ctx.beginPath(); ctx.moveTo(-2, 14); ctx.lineTo(2, 24); ctx.lineTo(6, 14); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#2b2b38';
      for (const [dx, dy, dr] of [[-18, -14, 3], [16, -12, 2.4], [2, -8, 2]]) { ctx.beginPath(); ctx.arc(dx, dy, dr, 0, 7); ctx.fill(); }
      break;
    }
    case 'batu': { // two stones mid-flight toward a target ring
      shadow(34);
      ctx.strokeStyle = RED; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(26, -30, 13, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.arc(26, -30, 6, 0, 7); ctx.stroke();
      const rock = (rx2, ry2, r) => {
        const g2 = ctx.createRadialGradient(rx2 - r * 0.3, ry2 - r * 0.3, 1, rx2, ry2, r);
        g2.addColorStop(0, '#c9c9d2'); g2.addColorStop(1, '#5d5d68');
        ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(rx2, ry2, r, 0, 7); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.stroke();
      };
      ctx.strokeStyle = 'rgba(255,240,200,0.8)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-34, -52); ctx.quadraticCurveTo(-8, -60, 14, -40); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-36, -30); ctx.quadraticCurveTo(-10, -34, 12, -28); ctx.stroke();
      rock(-4, -52, 10); rock(-14, -30, 8);
      break;
    }
    case 'kuda': { // rearing horse, full body
      shadow(38);
      const g2 = ctx.createRadialGradient(4, -44, 4, 0, -34, 52);
      g2.addColorStop(0, '#a87c4f'); g2.addColorStop(0.6, '#6e4f28'); g2.addColorStop(1, '#3f2c16');
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.ellipse(-2, -34, 34, 15, -0.18, 0, 7); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = shade('#6e4f28', 0.8);
      ctx.save(); ctx.translate(16, -22); ctx.rotate(0.5); ctx.fillRect(-3, 0, 7, 22); ctx.restore(); // front leg kicked
      ctx.save(); ctx.translate(24, -26); ctx.rotate(0.9); ctx.fillRect(-3, 0, 7, 20); ctx.restore();
      ctx.fillRect(-26, -22, 7, 22); ctx.fillRect(-16, -22, 7, 22);
      ctx.fillStyle = '#2b1d12'; ctx.fillRect(-27, -2, 9, 3.4); ctx.fillRect(-17, -2, 9, 3.4);
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.moveTo(22, -44); ctx.quadraticCurveTo(32, -62, 42, -64);
      ctx.lineTo(52, -56); ctx.quadraticCurveTo(42, -48, 34, -36); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(40, -64); ctx.lineTo(44, -74); ctx.lineTo(48, -64); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2b1d12'; ctx.beginPath(); ctx.arc(44, -59, 2.2, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(51, -54, 2, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(24, -46); ctx.quadraticCurveTo(30, -64, 40, -66);
      ctx.quadraticCurveTo(32, -58, 28, -44); ctx.closePath(); ctx.fill(); // mane
      ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-34, -38); ctx.quadraticCurveTo(-48, -26, -44, -10); ctx.stroke(); // tail
      ctx.fillStyle = RED; rr(ctx, -14, -50, 24, 11, 3); ctx.fill(); // saddle blanket
      ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.strokeRect(-14, -50, 24, 11);
      break;
    }
    case 'parang': { // big slash arc + stamp slash
      shadow(32);
      ctx.strokeStyle = 'rgba(255,220,160,0.85)'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, -36, 32, -2.4, -0.4); ctx.stroke();
      ctx.save(); ctx.translate(2, -36); ctx.rotate(0.75);
      ctx.strokeStyle = '#8a94a0'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(0, 22); ctx.quadraticCurveTo(6, -10, 2, -34); ctx.stroke();
      ctx.strokeStyle = '#eef3f8'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(1.5, 20); ctx.quadraticCurveTo(6, -10, 2.5, -32); ctx.stroke();
      ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(0, 22); ctx.lineTo(-2, 34); ctx.stroke();
      ctx.restore();
      stampMark(24, -18, 10);
      burst(-22, -52, 11, '#ffe9a8');
      break;
    }
    case 'kilat': { // winged express letter with lightning trail
      shadow(30);
      ctx.strokeStyle = 'rgba(247,200,115,0.85)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-38, -30); ctx.lineTo(-22, -38); ctx.lineTo(-30, -44); ctx.lineTo(-12, -52); ctx.stroke();
      ctx.fillStyle = '#f7c873'; // lightning bolt
      ctx.beginPath(); ctx.moveTo(-30, -62); ctx.lineTo(-42, -38); ctx.lineTo(-33, -38); ctx.lineTo(-38, -20); ctx.lineTo(-22, -44); ctx.lineTo(-31, -44); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
      letter(10, -38, 46, 32, -0.08);
      ctx.fillStyle = '#fff3c4'; // wings
      ctx.beginPath(); ctx.moveTo(-8, -46); ctx.quadraticCurveTo(-30, -62, -38, -54); ctx.quadraticCurveTo(-24, -50, -10, -40); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(28, -46); ctx.quadraticCurveTo(44, -60, 48, -52); ctx.quadraticCurveTo(38, -48, 28, -40); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
      break;
    }
    case 'tinju': { // triple punch impact rings
      shadow(30);
      for (const [rx2, rr2] of [[16, 22], [16, 15], [16, 8]]) {
        ctx.strokeStyle = 'rgba(255,200,120,0.8)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(rx2, -38, rr2, 0, 7); ctx.stroke();
      }
      const g2 = ctx.createRadialGradient(-16, -46, 2, -10, -38, 26);
      g2.addColorStop(0, '#e0aa76'); g2.addColorStop(1, '#a86a3a');
      ctx.fillStyle = g2; rr(ctx, -26, -52, 30, 27, 9); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2; rr(ctx, -26, -52, 30, 27, 9); ctx.stroke();
      ctx.strokeStyle = 'rgba(43,29,18,0.45)'; ctx.lineWidth = 1.8;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-24 + i * 9, -50); ctx.lineTo(-24 + i * 9, -40); ctx.stroke(); }
      ctx.fillStyle = '#2e5f8a'; ctx.fillRect(-32, -46, 7, 15); // sleeve
      burst(28, -38, 12, '#ffe9a8');
      break;
    }
    case 'gempur': { // battering sack slam with crater cracks
      shadow(38);
      ctx.strokeStyle = 'rgba(43,29,18,0.7)'; ctx.lineWidth = 2.4;
      for (const a of [0.3, 0.9, 1.5, 2.1, 2.7]) {
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * 10, -3 + Math.sin(a) * 3);
        ctx.lineTo(Math.cos(a) * 30, -3 + Math.sin(a) * 6); ctx.stroke();
      }
      const g2 = ctx.createRadialGradient(-6, -56, 3, 0, -40, 38);
      g2.addColorStop(0, '#9a9aa4'); g2.addColorStop(1, '#4a4a54');
      ctx.fillStyle = g2; rr(ctx, -27, -62, 54, 42, 9); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.4; rr(ctx, -27, -62, 54, 42, 9); ctx.stroke();
      ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(0, -41, 11, 0, 7); ctx.fill();
      text(ctx, '✉', 0, -40, 13, '#fff8e6', true, 'center');
      burst(-28, -64, 11, '#ffe9a8'); burst(28, -64, 11, '#ffe9a8');
      break;
    }
    case 'pos': { // guard post hut under a shield glow
      shadow(36);
      ctx.fillStyle = '#8a6a42'; ctx.fillRect(-24, -38, 48, 38);
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(-24, -38, 48, 38);
      ctx.fillStyle = '#4a3421'; ctx.fillRect(-7, -24, 14, 24);
      ctx.fillStyle = '#ffe9a8'; ctx.fillRect(10, -32, 9, 9); // lit window
      ctx.fillStyle = '#8a3b2a';
      ctx.beginPath(); ctx.moveTo(-31, -38); ctx.lineTo(0, -58); ctx.lineTo(31, -38); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(0, -58); ctx.lineTo(0, -72); ctx.stroke();
      ctx.fillStyle = RED;
      ctx.beginPath(); ctx.moveTo(0, -72); ctx.lineTo(14, -68); ctx.lineTo(0, -64); ctx.closePath(); ctx.fill();
      shield(24, -52, 13);
      break;
    }
    case 'kaki': { // boot stepping back behind a shield arc
      shadow(30);
      ctx.strokeStyle = 'rgba(159,208,245,0.9)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(6, -34, 30, -1.2, 1.0); ctx.stroke();
      ctx.fillStyle = '#4a3421';
      ctx.beginPath(); ctx.moveTo(-16, -52); ctx.lineTo(-4, -52); ctx.lineTo(-4, -18);
      ctx.lineTo(12, -10); ctx.lineTo(12, -3); ctx.lineTo(-16, -3); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#2b1d12'; ctx.fillRect(-17, -6, 30, 4);
      ctx.fillStyle = 'rgba(200,170,120,0.8)'; // dust
      for (const [dx, dy, dr] of [[-26, -6, 4], [-32, -12, 3], [18, -4, 3.4]]) { ctx.beginPath(); ctx.arc(dx, dy, dr, 0, 7); ctx.fill(); }
      shield(20, -44, 11);
      break;
    }
    case 'tembok': { // brick wall with shield emblem
      shadow(38);
      ctx.fillStyle = '#9a8a72'; rr(ctx, -36, -52, 72, 52, 3); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2; rr(ctx, -36, -52, 72, 52, 3); ctx.stroke();
      ctx.strokeStyle = 'rgba(43,29,18,0.5)'; ctx.lineWidth = 1.8;
      for (let r2 = 1; r2 < 4; r2++) { ctx.beginPath(); ctx.moveTo(-36, -52 + r2 * 13); ctx.lineTo(36, -52 + r2 * 13); ctx.stroke(); }
      for (let r2 = 0; r2 < 4; r2++) for (let c2 = 0; c2 < 3; c2++) {
        const bx = -24 + c2 * 24 + (r2 % 2) * 12;
        ctx.beginPath(); ctx.moveTo(bx, -52 + r2 * 13); ctx.lineTo(bx, -39 + r2 * 13); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-36, -52, 72, 8);
      shield(0, -30, 15);
      break;
    }
    case 'gerbang': { // postal gate with banner and sparkle
      shadow(38);
      ctx.fillStyle = '#6b4423'; ctx.fillRect(-30, -56, 8, 56); ctx.fillRect(22, -56, 8, 56);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.strokeRect(-30, -56, 8, 56); ctx.strokeRect(22, -56, 8, 56);
      ctx.fillStyle = '#8a3b2a';
      ctx.beginPath(); ctx.moveTo(-38, -56); ctx.lineTo(0, -72); ctx.lineTo(38, -56); ctx.lineTo(38, -48); ctx.lineTo(-38, -48); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.stroke();
      ctx.fillStyle = '#f3e5c3'; rr(ctx, -16, -46, 32, 16, 3); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(-16, -46, 32, 16);
      text(ctx, 'POS', 0, -37.5, 11, INK, true, 'center');
      shield(0, -18, 12);
      burst(30, -58, 10, '#ffe9a8');
      break;
    }
    case 'benteng': { // fortress built of stacked letters
      shadow(38);
      letter(-18, -14, 34, 24, -0.05); letter(16, -14, 34, 24, 0.05);
      letter(-8, -34, 34, 24, 0.03); letter(14, -34, 30, 22, -0.04);
      letter(0, -52, 32, 22, 0);
      ctx.fillStyle = RED;
      ctx.beginPath(); ctx.moveTo(0, -63); ctx.lineTo(13, -59); ctx.lineTo(0, -55); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -52); ctx.lineTo(0, -64); ctx.stroke();
      shield(-26, -44, 10);
      break;
    }
    case 'perisai': { // big iron shield with postal emblem
      shadow(30);
      shield(0, -34, 30, '#7fb2dd', '#2e5f8a');
      ctx.strokeStyle = '#f3e5c3'; ctx.lineWidth = 2.4; rr(ctx, -13, -46, 26, 18, 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-13, -46); ctx.lineTo(0, -36); ctx.lineTo(13, -46); ctx.stroke();
      ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(0, -18, 5, 0, 7); ctx.fill();
      burst(-26, -58, 9, '#cfe8ff'); burst(26, -58, 9, '#cfe8ff');
      break;
    }
    case 'stempel': case 'segel': { // stamp pressing a letter, seal burst
      shadow(34);
      letter(0, -16, 56, 34, 0, false);
      ctx.save(); ctx.translate(0, -34); ctx.rotate(-0.1);
      ctx.fillStyle = '#8a5a2e'; rr(ctx, -6, -26, 12, 14, 4); ctx.fill(); // handle
      ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.strokeRect(-6, -26, 12, 14);
      ctx.fillStyle = RED; rr(ctx, -15, -12, 30, 12, 3); ctx.fill();
      ctx.strokeStyle = '#7e2318'; ctx.strokeRect(-15, -12, 30, 12);
      ctx.restore();
      stampMark(14, -14, 11);
      burst(-24, -40, 12, '#ffb59d'); burst(26, -44, 10, '#ffb59d');
      break;
    }
    case 'rantai': { // two stamps chained, energy sparking between
      shadow(36);
      letter(-16, -14, 40, 26, -0.05, false); letter(18, -14, 40, 26, 0.05, false);
      stampMark(-18, -16, 10); stampMark(20, -16, 10);
      ctx.strokeStyle = '#e0a83a'; ctx.lineWidth = 3.4;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.arc(-6 + i * 7, -30 - Math.sin(i * 1.2) * 2, 4.4, 0, 7); ctx.stroke();
      }
      ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(0, -48); ctx.lineTo(-4, -38); ctx.lineTo(2, -38); ctx.lineTo(-2, -28); ctx.stroke();
      burst(0, -52, 10, '#ffe9a8');
      break;
    }
    case 'peta': { // road map with route and compass
      shadow(36);
      ctx.fillStyle = '#e8d3a3'; rr(ctx, -36, -58, 72, 52, 4); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2; rr(ctx, -36, -58, 72, 52, 4); ctx.stroke();
      ctx.fillStyle = 'rgba(122,154,74,0.5)';
      ctx.beginPath(); ctx.ellipse(-18, -44, 12, 7, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(16, -20, 14, 8, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = RED; ctx.lineWidth = 3; ctx.setLineDash([5, 3.4]);
      ctx.beginPath(); ctx.moveTo(-28, -14); ctx.quadraticCurveTo(-6, -40, 10, -34); ctx.quadraticCurveTo(22, -30, 26, -46); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(-28, -14, 3.4, 0, 7); ctx.fill();
      text(ctx, '★', 26, -47, 13, RED, true, 'center');
      ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(-24, -46, 7, 0, 7); ctx.stroke();
      ctx.fillStyle = '#6b4423';
      ctx.beginPath(); ctx.moveTo(-24, -52); ctx.lineTo(-22, -46); ctx.lineTo(-26, -46); ctx.closePath(); ctx.fill();
      break;
    }
    case 'topeng': { // trickster mask with swirl
      shadow(30);
      ctx.strokeStyle = 'rgba(201,160,224,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -36, 30, 0.4, 4.6); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -36, 22, 2.2, 6.4); ctx.stroke();
      const g2 = ctx.createRadialGradient(-6, -48, 3, 0, -36, 30);
      g2.addColorStop(0, '#9a7ad4'); g2.addColorStop(1, '#47306e');
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.ellipse(0, -36, 24, 27, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.fillStyle = '#fff8e6';
      ctx.beginPath(); ctx.ellipse(-9, -42, 5, 3.4, -0.3, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(9, -42, 5, 3.4, 0.3, 0, 7); ctx.fill();
      ctx.fillStyle = '#2b1d12';
      ctx.beginPath(); ctx.arc(-8, -42, 1.8, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(10, -42, 1.8, 0, 7); ctx.fill();
      ctx.strokeStyle = '#fff8e6'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-10, -26); ctx.quadraticCurveTo(0, -19, 11, -27); ctx.stroke();
      ctx.fillStyle = '#f7d774'; ctx.beginPath(); ctx.arc(0, -56, 3.4, 0, 7); ctx.fill();
      break;
    }
    case 'tinta': { // ink bottle tipping, black splash blinding
      shadow(32);
      ctx.save(); ctx.translate(-14, -40); ctx.rotate(0.85);
      ctx.fillStyle = '#2b2b38'; rr(ctx, -11, -16, 22, 30, 4); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(-11, -16, 22, 30);
      ctx.fillStyle = '#f3e5c3'; ctx.fillRect(-5, -22, 10, 7);
      ctx.fillStyle = '#9a7ad4'; ctx.fillRect(-8, -8, 16, 9);
      ctx.restore();
      ctx.fillStyle = '#2b2b38';
      ctx.beginPath(); ctx.ellipse(10, -16, 22, 9, 0, 0, 7); ctx.fill();
      for (const [dx, dy, dr] of [[-2, -30, 4], [10, -36, 3], [22, -28, 3.4], [16, -22, 2.4], [-8, -24, 2.6]]) {
        ctx.beginPath(); ctx.arc(dx, dy, dr, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#fff8e6';
      ctx.beginPath(); ctx.ellipse(8, -17, 3.4, 2.2, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(17, -17, 3.4, 2.2, 0, 0, 7); ctx.fill();
      break;
    }
    case 'bendera': { // signal flag waving, energy orbs rising
      shadow(30);
      ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(-16, -66); ctx.stroke();
      const fg = ctx.createLinearGradient(-16, -66, 26, -44);
      fg.addColorStop(0, '#e0483a'); fg.addColorStop(1, '#7e2318');
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.moveTo(-16, -66);
      ctx.quadraticCurveTo(6, -72, 28, -60); ctx.quadraticCurveTo(8, -52, -16, -46); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.stroke();
      text(ctx, '✉', 2, -58, 12, '#fff8e6', true, 'center');
      for (const [ox, oy, or2] of [[18, -30, 6], [26, -18, 5], [10, -16, 4.4]]) {
        const og2 = ctx.createRadialGradient(ox - 2, oy - 2, 1, ox, oy, or2);
        og2.addColorStop(0, '#ffeeb8'); og2.addColorStop(1, '#9a6a14');
        ctx.fillStyle = og2; ctx.beginPath(); ctx.arc(ox, oy, or2, 0, 7); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
      }
      break;
    }
    case 'salin': { // letter copying itself with sparkles
      shadow(36);
      letter(-16, -22, 40, 28, -0.06);
      letter(16, -30, 40, 28, 0.06);
      ctx.strokeStyle = '#c9a0e0'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(0, -26, 12, -0.6, 2.2); ctx.stroke();
      ctx.fillStyle = '#c9a0e0';
      ctx.beginPath(); ctx.moveTo(10, -34); ctx.lineTo(15, -28); ctx.lineTo(8, -27); ctx.closePath(); ctx.fill();
      burst(-28, -52, 8, '#e8d5ff'); burst(28, -56, 8, '#e8d5ff');
      break;
    }
    case 'nasi': { // banana-leaf rice parcel with steam and heart
      shadow(32);
      ctx.fillStyle = '#2e6b34';
      ctx.beginPath(); ctx.moveTo(0, -58); ctx.quadraticCurveTo(26, -34, 22, -8); ctx.quadraticCurveTo(0, 2, -22, -8); ctx.quadraticCurveTo(-26, -34, 0, -58); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(0, -56); ctx.lineTo(0, -6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-14, -30); ctx.quadraticCurveTo(0, -24, 14, -30); ctx.stroke();
      ctx.fillStyle = '#fff8e6'; ctx.beginPath(); ctx.ellipse(0, -26, 11, 8, 0, 0, 7); ctx.fill(); // rice
      ctx.fillStyle = '#e0483a'; ctx.beginPath(); ctx.arc(-3, -28, 2.2, 0, 7); ctx.fill(); // sambal
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2.2;
      for (const sx2 of [-7, 3]) {
        ctx.beginPath(); ctx.moveTo(sx2, -62); ctx.quadraticCurveTo(sx2 + 4, -70, sx2, -78); ctx.stroke();
      }
      heart(24, -44, 8);
      break;
    }
    case 'kopi': { // tubruk coffee with steam and energy bolt
      shadow(30);
      ctx.fillStyle = '#fff8e6'; rr(ctx, -20, -34, 40, 30, 5); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2; rr(ctx, -20, -34, 40, 30, 5); ctx.stroke();
      ctx.fillStyle = '#3a2110'; ctx.fillRect(-18, -32, 36, 9);
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(-18, -32, 36, 3);
      ctx.strokeStyle = INK; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(24, -20, 8, -1.2, 1.2); ctx.stroke();
      ctx.fillStyle = '#c9b48a'; ctx.beginPath(); ctx.ellipse(0, -2, 26, 4, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.4;
      for (const sx2 of [-8, 2]) {
        ctx.beginPath(); ctx.moveTo(sx2, -40); ctx.quadraticCurveTo(sx2 + 5, -48, sx2, -57); ctx.stroke();
      }
      ctx.fillStyle = '#f7c873';
      ctx.beginPath(); ctx.moveTo(20, -64); ctx.lineTo(10, -46); ctx.lineTo(17, -46); ctx.lineTo(13, -34); ctx.lineTo(26, -50); ctx.lineTo(19, -50); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
      break;
    }
    case 'bekal': { // supply bundle: heart + shield
      shadow(32);
      const g2 = ctx.createLinearGradient(-22, -40, 22, 0);
      g2.addColorStop(0, '#c9a44e'); g2.addColorStop(1, '#7a5a26');
      ctx.fillStyle = g2; rr(ctx, -23, -38, 46, 34, 8); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2; rr(ctx, -23, -38, 46, 34, 8); ctx.stroke();
      ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-23, -21); ctx.lineTo(23, -21); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -38); ctx.lineTo(0, -4); ctx.stroke();
      heart(-13, -48, 8);
      shield(20, -48, 11);
      break;
    }
    case 'obat': { // herbal medicine bottle with leaves and big heart
      shadow(30);
      ctx.fillStyle = '#2e6b34'; rr(ctx, -13, -42, 26, 40, 6); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2; rr(ctx, -13, -42, 26, 40, 6); ctx.stroke();
      ctx.fillStyle = '#f3e5c3'; ctx.fillRect(-6, -54, 12, 12);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(-6, -54, 12, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(-10, -40, 5, 36);
      ctx.fillStyle = '#f3e5c3'; rr(ctx, -9, -30, 18, 16, 2); ctx.fill();
      ctx.fillStyle = '#2e6b34';
      ctx.beginPath(); ctx.ellipse(0, -22, 5, 3, 0.6, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, -22, 5, 3, -0.6, 0, 7); ctx.fill();
      heart(22, -40, 10); heart(-24, -52, 6);
      break;
    }
    case 'minyak': { // oil drop with leaf and hearts
      shadow(28);
      const g2 = ctx.createRadialGradient(-4, -34, 2, 0, -26, 30);
      g2.addColorStop(0, '#ffe9a8'); g2.addColorStop(0.6, '#e0a83a'); g2.addColorStop(1, '#9a6a14');
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.moveTo(0, -62);
      ctx.quadraticCurveTo(20, -30, 16, -14); ctx.quadraticCurveTo(12, -2, 0, -2);
      ctx.quadraticCurveTo(-12, -2, -16, -14); ctx.quadraticCurveTo(-20, -30, 0, -62); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath(); ctx.ellipse(-6, -26, 3.4, 6, 0.3, 0, 7); ctx.fill();
      ctx.fillStyle = '#2e6b34';
      ctx.beginPath(); ctx.ellipse(16, -50, 8, 4, 0.6, 0, 7); ctx.fill();
      heart(-24, -44, 7); heart(24, -30, 6);
      break;
    }
    case 'kantong': { // spare bag spilling fresh letters
      shadow(34);
      const g2 = ctx.createLinearGradient(-22, -40, 22, 0);
      g2.addColorStop(0, '#b8894f'); g2.addColorStop(1, '#6b4423');
      ctx.fillStyle = g2; rr(ctx, -23, -36, 46, 34, 8); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2; rr(ctx, -23, -36, 46, 34, 8); ctx.stroke();
      ctx.fillStyle = 'rgba(43,29,18,0.3)'; ctx.fillRect(-23, -22, 46, 3.4);
      text(ctx, '✉', 0, -12, 14, '#f3e5c3', true, 'center');
      letter(-12, -44, 24, 16, -0.25); letter(12, -48, 24, 16, 0.2); letter(0, -58, 20, 13, 0);
      break;
    }
    case 'sakti': { // magic letter striking two foes at once
      shadow(36);
      letter(0, -40, 44, 30, 0);
      burst(0, -40, 30, '#f7d774');
      text(ctx, '★', 0, -39, 20, '#c9922a', true, 'center');
      ctx.strokeStyle = 'rgba(247,215,116,0.9)'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-14, -32); ctx.lineTo(-30, -16); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(14, -32); ctx.lineTo(30, -16); ctx.stroke();
      stampMark(-32, -12, 8); stampMark(32, -12, 8);
      break;
    }
    case 'mahkota': { // royal seal crown over a decree
      shadow(32);
      letter(0, -16, 52, 32, 0);
      const g2 = ctx.createLinearGradient(0, -66, 0, -40);
      g2.addColorStop(0, '#ffe9a8'); g2.addColorStop(1, '#b8860b');
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.moveTo(-24, -38); ctx.lineTo(-24, -58); ctx.lineTo(-12, -47); ctx.lineTo(0, -64); ctx.lineTo(12, -47); ctx.lineTo(24, -58); ctx.lineTo(24, -38); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(0, -46, 3.4, 0, 7); ctx.fill();
      ctx.fillStyle = '#4a90c4'; ctx.beginPath(); ctx.arc(-14, -44, 2.4, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(14, -44, 2.4, 0, 7); ctx.fill();
      burst(0, -70, 9, '#ffe9a8');
      break;
    }
    case 'titah': { // decree scroll unrolling with energy
      shadow(30);
      ctx.fillStyle = '#fff8e6'; rr(ctx, -18, -62, 36, 58, 4); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2; rr(ctx, -18, -62, 36, 58, 4); ctx.stroke();
      ctx.fillStyle = '#e2cb96'; ctx.fillRect(-21, -66, 42, 6); ctx.fillRect(-21, -8, 42, 6);
      ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.strokeRect(-21, -66, 42, 6); ctx.strokeRect(-21, -8, 42, 6);
      ctx.strokeStyle = '#8a7a5a'; ctx.lineWidth = 1.8;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-11, -50 + i * 8); ctx.lineTo(11 - (i % 2) * 5, -50 + i * 8); ctx.stroke(); }
      stampMark(8, -16, 7);
      ctx.fillStyle = '#f7c873';
      ctx.beginPath(); ctx.moveTo(-26, -56); ctx.lineTo(-33, -42); ctx.lineTo(-27, -42); ctx.lineTo(-30, -32); ctx.lineTo(-20, -46); ctx.lineTo(-26, -46); ctx.closePath(); ctx.fill();
      break;
    }
    case 'arsip': { // grand archive shelf with glowing scrolls
      shadow(38);
      ctx.fillStyle = '#7a4a26'; rr(ctx, -34, -60, 68, 58, 4); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2; rr(ctx, -34, -60, 68, 58, 4); ctx.stroke();
      for (let r2 = 0; r2 < 3; r2++) {
        const sy2 = -52 + r2 * 18;
        ctx.fillStyle = 'rgba(43,29,18,0.35)'; ctx.fillRect(-30, sy2 + 12, 60, 3);
        for (let c2 = 0; c2 < 4; c2++) {
          const sx2 = -26 + c2 * 15;
          ctx.fillStyle = ['#f3e5c3', '#e8d3a3', '#fff8e6', '#d9bd7e'][(r2 + c2) % 4];
          rr(ctx, sx2, sy2, 11, 12, 3); ctx.fill();
          ctx.strokeStyle = 'rgba(43,29,18,0.6)'; ctx.lineWidth = 1.1; ctx.strokeRect(sx2, sy2, 11, 12);
          ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(sx2 + 5.5, sy2 + 6, 1.8, 0, 7); ctx.fill();
        }
      }
      heart(26, -66, 7);
      burst(-28, -66, 8, '#ffe9a8');
      break;
    }
    default: { // fallback: a proud letter
      shadow(30);
      letter(0, -34, 48, 34, 0);
      burst(0, -34, 26, '#ffe9a8');
    }
  }
  ctx.restore();
}

// ---------- HUD ----------
function drawTopStrip(view, run) {
  const { ctx, W } = view;
  const g = ctx.createLinearGradient(0, 0, 0, 44);
  g.addColorStop(0, '#4a3421'); g.addColorStop(1, '#241708');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 44);
  ctx.fillStyle = 'rgba(247,200,115,0.8)'; ctx.fillRect(0, 43, W, 1.5);
  // HP bar with gloss
  const bw = Math.min(240, W * 0.24);
  ctx.fillStyle = '#3a1a14'; rr(ctx, 12, 12, bw, 20, 6); ctx.fill();
  const frac = Math.max(0, run.hp / run.maxHp);
  if (frac > 0) {
    const hg = ctx.createLinearGradient(0, 12, 0, 32);
    hg.addColorStop(0, '#f0705f'); hg.addColorStop(0.5, '#d64535'); hg.addColorStop(1, '#a02c20');
    ctx.fillStyle = hg; rr(ctx, 12, 12, bw * frac, 20, 6); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(14, 13.5, Math.max(0, bw * frac - 4), 6);
  }
  ctx.strokeStyle = '#f3e5c3'; ctx.lineWidth = 1.5; rr(ctx, 12, 12, bw, 20, 6); ctx.stroke();
  text(ctx, `❤ ${run.hp}/${run.maxHp}`, 12 + bw / 2, 23, 14, '#fff8e6', true, 'center');
  if (W > 700) text(ctx, `✉ Kantong: ${run.deck.length} kartu`, 24 + bw, 23, 14, '#f3e5c3', true);
  text(ctx, ACTS[run.act].name, W / 2, 23, W > 700 ? 15 : 11, '#f7c873', true, 'center');
  // relics as little gems
  let rx = W - 16;
  for (let i = run.relics.length - 1; i >= 0; i--) {
    const r = RELIC_BY_ID[run.relics[i]];
    const rg = ctx.createRadialGradient(rx - 17, 17, 1, rx - 13, 22, 14);
    rg.addColorStop(0, '#fff3c4'); rg.addColorStop(1, '#c9a44e');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(rx - 13, 22, 13, 0, 7); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
    text(ctx, r.icon, rx - 13, 23, 14, INK, true, 'center');
    rx -= 32;
  }
  if (!run.relics.length) text(ctx, 'relic: —', W - 16, 23, 12, '#c9b48a', false, 'right');
}

function drawMiniMapStrip(view, run, y) {
  const { ctx, W } = view;
  const map = run.map;
  const total = map.rows.length + 1;
  const x0 = W * 0.3, x1 = W * 0.98;
  panel3d(ctx, x0 - 118, y - 15, x1 - x0 + 126, 30, 9, 'rgba(58,40,24,0.92)', 'rgba(36,23,8,0.92)');
  ctx.strokeStyle = '#c98d4e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
  ctx.strokeStyle = 'rgba(243,229,195,0.7)'; ctx.lineWidth = 1.4; ctx.setLineDash([5, 5]);
  ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); ctx.setLineDash([]);
  for (let i = 0; i < total; i++) {
    const x = x0 + (x1 - x0) * (i / (total - 1));
    const isBoss = i === total - 1;
    const cur = run.pos && run.pos.row === i;
    const done = run.pos && run.pos.row > i;
    // tiny gate: two posts + roof
    const gw = isBoss ? 16 : 11, gh = isBoss ? 15 : 11;
    ctx.fillStyle = 'rgba(43,29,18,0.3)';
    ctx.beginPath(); ctx.ellipse(x, y + gh / 2 + 2, gw * 0.7, 2.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = isBoss ? RED : cur ? '#e0a83a' : done ? '#3d7a3a' : '#f3e5c3';
    ctx.fillRect(x - gw / 2, y - gh / 2, 3, gh); ctx.fillRect(x + gw / 2 - 3, y - gh / 2, 3, gh);
    ctx.beginPath(); ctx.moveTo(x - gw / 2 - 2, y - gh / 2); ctx.lineTo(x, y - gh / 2 - 5); ctx.lineTo(x + gw / 2 + 2, y - gh / 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
    if (isBoss) text(ctx, '👑', x, y - gh / 2 - 9, 10, INK, true, 'center');
  }
  text(ctx, 'jalan ke BOSS →', x0 - 8, y, 11, '#f7c873', true, 'right');
}

// Enemy placement: big figures standing on the road, feet low enough that
// heads + intent badges clear the top HUD, plates clear the hand fan.
function enemySlot(view, i, n, boss) {
  const { W, H } = view;
  const port = view.portrait();
  const k = clamp(H / 480, 0.72, 1.3); // scale figures with frame height
  let slots;
  if (port) {
    slots = boss ? [{ fx: 0.56, fy: 0.545, s: 1.8 }]
      : n === 1 ? [{ fx: 0.58, fy: 0.535, s: 1.55 }]
      : n === 2 ? [{ fx: 0.56, fy: 0.55, s: 1.3 }, { fx: 0.84, fy: 0.46, s: 1.15 }]
      : [{ fx: 0.34, fy: 0.55, s: 1.34 }, { fx: 0.60, fy: 0.475, s: 1.22 }, { fx: 0.84, fy: 0.545, s: 1.3 }];
  } else {
    slots = boss ? [{ fx: 0.70, fy: 0.565, s: 1.72 }]
      : n === 1 ? [{ fx: 0.66, fy: 0.545, s: 1.5 }]
      : n === 2 ? [{ fx: 0.65, fy: 0.535, s: 1.5 }, { fx: 0.855, fy: 0.505, s: 1.32 }]
      : [{ fx: 0.575, fy: 0.55, s: 1.42 }, { fx: 0.715, fy: 0.50, s: 1.3 }, { fx: 0.855, fy: 0.545, s: 1.38 }];
  }
  const sl = slots[Math.min(i, slots.length - 1)];
  return { x: W * sl.fx, y: H * sl.fy, scale: sl.s * k, p: sl.fy };
}

// Big intent badge: attack intents get a pulsing red badge with crossed
// swords and a huge damage number; others a bold colored pill.
function intentBadge(ctx, x, y, intent, cut = 0) {
  const isAtk = intent.k === 'atk';
  const color = intentColor(intent);
  const pulse = isAtk ? 1 + 0.05 * Math.sin(NOW * 4.2 + x * 0.01) : 1;
  const bob = 1.6 * Math.sin(NOW * 2.6 + x * 0.01);
  const by = y + bob;
  ctx.save();
  ctx.translate(x, by); ctx.scale(pulse, pulse);
  ctx.shadowColor = isAtk ? 'rgba(224,72,58,0.65)' : 'rgba(43,29,18,0.45)';
  ctx.shadowBlur = isAtk ? 14 : 7; ctx.shadowOffsetY = 3;
  if (isAtk) {
    const dmg = intent.hits ? `${intent.n}×${intent.hits}` : `${intent.n}`;
    ctx.font = '700 27px Georgia, serif';
    const tw = 34 + ctx.measureText(dmg).width + (cut > 0 ? 34 : 10);
    const bh = 40;
    const g = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
    g.addColorStop(0, '#f0705f'); g.addColorStop(0.5, '#d63a2a'); g.addColorStop(1, '#8a1f14');
    ctx.fillStyle = g; rr(ctx, -tw / 2, -bh / 2, tw, bh, 11); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.30)';
    ctx.beginPath(); ctx.ellipse(0, -bh / 2 + 7, tw * 0.38, 5.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#8a1f14';
    ctx.beginPath(); ctx.moveTo(-7, bh / 2 - 2); ctx.lineTo(7, bh / 2 - 2); ctx.lineTo(0, bh / 2 + 10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.4; rr(ctx, -tw / 2, -bh / 2, tw, bh, 11); ctx.stroke();
    // crossed swords glyph
    ctx.strokeStyle = '#fff8e6'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    const sx2 = -tw / 2 + 17;
    ctx.beginPath(); ctx.moveTo(sx2 - 6, 7); ctx.lineTo(sx2 + 6, -7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx2 + 6, 7); ctx.lineTo(sx2 - 6, -7); ctx.stroke();
    ctx.fillStyle = '#fff8e6';
    ctx.beginPath(); ctx.arc(sx2 - 7.5, 8.5, 2, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(sx2 + 7.5, 8.5, 2, 0, 7); ctx.fill();
    text(ctx, dmg, sx2 + 14, 1, 27, '#fff8e6', true, 'left');
    if (cut > 0) text(ctx, `−${cut}`, tw / 2 - 6, 1, 15, '#ffd9a0', true, 'right');
  } else {
    const label = intentText(intent);
    ctx.font = '700 19px Georgia, serif';
    const tw = ctx.measureText(label).width + 30;
    const bh = 34;
    const base = color.startsWith('#') ? color : '#9a6ad4';
    const g = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
    g.addColorStop(0, shade(base, 1.35)); g.addColorStop(1, shade(base, 0.7));
    ctx.fillStyle = g; rr(ctx, -tw / 2, -bh / 2, tw, bh, 10); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.ellipse(0, -bh / 2 + 6, tw * 0.36, 4.6, 0, 0, 7); ctx.fill();
    ctx.fillStyle = shade(base, 0.85);
    ctx.beginPath(); ctx.moveTo(-6, bh / 2 - 2); ctx.lineTo(6, bh / 2 - 2); ctx.lineTo(0, bh / 2 + 9); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.2; rr(ctx, -tw / 2, -bh / 2, tw, bh, 10); ctx.stroke();
    text(ctx, label, 0, 1, 19, '#fff8e6', true, 'center');
  }
  ctx.restore();
}

// ---------- combat screen ----------
export function drawCombat(view, run, ui) {
  NOW = view.t;
  const { ctx, W, H } = view;
  const port = view.portrait();
  const c = run.combat;
  ctx.save();
  // screen shake on big hits
  const shakeAge = view.t - view.shakeAt;
  if (view.shake > 0 && shakeAge < 0.45) {
    const amp = view.shake * (1 - shakeAge / 0.45);
    ctx.translate(Math.sin(view.t * 95) * amp, Math.cos(view.t * 83) * amp * 0.6);
  }
  drawScene(view, port ? 0.30 : 0.40);
  drawTopStrip(view, run);
  drawMiniMapStrip(view, run, 58);

  // courier: foreground hero, lunges on attack
  const lungeP = clamp((view.t - view.lungeAt) / 0.42, 0, 1);
  const lunge = view.lungeAt > 0 ? Math.sin(lungeP * Math.PI) * (port ? 26 : 48) : 0;
  const cx = (port ? W * 0.145 : W * 0.115) + lunge;
  const cy = port ? H * 0.545 : H * 0.665;
  const cs = (port ? 1.12 : 1.62) * clamp(H / 480, 0.72, 1.3);
  drawCourier(ctx, cx, cy, cs * (1 + 0.04 * Math.sin(lungeP * Math.PI)));
  view.courierRect = { x: cx, y: cy, scale: cs };
  // courier nameplate
  {
    const pw2 = 118;
    panel3d(ctx, cx - pw2 / 2, cy + 8, pw2, 24, 7, 'rgba(30,64,98,0.95)', 'rgba(16,36,58,0.95)');
    text(ctx, `JURU POS ❤${run.hp}`, cx, cy + 20.5, 12.5, '#fff3c4', true, 'center');
  }
  let sy = cy + 44;
  const statusX = port ? W * 0.145 : W * 0.115;
  if (c.block > 0) { textOut(ctx, `🛡 Blok ${c.block}`, statusX, sy, 16, '#9fd0f5'); sy += 22; }
  if (c.strength > 0) { textOut(ctx, `⬆ Serangan +${c.strength}`, statusX, sy, 14, '#ffb59d'); sy += 20; }
  if (c.sick > 0) textOut(ctx, `☠ Sakit ${c.sick}`, statusX, sy, 14, '#cde6a8');
  if (c.weak > 0) textOut(ctx, `🌫 Lemah ${c.weak}`, statusX, sy + 20, 14, '#d5c2f5');

  // enemies on depth rows (far first so near overlaps correctly)
  const alive = c.enemies;
  const placed = alive.map((e, i) => ({ e, i, slot: enemySlot(view, i, alive.length, e.boss) }));
  view.enemyRects = placed.map(({ slot }) => ({ x: slot.x, y: slot.y, scale: slot.scale }));
  const drawOrder = [...placed].sort((a, b) => a.slot.p - b.slot.p);
  for (const { e, i, slot } of drawOrder) {
    const { x, y, scale: es } = slot;
    const hitAge = view.hitAt.has(e) ? view.t - view.hitAt.get(e) : 9;
    const flash = hitAge < 0.16 ? 1 - hitAge / 0.16 : 0;
    const shake = hitAge < 0.3 ? 1 - hitAge / 0.3 : 0;
    drawEnemyArt(ctx, e.art, x, y, es, { flash, shake });
    // intent badge floats just above the head (figure top ≈ 112 units up)
    const headTop = y - 112 * es;
    intentBadge(ctx, x, headTop - 16, e.intent, e.intentCut || 0);
    if (ui.targeting !== null && ui.targeting !== undefined) {
      ctx.strokeStyle = '#e0a83a'; ctx.lineWidth = 3.4; ctx.setLineDash([7, 5]);
      rr(ctx, x - 62 * es, y - 124 * es, 124 * es, 130 * es, 12); ctx.stroke(); ctx.setLineDash([]);
    }
    view.hit(x - 62 * es, y - 124 * es, 124 * es, 130 * es, 'enemy', i);
  }
  // nameplates at the feet, drawn as an overlay pass after the hand fan
  const plates = placed.map(({ e, slot }) => ({ e, slot }));

  // flying card + light trail
  if (view.flight) {
    const f = view.flight;
    const p = clamp((view.t - f.t0) / f.dur, 0, 1.3);
    const bez = (q) => {
      const mx = (f.x0 + f.x1) / 2, my = Math.min(f.y0, f.y1) - (port ? 90 : 130);
      const a = (1 - q) * (1 - q), b = 2 * (1 - q) * q, d = q * q;
      return [a * f.x0 + b * mx + d * f.x1, a * f.y0 + b * my + d * f.y1];
    };
    if (p <= 1) {
      for (let k = 7; k >= 1; k--) {
        const [tx, ty] = bez(Math.max(0, p - k * 0.045));
        ctx.fillStyle = `rgba(247,200,115,${0.30 - k * 0.035})`;
        ctx.beginPath(); ctx.arc(tx, ty, 12 - k, 0, 7); ctx.fill();
      }
      const [fx, fy] = bez(p);
      const [nx2, ny2] = bez(Math.min(1, p + 0.03));
      const ang = Math.atan2(ny2 - fy, nx2 - fx);
      const fw = (port ? 54 : 80) * (1 - p * 0.25);
      drawCard3d(ctx, f.copy, fx, fy, fw, fw * 1.34, { rot: ang * 0.25 + p * 0.5, lift: 10 });
    } else {
      const rp = (p - 1) / 0.3;
      ctx.strokeStyle = `rgba(247,200,115,${0.8 * (1 - rp)})`; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(f.x1, f.y1, 14 + rp * 46, 0, 7); ctx.stroke();
      ctx.strokeStyle = `rgba(255,243,196,${0.6 * (1 - rp)})`;
      ctx.beginPath(); ctx.arc(f.x1, f.y1, 8 + rp * 30, 0, 7); ctx.stroke();
    }
  }

  // floaters with pop + rise
  for (const f of c.floaters) {
    let fx, fy;
    if (f.target === 'player') { fx = cx + 10; fy = cy - 84 * cs; }
    else {
      const i = alive.indexOf(f.target);
      const slot = placed[Math.max(0, i)] ? placed[Math.max(0, i)].slot : { x: W * 0.66, y: H * 0.5, scale: 1 };
      fx = slot.x; fy = slot.y - 56 * slot.scale;
    }
    let age;
    if (view.staged) age = 0.16;
    else {
      if (!view.floaterSeen.has(f)) view.floaterSeen.set(f, view.t);
      age = view.t - view.floaterSeen.get(f);
    }
    const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.75 : age < 0.32 ? 1.35 - ((age - 0.12) / 0.2) * 0.35 : 1;
    const rise = Math.min(30, age * 55);
    const col = f.kind === 'hurt' ? '#ff7a68' : f.kind === 'block' ? '#9fd0f5' : '#ffe9a8';
    textOut(ctx, f.text, fx + (f.dx || 0), fy + (f.dy || 0) - rise, Math.round(25 * pop), col, 'center', 5);
  }

  // combo meter: big pill with stamp pips; when RANTAI POS fires, a glowing
  // banner stamps across the upper center so the combo reads instantly.
  const th = comboThreshold(run);
  const comboLabel = `Giliran ${c.turn} · RANTAI POS ${Math.min(c.playedThisTurn, th)}/${th}`;
  ctx.font = '700 16px Georgia, serif';
  const cw2 = ctx.measureText(comboLabel).width + 30 + th * 17;
  panel3d(ctx, W / 2 - cw2 / 2, 76, cw2, 32, 10, c.comboFired ? 'rgba(122,84,16,0.97)' : 'rgba(74,52,33,0.95)', c.comboFired ? 'rgba(74,48,8,0.97)' : 'rgba(36,23,8,0.95)');
  text(ctx, comboLabel, W / 2 - th * 8.5, 93, 16, c.comboFired ? '#ffe9a8' : '#f7c873', true, 'center');
  for (let i = 0; i < th; i++) { // stamp pips fill as cards chain
    const px2 = W / 2 + cw2 / 2 - 16 - (th - 1 - i) * 17;
    const on = i < Math.min(c.playedThisTurn, th);
    ctx.fillStyle = on ? RED : 'rgba(243,229,195,0.22)';
    ctx.beginPath(); ctx.arc(px2, 92, 6.4, 0, 7); ctx.fill();
    ctx.strokeStyle = on ? '#7e2318' : 'rgba(243,229,195,0.4)'; ctx.lineWidth = 1.4; ctx.stroke();
    if (on) text(ctx, '✉', px2, 92.5, 7.5, '#fff8e6', true, 'center');
  }
  if (c.comboFired) {
    const bp = 1 + 0.03 * Math.sin(NOW * 5);
    ctx.save(); ctx.translate(W / 2, 128); ctx.scale(bp, bp);
    ctx.shadowColor = 'rgba(247,200,115,0.9)'; ctx.shadowBlur = 18;
    const bg3 = ctx.createLinearGradient(0, -17, 0, 17);
    bg3.addColorStop(0, '#f7d774'); bg3.addColorStop(1, '#c9922a');
    ctx.fillStyle = bg3; rr(ctx, -168, -17, 336, 34, 9); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = INK; ctx.lineWidth = 2.4; rr(ctx, -168, -17, 336, 34, 9); ctx.stroke();
    text(ctx, '★ RANTAI POS AKTIF! +1 KARTU ★', 0, 1, 19, '#4a2c08', true, 'center');
    ctx.restore();
  } else if (c.log.length) textOut(ctx, c.log[c.log.length - 1], W / 2, 122, 14, '#ffb59d');

  // hand fan geometry
  const hand = c.hand;
  const n = Math.max(1, hand.length);
  const cardW = port ? Math.min(88, (W - 16) / n * 1.12) : Math.min(128, (W * 0.64) / n * 1.16);
  const cardH = cardW * 1.34;
  const step = cardW * 0.86;
  const totalW = cardW + (n - 1) * step;
  const centerX = port ? W / 2 : W * 0.505;
  const baseCy = H - cardH / 2 - (port ? 16 : 16);
  const mid = (n - 1) / 2;
  view.cardRects = [];
  const order = hand.map((_, i) => i).sort((a, b) => Math.abs(b - mid) - Math.abs(a - mid));
  // hover/selected can point past the hand after a card is played (the hand
  // shrinks under a stale index) — clamp it, or hand[active] is undefined
  // and the whole frame throws.
  const activeRaw = (ui.hover >= 0 ? ui.hover : ui.selected);
  const active = activeRaw >= 0 && activeRaw < hand.length ? activeRaw : -1;
  const drawList = order.filter((i) => i !== active).concat(active >= 0 ? [active] : []);
  for (const i of drawList) {
    const copy = hand[i];
    if (!copy) continue;
    const d = i - mid;
    const isActive = i === active;
    const cxCard = centerX - totalW / 2 + cardW / 2 + i * step;
    const cyCard = baseCy + Math.pow(Math.abs(d), 1.7) * (port ? 4 : 6);
    const scaleC = (1 - Math.abs(d) * 0.028) * (isActive ? 1.13 : 1);
    const rot = d * (port ? 0.06 : 0.085) * (isActive ? 0.2 : 1);
    const affordable = cardView(copy).cost <= c.energy;
    const tiltY = isActive ? clamp((view.px - cxCard) / cardW, -1, 1) : 0;
    const tiltX = isActive ? clamp((view.py - cyCard) / cardH, -1, 1) : 0;
    const rect = drawCard3d(ctx, copy, cxCard, cyCard, cardW * scaleC, cardH * scaleC, {
      rot, tiltY, tiltX, lift: isActive ? 30 : 0, dim: !affordable, affordable,
    });
    view.cardRects[i] = rect;
    // number pill
    ctx.fillStyle = 'rgba(43,29,18,0.85)';
    ctx.beginPath(); ctx.arc(cxCard, rect.y - 4, 9, 0, 7); ctx.fill();
    text(ctx, `${i + 1}`, cxCard, rect.y - 3, 11, '#f7c873', true, 'center');
    view.hit(rect.x, rect.y, rect.w, rect.h, 'card', i);
  }

  // enemy nameplates (overlay pass: name, HP bar, status badges at the feet)
  for (const { e, slot } of plates) {
    const x = slot.x, top = slot.y + 4;
    const nameS = e.name + (e.phase === 2 ? ' — FASE 2' : '');
    let badges = '';
    if (e.block > 0) badges += `🛡${e.block} `;
    if (e.mark > 0) badges += `✉Tercap ${e.mark} `;
    if (e.weak > 0) badges += `🌫${e.weak} `;
    if (e.strength > 0) badges += `⬆+${e.strength}`;
    badges = badges.trim();
    const nameSize = e.boss ? 17 : 14.5;
    ctx.font = `700 ${nameSize}px Georgia, serif`;
    const nameW = ctx.measureText(nameS).width;
    ctx.font = '700 13px Georgia, serif';
    const badgeW = badges ? ctx.measureText(badges).width + 14 : 0;
    const hw = Math.min(e.boss ? 216 : 172, W * 0.44);
    const pw = Math.min(Math.max(hw, nameW + badgeW) + 20, W * 0.48);
    const px3 = clamp(x, pw / 2 + 4, W - pw / 2 - 4);
    panel3d(ctx, px3 - pw / 2, top, pw, 44, 9, 'rgba(58,40,24,0.95)', 'rgba(36,23,8,0.95)');
    text(ctx, nameS, px3 - pw / 2 + 10, top + 13, nameSize, '#fff3c4', true, 'left');
    if (badges) text(ctx, badges, px3 + pw / 2 - 10, top + 13, 13, '#ffd9a0', true, 'right');
    ctx.fillStyle = '#3a1a14'; rr(ctx, px3 - hw / 2, top + 23, hw, 15, 5); ctx.fill();
    const efrac = Math.max(0, e.hp / e.maxHp);
    if (efrac > 0) {
      const hg = ctx.createLinearGradient(0, top + 23, 0, top + 38);
      hg.addColorStop(0, '#f0705f'); hg.addColorStop(1, '#a02c20');
      ctx.fillStyle = hg; rr(ctx, px3 - hw / 2, top + 23, hw * efrac, 15, 5); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(px3 - hw / 2 + 2, top + 24.5, Math.max(0, hw * efrac - 4), 5);
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 1.4; rr(ctx, px3 - hw / 2, top + 23, hw, 15, 5); ctx.stroke();
    text(ctx, `${Math.max(0, e.hp)}/${e.maxHp}`, px3, top + 31, 12, '#fff8e6', true, 'center');
  }

  // energy orb: glowing stamp sphere with rotating ring
  const ex = port ? 48 : 66, ey = port ? baseCy - cardH / 2 - 58 : H - 122;
  const orbR = port ? 33 : 41;
  const pulse = 1 + 0.03 * Math.sin(NOW * 3);
  ctx.save();
  ctx.shadowColor = 'rgba(247,200,115,0.85)'; ctx.shadowBlur = 22 * pulse;
  const og = ctx.createRadialGradient(ex - orbR * 0.35, ey - orbR * 0.4, 2, ex, ey, orbR * pulse);
  og.addColorStop(0, '#ffeeb8'); og.addColorStop(0.5, '#e8b44a'); og.addColorStop(1, '#9a6a14');
  ctx.fillStyle = og; ctx.beginPath(); ctx.arc(ex, ey, orbR * pulse, 0, 7); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(ex, ey, orbR * pulse, 0, 7); ctx.stroke();
  ctx.save();
  ctx.translate(ex, ey); ctx.rotate(NOW * 0.7);
  ctx.strokeStyle = 'rgba(255,243,196,0.85)'; ctx.lineWidth = 2.4; ctx.setLineDash([7, 6]);
  ctx.beginPath(); ctx.arc(0, 0, orbR * 0.8, 0, 7); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath(); ctx.ellipse(ex - orbR * 0.34, ey - orbR * 0.42, orbR * 0.2, orbR * 0.11, -0.6, 0, 7); ctx.fill();
  text(ctx, `${c.energy}`, ex, ey - 3, 30, INK, true, 'center');
  text(ctx, 'energi', ex, ey + 18, 11, INK, true, 'center');
  textOut(ctx, `⚡ ${c.energy}/3`, ex, ey - orbR - 16, 15, '#ffe9a8');
  // energy pips
  for (let i = 0; i < Math.min(6, Math.max(3, c.energy)); i++) {
    ctx.fillStyle = i < c.energy ? '#f7c873' : 'rgba(43,29,18,0.45)';
    ctx.beginPath(); ctx.arc(ex - 25 + i * 10, ey + orbR + 12, 3.6, 0, 7); ctx.fill();
  }

  // deck / discard counters as little 3D stacks
  const stack = (x, y, label, count, color) => {
    for (let k = 2; k >= 0; k--) {
      ctx.fillStyle = shade(color, 0.75 + k * 0.12);
      rr(ctx, x - 11 + k * 2, y - 15 - k * 2, 22, 30, 3); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
    }
    textOut(ctx, `${label} ${count}`, x + 18, y, 13, '#fff3c4', 'left');
  };
  if (port) {
    stack(96, ey - 6, 'Deck', c.drawPile.length, '#2e5f8a');
    stack(96, ey + 30, 'Buang', c.discard.length, '#6e6259');
  } else {
    stack(ex - 34, H - 30, 'Deck', c.drawPile.length, '#2e5f8a');
    stack(ex - 34, H - 62, 'Buang', c.discard.length, '#6e6259');
  }

  // end turn button
  const bw2 = port ? 118 : 150, bh2 = 52;
  const bx = W - bw2 - 14, by = port ? baseCy - cardH / 2 - bh2 - 12 : H - bh2 - 12;
  button3d(ctx, bx, by, bw2, bh2, shade(RED, 1.35), shade(RED, 0.7), 11);
  text(ctx, 'AKHIRI', bx + bw2 / 2, by + 17, 16, '#fff8e6', true, 'center');
  text(ctx, 'GILIRAN ⏎', bx + bw2 / 2, by + 36, 16, '#fff8e6', true, 'center');
  view.hit(bx, by, bw2, bh2, 'endturn', null);
  if (ui.targeting !== null && ui.targeting !== undefined)
    textOut(ctx, 'Pilih musuh sasaran (klik musuh, atau klik kartu lagi)', W * 0.5, baseCy - cardH / 2 - 26, 14, '#ffb59d');
  ctx.restore();
}

// ---------- map screen: receding postal road with 3D gates ----------
function drawGate(ctx, x, y, s, info, state) {
  // state: 'boss' | 'here' | 'done' | 'legal' | 'locked'
  const w = 36 * s, h = 42 * s, dep = 7 * s;
  ctx.fillStyle = 'rgba(43,29,18,0.3)';
  ctx.beginPath(); ctx.ellipse(x + dep * 0.4, y + h * 0.52, w * 0.75, 5 * s, 0, 0, 7); ctx.fill();
  const postC = state === 'boss' ? '#7e2318' : '#6b4423';
  // side faces (depth)
  ctx.fillStyle = shade(postC, 0.65);
  ctx.fillRect(x + w / 2 - 4 * s, y - h / 2 + dep * 0.5, dep, h - dep * 0.5);
  // posts
  ctx.fillStyle = postC;
  ctx.fillRect(x - w / 2, y - h / 2, 5 * s, h);
  ctx.fillRect(x + w / 2 - 5 * s, y - h / 2, 5 * s, h);
  ctx.fillStyle = 'rgba(255,230,180,0.35)';
  ctx.fillRect(x - w / 2, y - h / 2, 1.8 * s, h);
  // roof: top face + front band
  const roofC = state === 'boss' ? RED : state === 'here' ? '#e0a83a' : state === 'done' ? '#3d7a3a' : '#8a5a2e';
  ctx.fillStyle = shade(roofC, 1.25);
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 4 * s, y - h / 2); ctx.lineTo(x - w / 2 - 4 * s + dep, y - h / 2 - dep * 0.7);
  ctx.lineTo(x + w / 2 + 4 * s + dep, y - h / 2 - dep * 0.7); ctx.lineTo(x + w / 2 + 4 * s, y - h / 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = roofC;
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 4 * s, y - h / 2); ctx.lineTo(x, y - h / 2 - 9 * s); ctx.lineTo(x + w / 2 + 4 * s, y - h / 2);
  ctx.lineTo(x + w / 2 + 4 * s, y - h / 2 + 5 * s); ctx.lineTo(x - w / 2 - 4 * s, y - h / 2 + 5 * s);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
  // hanging sign with the node icon
  const sw = w * 0.72, sh = h * 0.44;
  const sg = ctx.createLinearGradient(0, y - sh / 2, 0, y + sh / 2);
  sg.addColorStop(0, state === 'legal' ? '#fff3c4' : '#f3e5c3'); sg.addColorStop(1, '#d9bd7e');
  ctx.fillStyle = sg; rr(ctx, x - sw / 2, y - sh / 2 + 2 * s, sw, sh, 3 * s); ctx.fill();
  ctx.strokeStyle = state === 'legal' ? RED : INK; ctx.lineWidth = state === 'legal' ? 2.6 : 1.4;
  rr(ctx, x - sw / 2, y - sh / 2 + 2 * s, sw, sh, 3 * s); ctx.stroke();
  text(ctx, info.icon, x, y + 3 * s, Math.max(10, 17 * s), INK, true, 'center');
  if (state === 'legal') {
    const pulse = 0.5 + 0.5 * Math.sin(NOW * 4);
    ctx.strokeStyle = `rgba(224,168,58,${0.45 + pulse * 0.4})`; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(x, y + h * 0.52, w * (0.8 + pulse * 0.12), 6 * s, 0, 0, 7); ctx.stroke();
  }
  if (state === 'here') {
    // courier marker bobbing on the gate
    const bobY = y - h / 2 - 16 * s + Math.sin(NOW * 3.2) * 2;
    ctx.fillStyle = '#2e5f8a'; ctx.beginPath(); ctx.arc(x, bobY, 7 * s, 0, 7); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
    text(ctx, '✉', x, bobY + 1, 9 * s, '#fff8e6', true, 'center');
  }
}

export function drawMap(view, run, ui) {
  NOW = view.t;
  const { ctx, W, H } = view;
  const port = view.portrait();
  drawScene(view, port ? 0.16 : 0.24);
  // soften the scenery so the gate road reads first
  ctx.fillStyle = 'rgba(243,229,195,0.30)';
  ctx.fillRect(0, H * (port ? 0.16 : 0.24), W, H);
  drawTopStrip(view, run);
  text3d(ctx, port ? `PETA — ${ACTS[run.act].name}` : `PETA JALAN RAYA POS — ${ACTS[run.act].name}`,
    W / 2, 72, port ? 17 : 21, '#ffe9a8', '#c9922a', 3);
  const map = run.map;
  const rows = map.rows.length;
  // perspective layout: progress recedes, scale shrinks, road meanders
  const pos = (row, col, count) => {
    const prog = row / rows;
    const s = 1.08 - 0.5 * prog;
    const off = (col - (count - 1) / 2);
    if (port) {
      return {
        x: W / 2 + off * W * 0.30 * s + Math.sin(row * 1.25) * W * 0.045,
        y: H * 0.845 - H * 0.665 * prog,
        s,
      };
    }
    return {
      x: W * 0.075 + W * 0.855 * prog + off * 10,
      y: H * 0.62 - H * 0.32 * prog + off * H * 0.155 * s,
      s,
    };
  };
  const legal = reachableNodes(map, run.pos);
  const isLegal = (r, c) => legal.some((d) => d.row === r && d.col === c);
  const nodePos = (r, c) => r === rows ? pos(rows, 0, 1) : pos(r, c, map.rows[r].length);
  // road ribbons (tapered quads between connected gates)
  const ribbon = (a, b, color, wMul, alpha) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const wa = 10 * a.s * wMul, wb = 10 * b.s * wMul;
    ctx.fillStyle = color; ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(a.x + nx * wa, a.y + ny * wa); ctx.lineTo(b.x + nx * wb, b.y + ny * wb);
    ctx.lineTo(b.x - nx * wb, b.y - ny * wb); ctx.lineTo(a.x - nx * wa, a.y - ny * wa);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  };
  const edges = [];
  map.rows.forEach((rowArr, r) => {
    rowArr.forEach((node, c) => {
      const a = pos(r, c, rowArr.length);
      if (r < rows - 1) for (const nc of node.next) edges.push([a, pos(r + 1, nc, map.rows[r + 1].length), isLegal(r + 1, nc) && run.pos && run.pos.row === r && run.pos.col === c]);
      else edges.push([a, pos(rows, 0, 1), isLegal(rows, 0) && run.pos && run.pos.row === r && run.pos.col === c]);
    });
  });
  for (const [a, b] of edges) ribbon(a, b, '#a8743a', 1, 0.55);
  for (const [a, b, hot] of edges) if (hot) ribbon(a, b, '#f7c873', 0.55, 0.9);
  // taken path
  ctx.strokeStyle = RED; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  for (let i = 1; i < run.path.length; i++) {
    const a = nodePos(run.path[i - 1].row, run.path[i - 1].col);
    const b = nodePos(run.path[i].row, run.path[i].col);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // gates far-to-near so nearer overlaps correctly
  const all = [];
  map.rows.forEach((rowArr, r) => rowArr.forEach((node, c) => all.push({ node, r, c, p: pos(r, c, rowArr.length) })));
  all.push({ node: map.boss, r: rows, c: 0, p: pos(rows, 0, 1) });
  all.sort((a, b) => a.p.s - b.p.s);
  for (const { node, r, c, p } of all) {
    const info = NODE_INFO[node.kind];
    const legalHere = isLegal(r, c);
    const here = run.pos && run.pos.row === r && run.pos.col === c;
    const state = node.kind === 'boss' ? 'boss' : here ? 'here' : node.done ? 'done' : legalHere ? 'legal' : 'locked';
    const gs = p.s * (node.kind === 'boss' ? 1.35 : 1) * (port ? 0.9 : 1);
    drawGate(ctx, p.x, p.y, gs, info, state);
    textOut(ctx, info.label, p.x, p.y + 30 * gs + 8, Math.max(9, 11.5 * gs), '#fff3c4');
    if (legalHere) view.hit(p.x - 30 * gs, p.y - 30 * gs, 60 * gs, 74 * gs, 'node', { row: r, col: c });
  }
  // bottom message bar
  panel3d(ctx, W / 2 - Math.min(430, W * 0.46), H - 56, Math.min(860, W * 0.92), 46, 10, 'rgba(74,52,33,0.95)', 'rgba(36,23,8,0.95)');
  text(ctx, run.message, W / 2, H - 40, port ? 13 : 15, '#f7c873', true, 'center');
  text(ctx, 'Klik gerbang pos yang bercahaya untuk berjalan. Boss di ujung mengakhiri ruas ini.', W / 2, H - 21, port ? 10 : 12, '#f3e5c3', false, 'center');
}

// ---------- other screens ----------
function panel(view, title, subtitle) {
  const { ctx, W, H } = view;
  drawScene(view, 0.3);
  drawTopStrip(view, view.runRef);
  const og = ctx.createLinearGradient(0, 44, 0, H);
  og.addColorStop(0, 'rgba(43,29,18,0.42)'); og.addColorStop(1, 'rgba(43,29,18,0.68)');
  ctx.fillStyle = og; ctx.fillRect(0, 44, W, H - 44);
  text3d(ctx, title, W / 2, 84, 30, '#ffe9a8', '#c9922a', 3);
  if (subtitle) textOut(ctx, subtitle, W / 2, 116, 15, '#f3e5c3');
}

export function drawTitle(view, run) {
  NOW = view.t;
  const { ctx, W, H } = view;
  drawScene(view, 0.42);
  drawCourier(ctx, W * 0.15, H * 0.8, 1.45 * clamp(H / 460, 0.8, 1.25));
  drawEnemyArt(ctx, 'boss-mandor', W * 0.86, H * 0.76, 1.5 * clamp(H / 460, 0.8, 1.25));
  text3d(ctx, 'JURU POS', W / 2, H * 0.19, 66, '#fff3c4', '#c9922a', 5);
  text3d(ctx, 'JALAN RAYA POS', W / 2, H * 0.19 + 54, 30, '#ff9d8a', '#7e2318', 3);
  const counts = '36 Kartu · 4 Jenis · 11 Musuh · 3 Boss · 12 Relic · 3 Ruas Pos';
  ctx.font = '700 17px Georgia, serif';
  const cw3 = ctx.measureText(counts).width + 34;
  panel3d(ctx, W / 2 - cw3 / 2, H * 0.19 + 76, cw3, 32, 9, 'rgba(74,52,33,0.95)', 'rgba(36,23,8,0.95)');
  text(ctx, counts, W / 2, H * 0.19 + 93, 17, '#f7c873', true, 'center');
  const bw3 = Math.min(640, W * 0.84);
  panel3d(ctx, W / 2 - bw3 / 2, H * 0.19 + 120, bw3, 52, 10, 'rgba(250,240,210,0.95)', 'rgba(226,203,150,0.95)');
  wrap(ctx, 'Antar 40 surat dari Anyer ke Panarukan. Susun kantong suratmu, baca niat musuh, dan tembus tiga ruas pos sebelum jalan menelanmu.',
    W / 2 - bw3 / 2 + 18, H * 0.19 + 136, bw3 - 36, 15, '#4a3421', 21);
  const bw = 260, bh = 58, bx = W / 2 - bw / 2, by = H * 0.68;
  button3d(ctx, bx, by, bw, bh, shade(RED, 1.35), shade(RED, 0.7), 12);
  text(ctx, 'MULAI PERJALANAN', W / 2, by + bh / 2, 20, '#fff8e6', true, 'center');
  view.hit(bx, by, bw, bh, 'start', null);
  textOut(ctx, 'Klik kartu / tombol 1–5 untuk memainkan · Space akhiri giliran · sentuh didukung', W / 2, by + bh + 26, 13, '#fff3c4');
}

export function drawDraft(view, run) {
  NOW = view.t;
  const { ctx, W, H } = view;
  view.runRef = run;
  panel(view, 'MENANG! PILIH 1 SURAT', `Kantong suratmu kini ${run.deck.length} kartu. Ambil satu, atau lewati.`);
  const opts = run.draft || [];
  const cw = Math.min(190, (W - 80) / Math.max(1, opts.length));
  const ch = cw * 1.34;
  const y = Math.min(H - ch - 70, 150);
  const n = opts.length;
  const order = opts.map((_, i) => i).sort((a, b) => Math.abs(b - (n - 1) / 2) - Math.abs(a - (n - 1) / 2));
  const drawList = order.filter((i) => i !== view.hoverDraft).concat(view.hoverDraft >= 0 && view.hoverDraft < n ? [view.hoverDraft] : []);
  for (const i of drawList) {
    const d = i - (n - 1) / 2;
    const cx = W / 2 + d * (cw + 16);
    const cy = y + ch / 2 + Math.abs(d) * 7;
    const hov = view.hoverDraft === i;
    const rect = drawCard3d(ctx, opts[i], cx, cy, cw, ch, {
      rot: d * 0.045 * (hov ? 0.2 : 1),
      tiltY: hov ? clamp((view.px - cx) / cw, -1, 1) : 0,
      tiltX: hov ? clamp((view.py - cy) / ch, -1, 1) : 0,
      lift: hov ? 14 : 0,
    });
    view.hit(rect.x, rect.y, rect.w, rect.h, 'draft', i);
  }
  const bw = 180, bx = W / 2 - bw / 2, by = y + ch + 18;
  button3d(ctx, bx, by, bw, 42, '#8a5a2e', '#5d4429', 9);
  text(ctx, 'LEWATI', W / 2, by + 21, 16, '#fff8e6', true, 'center');
  view.hit(bx, by, bw, 42, 'draft', -1);
}

export function drawRest(view, run, ui) {
  NOW = view.t;
  const { ctx, W, H } = view;
  view.runRef = run;
  panel(view, 'POS ISTIRAHAT', 'Pilih satu: beristirahat, buang surat, atau tingkatkan surat.');
  const bw = Math.min(300, W * 0.8), bx = W / 2 - bw / 2;
  const opts = [
    { label: `💤 Istirahat: pulihkan ${Math.round(run.maxHp * 0.4)} HP`, action: 'rest-heal' },
    { label: '🗑 Buang 1 kartu dari kantong', action: 'rest-remove-mode' },
    { label: '⬆ Tingkatkan 1 kartu jadi +', action: 'rest-upgrade-mode' },
  ];
  opts.forEach((o, i) => {
    const y = 150 + i * 62;
    button3d(ctx, bx, y, bw, 50, '#faf0d2', '#e2cb96', 9);
    text(ctx, o.label, W / 2, y + 25, 15, INK, true, 'center');
    view.hit(bx, y, bw, 50, o.action, null);
  });
  if (ui.restMode) {
    textOut(ctx, ui.restMode === 'remove' ? 'Klik kartu yang dibuang:' : 'Klik kartu yang ditingkatkan:', W / 2, 350, 15, '#f7c873');
    const cw = Math.min(96, (W - 40) / run.deck.length);
    const ch = cw * 1.34;
    const x0 = W / 2 - (cw * run.deck.length) / 2;
    run.deck.forEach((copy, i) => {
      drawCard(ctx, copy, x0 + i * cw, 366, cw - 4, ch, {});
      view.hit(x0 + i * cw, 366, cw - 4, ch, ui.restMode === 'remove' ? 'rest-remove' : 'rest-upgrade', i);
    });
  }
}

export function drawChest(view, run) {
  NOW = view.t;
  const { ctx, W } = view;
  view.runRef = run;
  panel(view, 'PETI POS!', run.chest ? 'Kau menemukan relic:' : 'Peti kosong — semua relic sudah kau bawa.');
  if (run.chest) {
    const r = run.chest;
    panel3d(ctx, W / 2 - 170, 150, 340, 150, 12, '#faf0d2', '#e2cb96', '#c9922a');
    const rg = ctx.createRadialGradient(W / 2 - 12, 178, 2, W / 2, 190, 30);
    rg.addColorStop(0, '#fff3c4'); rg.addColorStop(1, '#c9a44e');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(W / 2, 190, 27, 0, 7); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, r.icon, W / 2, 191, 30, INK, true, 'center');
    text(ctx, r.name, W / 2, 232, 22, INK, true, 'center');
    wrap(ctx, r.text, W / 2 - 150, 260, 300, 14, '#4a3421', 18);
  }
  const bw = 220, bx = W / 2 - bw / 2, by = 330;
  button3d(ctx, bx, by, bw, 50, shade(RED, 1.35), shade(RED, 0.7), 10);
  text(ctx, 'AMBIL & LANJUT', W / 2, by + 25, 17, '#fff8e6', true, 'center');
  view.hit(bx, by, bw, 50, 'chest', null);
}

export function drawEvent(view, run) {
  NOW = view.t;
  const { ctx, W } = view;
  view.runRef = run;
  const ev = run.event;
  panel(view, 'PERISTIWA', ev ? ev.title : '');
  if (!ev) return;
  const pw = Math.min(680, W * 0.88);
  panel3d(ctx, W / 2 - pw / 2, 140, pw, 90, 12, '#faf0d2', '#e2cb96');
  wrap(ctx, ev.text, W / 2 - pw / 2 + 20, 162, pw - 40, 15, INK, 20);
  const bw = Math.min(560, W * 0.86), bx = W / 2 - bw / 2;
  [['a', ev.a.label], ['b', ev.b.label]].forEach(([k, label], i) => {
    const y = 252 + i * 62;
    button3d(ctx, bx, y, bw, 50, '#faf0d2', '#e2cb96', 9);
    text(ctx, label, W / 2, y + 25, 14, INK, true, 'center');
    view.hit(bx, y, bw, 50, 'event', k);
  });
}

export function drawEnd(view, run, won) {
  NOW = view.t;
  const { ctx, W, H } = view;
  view.runRef = run;
  drawScene(view, 0.42);
  drawTopStrip(view, run);
  ctx.fillStyle = 'rgba(43,29,18,0.55)'; ctx.fillRect(0, 44, W, H - 44);
  if (won) drawCourier(ctx, W * 0.5, H * 0.66, 1.15 * clamp(H / 460, 0.8, 1.25));
  text3d(ctx, won ? 'SURAT TERAKHIR SAMPAI!' : 'JURU POS TUMBANG', W / 2, 100, 38,
    won ? '#ffe9a8' : '#ff9d8a', won ? '#c9922a' : '#7e2318', 4);
  textOut(ctx, won ? 'Panarukan tercapai. Jalan raya pos selesai dibangun.' : `Perjalanan berhenti di ${ACTS[run.act].name}.`, W / 2, 140, 16, '#f3e5c3');
  const s = run.stats;
  const lines = [
    `Pos dilewati: ${s.nodes}`,
    `Kartu dimainkan: ${s.cardsPlayed}`,
    `Total serangan: ${s.damage}`,
    `Musuh dikalahkan: ${s.kills}`,
    `Giliran tempur: ${s.turns}`,
    `Surat di kantong akhir: ${run.deck.length} · Relic: ${run.relics.length}`,
  ];
  panel3d(ctx, W / 2 - 230, 166, 460, 176, 12, '#faf0d2', '#e2cb96');
  lines.forEach((l, i) => text(ctx, l, W / 2, 192 + i * 26, 16, INK, i === 0, 'center'));
  const bw = 240, bx = W / 2 - bw / 2, by = 362;
  button3d(ctx, bx, by, bw, 52, shade(RED, 1.35), shade(RED, 0.7), 10);
  text(ctx, 'PERJALANAN BARU', W / 2, by + 26, 17, '#fff8e6', true, 'center');
  view.hit(bx, by, bw, 52, 'restart', null);
}
