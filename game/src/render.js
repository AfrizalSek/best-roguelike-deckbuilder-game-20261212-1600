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

// ---------- scenery: perspective postal road ----------
function drawScene(view, horizonFrac) {
  const { ctx, W, H } = view;
  const horizon = H * horizonFrac;
  const vx = W * 0.56; // vanishing point x
  // sky + sun glow
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#f9d488'); sky.addColorStop(0.55, '#f4ac5e'); sky.addColorStop(1, '#ec8a56');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, horizon + 2);
  const sunX = W * 0.82, sunY = horizon * 0.36;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, H * 0.34);
  glow.addColorStop(0, 'rgba(255,244,196,0.95)'); glow.addColorStop(0.25, 'rgba(255,214,140,0.45)'); glow.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, horizon + 2);
  ctx.fillStyle = '#fff6cf';
  ctx.beginPath(); ctx.arc(sunX, sunY, Math.min(40, H * 0.075), 0, 7); ctx.fill();
  // clouds (soft, layered)
  for (let i = 0; i < 5; i++) {
    const cx = (hash(i * 3 + 1) * 1.1 - 0.05) * W, cy = horizon * (0.14 + hash(i * 7) * 0.3), cw = 60 + hash(i * 5) * 90;
    ctx.fillStyle = 'rgba(255,240,210,0.5)';
    ctx.beginPath(); ctx.ellipse(cx, cy, cw, cw * 0.16, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + cw * 0.3, cy + 4, cw * 0.6, cw * 0.12, 0, 0, 7); ctx.fill();
  }
  // mountain layers with atmospheric haze (far = pale, near = deep)
  const ridge = (base, amp, color, seed) => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, horizon + 2);
    for (let x = 0; x <= W; x += 26) {
      const y = base - amp * (0.35 + 0.65 * Math.abs(Math.sin(x * 0.008 + seed) * Math.sin(x * 0.0021 + seed * 2)));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, horizon + 2); ctx.closePath(); ctx.fill();
  };
  ridge(horizon - 4, H * 0.16, 'rgba(196,124,84,0.55)', 1.7);
  ridge(horizon - 2, H * 0.11, 'rgba(160,96,58,0.75)', 4.2);
  ridge(horizon, H * 0.06, '#8a5a34', 8.9);
  // ground plane
  const gnd = ctx.createLinearGradient(0, horizon, 0, H);
  gnd.addColorStop(0, '#c98d4e'); gnd.addColorStop(0.5, '#d9a05b'); gnd.addColorStop(1, '#b97f3e');
  ctx.fillStyle = gnd; ctx.fillRect(0, horizon, W, H - horizon);
  // perspective ground bands + stones
  const projY = (d) => horizon + (H - horizon) * Math.pow(d, 1.7);
  ctx.strokeStyle = 'rgba(122,74,38,0.28)'; ctx.lineWidth = 1.5;
  for (let i = 1; i <= 7; i++) {
    const y = projY(i / 7);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  for (let i = 0; i < 26; i++) {
    const d = 0.12 + hash(i * 11) * 0.85, y = projY(d), x = hash(i * 13 + 2) * W;
    const s = 2 + d * 7;
    ctx.fillStyle = 'rgba(122,74,38,0.35)';
    ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.4, 0, 0, 7); ctx.fill();
  }
  // the road: trapezoid to the vanishing point
  const nearHW = W * 0.40, farHW = 9;
  const roadGrad = ctx.createLinearGradient(0, horizon, 0, H);
  roadGrad.addColorStop(0, '#e0aa63'); roadGrad.addColorStop(1, '#c98d4e');
  ctx.fillStyle = roadGrad;
  ctx.beginPath();
  ctx.moveTo(vx - farHW, horizon); ctx.lineTo(vx + farHW, horizon);
  ctx.lineTo(vx + nearHW, H); ctx.lineTo(vx - nearHW, H);
  ctx.closePath(); ctx.fill();
  // road edges + wheel ruts converging
  const edgeLine = (off, color, wdt) => {
    ctx.strokeStyle = color; ctx.lineWidth = wdt;
    ctx.beginPath();
    ctx.moveTo(vx + off * farHW, horizon); ctx.lineTo(vx + off * nearHW, H); ctx.stroke();
  };
  edgeLine(-1, 'rgba(107,68,35,0.8)', 3); edgeLine(1, 'rgba(107,68,35,0.8)', 3);
  edgeLine(-0.38, 'rgba(122,74,38,0.4)', 4); edgeLine(0.38, 'rgba(122,74,38,0.4)', 4);
  // center dashes shrinking with depth
  for (let i = 0; i < 6; i++) {
    const d0 = 0.08 + i * 0.16, d1 = d0 + 0.07;
    const y0 = projY(d0), y1 = projY(d1);
    const w0 = lerp(2, W * 0.016, d0), w1 = lerp(2, W * 0.016, d1);
    ctx.fillStyle = 'rgba(243,229,195,0.75)';
    ctx.beginPath();
    ctx.moveTo(vx - w0, y0); ctx.lineTo(vx + w0, y0); ctx.lineTo(vx + w1, y1); ctx.lineTo(vx - w1, y1);
    ctx.closePath(); ctx.fill();
  }
  // telegraph poles receding on the right, wires to the vanishing point
  const poleTops = [];
  for (let i = 0; i < 5; i++) {
    const d = 0.16 + i * 0.21;
    const y = projY(d);
    const x = vx + lerp(farHW + 14, nearHW + W * 0.05, Math.pow(d, 1.4));
    const ph = lerp(16, H * 0.30, Math.pow(d, 1.3));
    const pw = lerp(2, 7, d);
    ctx.fillStyle = '#5d4429'; ctx.fillRect(x - pw / 2, y - ph, pw, ph);
    ctx.fillStyle = '#7a5a36'; ctx.fillRect(x - pw / 2, y - ph, pw * 0.4, ph);
    ctx.fillStyle = '#5d4429'; ctx.fillRect(x - ph * 0.22, y - ph, ph * 0.44, pw * 0.8);
    poleTops.push([x - ph * 0.2, y - ph + 2], [x + ph * 0.2, y - ph + 2]);
  }
  ctx.strokeStyle = 'rgba(43,29,18,0.5)'; ctx.lineWidth = 1.2;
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
    ctx.fillStyle = 'rgba(43,29,18,0.25)';
    ctx.beginPath(); ctx.ellipse(x, y + 2, w * 0.8, w * 0.22, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#b8a888'; // side face
    ctx.beginPath(); ctx.moveTo(x + w / 2, y - h); ctx.lineTo(x + w / 2 + dep, y - h + dep * 0.5);
    ctx.lineTo(x + w / 2 + dep, y + dep * 0.5); ctx.lineTo(x + w / 2, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f3e5c3'; ctx.fillRect(x - w / 2, y - h, w, h); // front face
    ctx.fillStyle = '#fff8e6'; // top face
    ctx.beginPath(); ctx.moveTo(x - w / 2, y - h); ctx.lineTo(x - w / 2 + dep, y - h + dep * 0.5);
    ctx.lineTo(x + w / 2 + dep, y - h + dep * 0.5); ctx.lineTo(x + w / 2, y - h); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.strokeRect(x - w / 2, y - h, w, h);
    if (d > 0.35) text(ctx, `${i * 25}`, x, y - h / 2, Math.max(8, w * 0.5), INK, true, 'center');
  });
  // teak trees at depths on the left verge
  for (let i = 0; i < 4; i++) {
    const d = 0.25 + i * 0.22;
    const y = projY(d);
    const x = vx - lerp(farHW + 30, nearHW + W * 0.08, Math.pow(d, 1.4)) - hash(i * 3) * 20;
    const s = lerp(0.35, 1.5, Math.pow(d, 1.3));
    ctx.fillStyle = 'rgba(43,29,18,0.22)';
    ctx.beginPath(); ctx.ellipse(x + 6 * s, y + 2, 20 * s, 5 * s, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#5d4429'; ctx.fillRect(x - 3 * s, y - 30 * s, 6 * s, 30 * s);
    const cg = ctx.createRadialGradient(x + 8 * s, y - 44 * s, 4, x, y - 40 * s, 26 * s);
    cg.addColorStop(0, '#8a6a3a'); cg.addColorStop(1, '#5d4429');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(x, y - 40 * s, 22 * s, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(x - 14 * s, y - 32 * s, 14 * s, 0, 7); ctx.fill();
  }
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

function body(ctx, coat, skin = '#c98a5a') {
  // legs with shading
  ctx.fillStyle = shade('#4a3421', 1.1); ctx.fillRect(-13, -20, 10, 20);
  ctx.fillStyle = shade('#4a3421', 0.8); ctx.fillRect(3, -20, 10, 20);
  // coat: vertical gradient + shaded left side + warm rim on the sun side
  const g = ctx.createLinearGradient(-16, -64, 16, -18);
  g.addColorStop(0, shade(coat, 1.3)); g.addColorStop(0.55, coat); g.addColorStop(1, shade(coat, 0.68));
  ctx.fillStyle = g; rr(ctx, -16, -64, 32, 46, 8); ctx.fill();
  ctx.save(); rr(ctx, -16, -64, 32, 46, 8); ctx.clip();
  ctx.fillStyle = 'rgba(43,29,18,0.22)'; ctx.fillRect(-16, -64, 11, 46);
  ctx.fillStyle = 'rgba(255,230,180,0.20)'; ctx.fillRect(9, -64, 7, 46);
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(ctx, -16, -64, 32, 46, 8); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,217,160,0.9)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(15.5, -58); ctx.quadraticCurveTo(17, -40, 15.5, -24); ctx.stroke();
  // head: radial skin gradient with highlight
  const hg = ctx.createRadialGradient(4, -80, 2, 0, -76, 14);
  hg.addColorStop(0, shade(skin, 1.25)); hg.addColorStop(0.6, skin); hg.addColorStop(1, shade(skin, 0.72));
  ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0, -76, 12, 0, 7); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,230,190,0.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, -76, 11, -0.9, 0.5); ctx.stroke();
}

export function drawCourier(ctx, x, y, s) {
  figure(ctx, x, y, s, 0.7, () => {
    body(ctx, '#2e5f8a');
    ctx.fillStyle = '#f3e5c3'; ctx.fillRect(-16, -92, 32, 7); // cap brim
    ctx.fillStyle = 'rgba(43,29,18,0.18)'; ctx.fillRect(-16, -87, 32, 2);
    const cg = ctx.createLinearGradient(0, -100, 0, -90);
    cg.addColorStop(0, shade(RED, 1.3)); cg.addColorStop(1, shade(RED, 0.7));
    ctx.fillStyle = cg; rr(ctx, -12, -100, 24, 10, 4); ctx.fill();
    // mail bag with flap shading + letter
    const bg = ctx.createLinearGradient(12, -58, 32, -34);
    bg.addColorStop(0, '#a87c4f'); bg.addColorStop(1, '#6b4423');
    ctx.fillStyle = bg; rr(ctx, 12, -58, 20, 24, 4); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(12, -58, 20, 24);
    ctx.fillStyle = 'rgba(43,29,18,0.25)'; ctx.fillRect(12, -46, 20, 3);
    ctx.fillStyle = '#fff8e6'; ctx.fillRect(16, -52, 12, 8);
    ctx.strokeStyle = 'rgba(255,217,160,0.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(31, -54); ctx.lineTo(31, -38); ctx.stroke();
    ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-20, -6); ctx.lineTo(-26, -70); ctx.stroke(); // staff
    ctx.strokeStyle = 'rgba(255,230,180,0.7)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-19, -8); ctx.lineTo(-25, -68); ctx.stroke();
  });
}

export function drawEnemyArt(ctx, art, x, y, s, opts = {}) {
  const phase = (x * 0.37) % 6.28;
  const jx = opts.shake ? Math.sin(NOW * 90) * 3 * opts.shake : 0;
  figure(ctx, x + jx, y, s, phase, () => {
    switch (art) {
      case 'mandor': case 'boss-mandor': {
        body(ctx, '#7e2318');
        ctx.fillStyle = '#2b1d12'; ctx.fillRect(-17, -94, 34, 8);
        ctx.strokeStyle = '#2b1d12'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(16, -58); ctx.quadraticCurveTo(40, -70, 44, -44); ctx.stroke(); // whip
        ctx.strokeStyle = 'rgba(255,217,160,0.8)'; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(17, -57); ctx.quadraticCurveTo(40, -68, 43, -45); ctx.stroke();
        if (art === 'boss-mandor') {
          const gg = ctx.createLinearGradient(0, -106, 0, -96);
          gg.addColorStop(0, '#f7d774'); gg.addColorStop(1, '#b8860b');
          ctx.fillStyle = gg; ctx.fillRect(-10, -104, 20, 8);
        }
        break;
      }
      case 'perampok': case 'kepala': {
        body(ctx, '#3a3a44');
        ctx.fillStyle = '#191922'; ctx.fillRect(-12, -82, 24, 9); // mask
        ctx.fillStyle = '#f3e5c3'; ctx.fillRect(-8, -79, 4, 3); ctx.fillRect(4, -79, 4, 3);
        ctx.strokeStyle = '#cfd4da'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(16, -56); ctx.lineTo(38, -72); ctx.stroke(); // blade
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(17, -57); ctx.lineTo(37, -72); ctx.stroke();
        if (art === 'kepala') { ctx.fillStyle = RED; ctx.fillRect(-13, -96, 26, 7); }
        break;
      }
      case 'banjir': case 'boss-banjir': {
        const wg = ctx.createLinearGradient(0, -92, 0, 0);
        wg.addColorStop(0, '#5cb8dd'); wg.addColorStop(0.5, '#2e7fa8'); wg.addColorStop(1, '#1d5a7a');
        ctx.fillStyle = wg;
        ctx.beginPath(); ctx.moveTo(-44, 0);
        ctx.bezierCurveTo(-40, -52, -14, -34, -6, -62);
        ctx.bezierCurveTo(4, -88, 26, -70, 30, -44);
        ctx.bezierCurveTo(44, -30, 44, -8, 44, 0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(220,245,255,0.95)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(-8, -58, 10, 3.4, 6.4); ctx.stroke();
        ctx.beginPath(); ctx.arc(20, -40, 7, 3.4, 6.4); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-30, -18); ctx.quadraticCurveTo(0, -26, 32, -16); ctx.stroke();
        if (art === 'boss-banjir') { ctx.fillStyle = '#e0a83a'; ctx.beginPath(); ctx.moveTo(-8, -86); ctx.lineTo(0, -100); ctx.lineTo(8, -86); ctx.fill(); }
        break;
      }
      case 'tikus': {
        const tg = ctx.createRadialGradient(8, -24, 3, 0, -16, 34);
        tg.addColorStop(0, '#9a8d80'); tg.addColorStop(1, '#55483d');
        ctx.fillStyle = tg;
        ctx.beginPath(); ctx.ellipse(0, -16, 30, 15, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(26, -24, 10, 0, 7); ctx.fill();
        ctx.fillStyle = '#c9a0a0'; ctx.beginPath(); ctx.arc(22, -33, 5, 0, 7); ctx.fill();
        ctx.strokeStyle = '#c9a0a0'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-28, -14); ctx.quadraticCurveTo(-52, -20, -56, -34); ctx.stroke();
        ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(29, -26, 2.4, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(255,230,190,0.7)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(0, -16, 29, 14, 0, -1.2, 0.3); ctx.stroke();
        break;
      }
      case 'anjing': {
        const ag = ctx.createRadialGradient(8, -28, 3, 0, -20, 32);
        ag.addColorStop(0, '#b08c5c'); ag.addColorStop(1, '#6b4f2e');
        ctx.fillStyle = ag;
        ctx.beginPath(); ctx.ellipse(0, -20, 28, 14, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(26, -32, 10, 0, 7); ctx.fill();
        ctx.fillRect(30, -30, 12, 6);
        ctx.fillStyle = '#5d4429'; ctx.beginPath(); ctx.moveTo(20, -40); ctx.lineTo(26, -50); ctx.lineTo(30, -40); ctx.fill();
        ctx.fillRect(-18, -12, 6, 12); ctx.fillRect(12, -12, 6, 12);
        ctx.strokeStyle = 'rgba(255,230,190,0.7)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(0, -20, 27, 13, 0, -1.2, 0.3); ctx.stroke();
        break;
      }
      case 'penjaga': {
        body(ctx, '#285425');
        const sg = ctx.createLinearGradient(-30, -62, -12, -28);
        sg.addColorStop(0, '#b08c5c'); sg.addColorStop(1, '#6b4423');
        ctx.fillStyle = sg; rr(ctx, -30, -62, 18, 34, 5); ctx.fill(); // shield
        ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(-30, -62, 18, 34);
        ctx.fillStyle = '#e0a83a'; ctx.beginPath(); ctx.arc(-21, -45, 4, 0, 7); ctx.fill();
        ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(18, -4); ctx.lineTo(18, -96); ctx.stroke(); // spear
        ctx.fillStyle = '#cfd4da'; ctx.beginPath(); ctx.moveTo(14, -96); ctx.lineTo(22, -96); ctx.lineTo(18, -108); ctx.fill();
        break;
      }
      case 'pajak': {
        body(ctx, '#5d4a26');
        ctx.fillStyle = '#fff8e6'; rr(ctx, 12, -60, 22, 28, 2); ctx.fill(); // ledger
        ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(12, -60, 22, 28);
        ctx.fillStyle = 'rgba(43,29,18,0.15)'; ctx.fillRect(12, -60, 4, 28);
        ctx.strokeStyle = '#8a7a5a'; ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(17, -53 + i * 6); ctx.lineTo(31, -53 + i * 6); ctx.stroke(); }
        break;
      }
      case 'bandit': {
        const hg2 = ctx.createRadialGradient(6, -34, 3, -4, -26, 38);
        hg2.addColorStop(0, '#8a6a42'); hg2.addColorStop(1, '#4a3421');
        ctx.fillStyle = hg2;
        ctx.beginPath(); ctx.ellipse(-4, -26, 34, 15, 0, 0, 7); ctx.fill(); // horse
        ctx.beginPath(); ctx.arc(28, -44, 9, 0, 7); ctx.fill();
        ctx.fillRect(-26, -16, 6, 16); ctx.fillRect(14, -16, 6, 16);
        body(ctx, '#3a3a44'); // rider torso over horse
        ctx.fillStyle = '#191922'; ctx.fillRect(-12, -82, 24, 9);
        break;
      }
      case 'ular': {
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#2c5a2a'; ctx.lineWidth = 13;
        ctx.beginPath(); ctx.moveTo(-38, -6);
        ctx.bezierCurveTo(-10, -26, 8, 2, 22, -18); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(22, -18); ctx.quadraticCurveTo(30, -34, 38, -36); ctx.stroke();
        ctx.strokeStyle = '#4c9a46'; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(-38, -8);
        ctx.bezierCurveTo(-10, -28, 8, 0, 22, -20); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(22, -20); ctx.quadraticCurveTo(30, -36, 38, -38); ctx.stroke();
        ctx.fillStyle = '#4c9a46'; ctx.beginPath(); ctx.ellipse(40, -36, 9, 6, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = RED; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(48, -36); ctx.lineTo(56, -38); ctx.stroke();
        break;
      }
      case 'hantu': {
        ctx.save();
        ctx.shadowColor = 'rgba(200,220,255,0.9)'; ctx.shadowBlur = 16;
        const hg3 = ctx.createRadialGradient(6, -74, 4, 0, -50, 40);
        hg3.addColorStop(0, 'rgba(255,255,255,0.98)'); hg3.addColorStop(1, 'rgba(205,215,235,0.85)');
        ctx.fillStyle = hg3;
        ctx.beginPath(); ctx.arc(0, -62, 24, Math.PI, 0);
        ctx.lineTo(24, -8); ctx.lineTo(12, -18); ctx.lineTo(0, -8); ctx.lineTo(-12, -18); ctx.lineTo(-24, -8);
        ctx.closePath(); ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#2b2b38';
        ctx.beginPath(); ctx.arc(-8, -66, 3.4, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(8, -66, 3.4, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, -52, 4, 6, 0, 0, 7); ctx.fill();
        break;
      }
      case 'boss-gubernur': {
        body(ctx, '#1d2c4a');
        const gg = ctx.createLinearGradient(-16, -66, 16, -61);
        gg.addColorStop(0, '#f7d774'); gg.addColorStop(1, '#b8860b');
        ctx.fillStyle = gg; ctx.fillRect(-16, -66, 32, 5); // gold sash
        ctx.fillStyle = '#f3e5c3'; ctx.fillRect(-17, -96, 34, 8);
        ctx.fillStyle = 'rgba(43,29,18,0.18)'; ctx.fillRect(-17, -90, 34, 2);
        ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(0, -92, 4, 0, 7); ctx.fill();
        ctx.strokeStyle = '#cfd4da'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(16, -56); ctx.lineTo(40, -80); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(17, -57); ctx.lineTo(39, -80); ctx.stroke();
        break;
      }
      default: body(ctx, '#6e6259');
    }
    if (opts.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${0.38 * opts.flash})`;
      ctx.beginPath(); ctx.ellipse(0, -52, 30, 44, 0, 0, 7); ctx.fill();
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
  ctx.strokeStyle = v.rarity === 'langka' ? '#c9922a' : INK;
  ctx.lineWidth = v.rarity === 'langka' ? 3.5 : 2;
  rr(ctx, x, y, w, h, 9); ctx.stroke();
  if (v.rarity === 'langka') {
    ctx.strokeStyle = 'rgba(247,215,116,0.85)'; ctx.lineWidth = 1.4;
    rr(ctx, x + 3, y + 3, w - 6, h - 6, 7); ctx.stroke();
  }
  // kind band with gradient + gloss
  const kg = ctx.createLinearGradient(0, y + 3, 0, y + 3 + h * 0.16);
  kg.addColorStop(0, shade(kind.color, 1.35)); kg.addColorStop(1, shade(kind.color, 0.75));
  ctx.fillStyle = kg; rr(ctx, x + 3, y + 3, w - 6, h * 0.16, 6); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(x + 6, y + 4, w - 12, h * 0.05);
  text(ctx, kind.label + (v.rarity === 'langka' ? ' ★' : ''), 7, y + h * 0.085 + 2, Math.max(8, w * 0.08), '#fff8e6', true, 'center');
  // art panel: inset shadow + radial light
  const ay = y + h * 0.2, ah = h * 0.3;
  const ag = ctx.createRadialGradient(0, ay + ah / 2, 4, 0, ay + ah / 2, w * 0.55);
  ag.addColorStop(0, '#f7e8bd'); ag.addColorStop(1, '#d9bd7e');
  ctx.fillStyle = ag; rr(ctx, x + 6, ay, w - 12, ah, 5); ctx.fill();
  ctx.strokeStyle = 'rgba(43,29,18,0.35)'; ctx.lineWidth = 1.5; rr(ctx, x + 6, ay, w - 12, ah, 5); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x + 9, ay + ah - 1.5); ctx.lineTo(x + w - 9, ay + ah - 1.5); ctx.stroke();
  ctx.save();
  ctx.shadowColor = 'rgba(43,29,18,0.35)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 2;
  drawCardArt(ctx, v.art, 0, ay + ah / 2, Math.min(w, ah * 1.6) / 90);
  ctx.restore();
  // name embossed
  let ns = Math.max(9, w * 0.098);
  ctx.font = `700 ${ns}px Georgia, serif`;
  while (ctx.measureText(v.name).width > w - 10 && ns > 7) { ns -= 0.5; ctx.font = `700 ${ns}px Georgia, serif`; }
  text(ctx, v.name, 0, y + h * 0.57 + 1, ns, 'rgba(255,255,255,0.65)', true, 'center');
  text(ctx, v.name, 0, y + h * 0.57, ns, INK, true, 'center');
  wrap(ctx, v.text, x + 8, y + h * 0.66, w - 16, Math.max(8.5, w * 0.078), '#4a3421', Math.max(10, w * 0.095));
  // cost gem: 3D sphere
  const gx = x + 13, gy = y + 13;
  const gem = ctx.createRadialGradient(gx - 4, gy - 5, 1, gx, gy, 13);
  if (opts.affordable === false) { gem.addColorStop(0, '#b8a888'); gem.addColorStop(1, '#6e5f45'); }
  else { gem.addColorStop(0, '#ffe9a8'); gem.addColorStop(0.55, '#e0a83a'); gem.addColorStop(1, '#9a6a14'); }
  ctx.fillStyle = gem; ctx.beginPath(); ctx.arc(gx, gy, 12, 0, 7); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.ellipse(gx - 4, gy - 5, 3.4, 2.2, -0.6, 0, 7); ctx.fill();
  text(ctx, `${v.cost}`, gx, gy + 1, 15, INK, true, 'center');
  // stamp corner
  ctx.strokeStyle = 'rgba(179,55,42,0.8)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x + w - 14, y + h - 14, 9, 0, 7); ctx.stroke();
  text(ctx, '✉', x + w - 14, y + h - 13, 10, 'rgba(179,55,42,0.9)', true, 'center');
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

function drawCardArt(ctx, art, cx, cy, s) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.lineCap = 'round';
  const blade = () => { ctx.strokeStyle = '#8a94a0'; ctx.beginPath(); ctx.moveTo(-22, 20); ctx.lineTo(20, -22); ctx.stroke(); };
  switch (art) {
    case 'tongkat': ctx.strokeStyle = '#6b4423'; ctx.beginPath(); ctx.moveTo(-8, 24); ctx.lineTo(10, -24); ctx.stroke(); break;
    case 'karung': ctx.fillStyle = '#a87c4f'; rr(ctx, -18, -14, 36, 32, 9); ctx.fill(); ctx.strokeStyle = INK; ctx.stroke(); break;
    case 'pena': blade(); ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(20, -22); ctx.lineTo(26, -30); ctx.lineTo(12, -24); ctx.fill(); break;
    case 'batu': ctx.fillStyle = '#8a8a92'; ctx.beginPath(); ctx.arc(-10, 8, 11, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(12, -8, 9, 0, 7); ctx.fill(); break;
    case 'kuda': ctx.fillStyle = '#5d4429'; ctx.beginPath(); ctx.ellipse(0, 4, 26, 12, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(22, -12, 8, 0, 7); ctx.fill(); break;
    case 'parang': blade(); ctx.strokeStyle = '#6b4423'; ctx.beginPath(); ctx.moveTo(-22, 20); ctx.lineTo(-30, 28); ctx.stroke(); break;
    case 'kilat': ctx.fillStyle = '#e0a83a'; ctx.beginPath(); ctx.moveTo(4, -26); ctx.lineTo(-12, 2); ctx.lineTo(-2, 2); ctx.lineTo(-6, 26); ctx.lineTo(14, -4); ctx.lineTo(3, -4); ctx.fill(); break;
    case 'tinju': ctx.fillStyle = '#c98a5a'; rr(ctx, -14, -12, 28, 24, 8); ctx.fill(); break;
    case 'gempur': ctx.fillStyle = '#8a8a92'; rr(ctx, -24, -8, 48, 22, 6); ctx.fill(); ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(0, -16, 8, 0, 7); ctx.fill(); break;
    case 'pos': ctx.fillStyle = '#f3e5c3'; rr(ctx, -22, -10, 44, 30, 3); ctx.fill(); ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = RED; ctx.beginPath(); ctx.moveTo(-26, -10); ctx.lineTo(0, -26); ctx.lineTo(26, -10); ctx.fill(); break;
    case 'kaki': ctx.strokeStyle = '#4a3421'; ctx.beginPath(); ctx.moveTo(-10, -24); ctx.lineTo(-4, 6); ctx.lineTo(14, 12); ctx.stroke(); break;
    case 'tembok': ctx.fillStyle = '#9a8a72'; rr(ctx, -26, -16, 52, 34, 3); ctx.fill(); ctx.strokeStyle = INK; ctx.stroke(); ctx.beginPath(); ctx.moveTo(-26, 1); ctx.lineTo(26, 1); ctx.stroke(); break;
    case 'gerbang': ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-20, 22); ctx.lineTo(-20, -22); ctx.moveTo(20, 22); ctx.lineTo(20, -22); ctx.moveTo(-24, -18); ctx.lineTo(24, -18); ctx.stroke(); break;
    case 'benteng': ctx.fillStyle = '#7a6a4f'; rr(ctx, -24, -14, 48, 32, 3); ctx.fill(); ctx.fillRect(-24, -24, 10, 12); ctx.fillRect(14, -24, 10, 12); break;
    case 'perisai': ctx.fillStyle = '#4a90c4'; ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(20, -16); ctx.lineTo(20, 6); ctx.quadraticCurveTo(20, 20, 0, 26); ctx.quadraticCurveTo(-20, 20, -20, 6); ctx.lineTo(-20, -16); ctx.fill(); break;
    case 'stempel': case 'segel': ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(0, 4, 17, 0, 7); ctx.fill(); ctx.fillStyle = '#f3e5c3'; ctx.fillRect(-4, -24, 8, 12); text(ctx, '✉', 0, 5, 16, '#fff8e6', true, 'center'); break;
    case 'rantai': ctx.strokeStyle = RED; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(-9, 0, 10, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(9, 0, 10, 0, 7); ctx.stroke(); break;
    case 'peta': ctx.fillStyle = '#e8d3a3'; rr(ctx, -24, -16, 48, 32, 3); ctx.fill(); ctx.strokeStyle = INK; ctx.stroke(); ctx.strokeStyle = RED; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(-18, 10); ctx.quadraticCurveTo(0, -12, 18, 6); ctx.stroke(); ctx.setLineDash([]); break;
    case 'topeng': ctx.fillStyle = '#6b4a9e'; ctx.beginPath(); ctx.arc(0, 0, 20, 0, 7); ctx.fill(); ctx.fillStyle = '#fff8e6'; ctx.beginPath(); ctx.arc(-7, -4, 3, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(7, -4, 3, 0, 7); ctx.fill(); break;
    case 'tinta': ctx.fillStyle = '#2b2b38'; ctx.beginPath(); ctx.ellipse(0, 8, 20, 10, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(14, -8, 5, 0, 7); ctx.fill(); break;
    case 'bendera': ctx.strokeStyle = '#6b4423'; ctx.beginPath(); ctx.moveTo(-14, 24); ctx.lineTo(-14, -24); ctx.stroke(); ctx.fillStyle = RED; ctx.beginPath(); ctx.moveTo(-14, -24); ctx.lineTo(18, -16); ctx.lineTo(-14, -8); ctx.fill(); break;
    case 'salin': ctx.fillStyle = '#fff8e6'; rr(ctx, -20, -14, 30, 26, 2); ctx.fill(); rr(ctx, -8, -22, 30, 26, 2); ctx.fill(); ctx.strokeStyle = INK; ctx.stroke(); break;
    case 'nasi': ctx.fillStyle = '#3d7a3a'; ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(20, 14); ctx.lineTo(-20, 14); ctx.fill(); ctx.fillStyle = '#fff8e6'; ctx.beginPath(); ctx.arc(0, 4, 8, 0, 7); ctx.fill(); break;
    case 'kopi': ctx.fillStyle = '#fff8e6'; rr(ctx, -14, -8, 26, 22, 4); ctx.fill(); ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = '#4a2c14'; ctx.fillRect(-14, -8, 26, 7); break;
    case 'bekal': ctx.fillStyle = '#a87c4f'; rr(ctx, -20, -10, 40, 24, 5); ctx.fill(); ctx.strokeStyle = INK; ctx.stroke(); break;
    case 'obat': ctx.fillStyle = '#3d7a3a'; rr(ctx, -9, -12, 18, 30, 4); ctx.fill(); ctx.fillStyle = '#f3e5c3'; ctx.fillRect(-4, -22, 8, 10); break;
    case 'minyak': ctx.fillStyle = '#e0a83a'; ctx.beginPath(); ctx.moveTo(0, -24); ctx.quadraticCurveTo(14, 0, 10, 12); ctx.quadraticCurveTo(6, 24, 0, 24); ctx.quadraticCurveTo(-6, 24, -10, 12); ctx.quadraticCurveTo(-14, 0, 0, -24); ctx.fill(); break;
    case 'kantong': ctx.fillStyle = '#8a5a2e'; rr(ctx, -18, -14, 36, 32, 8); ctx.fill(); ctx.strokeStyle = INK; ctx.stroke(); break;
    case 'sakti': ctx.fillStyle = '#fff8e6'; rr(ctx, -22, -14, 44, 28, 3); ctx.fill(); ctx.strokeStyle = '#c9922a'; ctx.stroke(); text(ctx, '★', 0, 1, 20, '#c9922a', true, 'center'); break;
    case 'mahkota': ctx.fillStyle = '#e0a83a'; ctx.beginPath(); ctx.moveTo(-22, 14); ctx.lineTo(-22, -8); ctx.lineTo(-10, 2); ctx.lineTo(0, -16); ctx.lineTo(10, 2); ctx.lineTo(22, -8); ctx.lineTo(22, 14); ctx.fill(); break;
    case 'titah': ctx.fillStyle = '#fff8e6'; rr(ctx, -16, -22, 32, 44, 3); ctx.fill(); ctx.strokeStyle = INK; ctx.stroke(); ctx.strokeStyle = '#8a7a5a'; ctx.lineWidth = 1.5; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-10, -12 + i * 8); ctx.lineTo(10, -12 + i * 8); ctx.stroke(); } break;
    case 'arsip': ctx.fillStyle = '#7a4a26'; rr(ctx, -22, -18, 44, 36, 3); ctx.fill(); ctx.fillStyle = '#f3e5c3'; ctx.fillRect(-16, -12, 32, 5); ctx.fillRect(-16, -2, 32, 5); ctx.fillRect(-16, 8, 32, 5); break;
    default: text(ctx, '✉', 0, 0, 30, RED, true, 'center');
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

// Enemy placement on the perspective road: depth rows shrink toward horizon.
function enemySlot(view, i, n, boss) {
  const { W, H } = view;
  const port = view.portrait();
  const horizon = port ? H * 0.30 : H * 0.40;
  const nearY = port ? H * 0.62 : H * 0.74;
  const slots = boss ? [{ z: 0.30, fx: 0.69 }]
    : n === 1 ? [{ z: 0.30, fx: 0.67 }]
    : n === 2 ? [{ z: 0.22, fx: 0.575 }, { z: 0.50, fx: 0.785 }]
    : [{ z: 0.20, fx: 0.545 }, { z: 0.48, fx: 0.695 }, { z: 0.36, fx: 0.83 }];
  const s = slots[Math.min(i, slots.length - 1)];
  const p = 1 / (1 + s.z * 2.6);
  const y = horizon + (nearY - horizon) * p;
  const x = W * (port ? 0.5 + (s.fx - 0.5) * 0.92 : s.fx);
  const scale = (boss ? 1.95 : 1.42) * (0.58 + 0.42 * p) * (port ? 0.94 : 1) * clamp(H / 460, 0.8, 1.25);
  return { x, y, scale, p };
}

function intentBubble(ctx, x, y, label, color) {
  ctx.font = '700 15px Georgia, serif';
  const tw = ctx.measureText(label).width + 24;
  const bob = 1.6 * Math.sin(NOW * 2.6 + x * 0.01);
  const by = y + bob;
  ctx.save();
  ctx.shadowColor = 'rgba(43,29,18,0.45)'; ctx.shadowBlur = 7; ctx.shadowOffsetY = 3;
  const g = ctx.createLinearGradient(0, by - 15, 0, by + 15);
  g.addColorStop(0, shade(color.startsWith('#') ? color : '#b3372a', 1.35));
  g.addColorStop(1, shade(color.startsWith('#') ? color : '#b3372a', 0.7));
  ctx.fillStyle = g; rr(ctx, x - tw / 2, by - 15, tw, 30, 9); ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath(); ctx.ellipse(x, by - 8, tw * 0.36, 5, 0, 0, 7); ctx.fill();
  // tail down to the enemy
  ctx.fillStyle = shade(color.startsWith('#') ? color : '#b3372a', 0.85);
  ctx.beginPath(); ctx.moveTo(x - 6, by + 14); ctx.lineTo(x + 6, by + 14); ctx.lineTo(x, by + 24); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(ctx, x - tw / 2, by - 15, tw, 30, 9); ctx.stroke();
  text(ctx, label, x, by + 1, 15, '#fff8e6', true, 'center');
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

  // courier: foreground, lunges on attack
  const lungeP = clamp((view.t - view.lungeAt) / 0.42, 0, 1);
  const lunge = view.lungeAt > 0 ? Math.sin(lungeP * Math.PI) * (port ? 26 : 48) : 0;
  const cx = (port ? W * 0.16 : W * 0.125) + lunge;
  const cy = port ? H * 0.56 : H * 0.71;
  const cs = (port ? 1.02 : 1.3) * clamp(H / 460, 0.8, 1.25);
  drawCourier(ctx, cx, cy, cs * (1 + 0.04 * Math.sin(lungeP * Math.PI)));
  view.courierRect = { x: cx, y: cy, scale: cs };
  let sy = cy + 18;
  const statusX = port ? W * 0.16 : W * 0.125;
  if (c.block > 0) { textOut(ctx, `🛡 Blok ${c.block}`, statusX, sy, 15, '#9fd0f5'); sy += 21; }
  if (c.strength > 0) { textOut(ctx, `⬆ Serangan +${c.strength}`, statusX, sy, 13, '#ffb59d'); sy += 19; }
  if (c.sick > 0) textOut(ctx, `☠ Sakit ${c.sick}`, statusX, sy, 13, '#cde6a8');
  if (c.weak > 0) textOut(ctx, `🌫 Lemah ${c.weak}`, statusX, sy + 19, 13, '#d5c2f5');

  // enemies on depth rows (far first so near overlaps correctly)
  const alive = c.enemies;
  const placed = alive.map((e, i) => ({ e, i, slot: enemySlot(view, i, alive.length, e.boss) }));
  view.enemyRects = placed.map(({ slot }) => ({ x: slot.x, y: slot.y, scale: slot.scale }));
  const drawOrder = [...placed].sort((a, b) => b.slot.p - a.slot.p);
  for (const { e, i, slot } of drawOrder) {
    const { x, y, scale: es } = slot;
    const hitAge = view.hitAt.has(e) ? view.t - view.hitAt.get(e) : 9;
    const flash = hitAge < 0.16 ? 1 - hitAge / 0.16 : 0;
    const shake = hitAge < 0.3 ? 1 - hitAge / 0.3 : 0;
    drawEnemyArt(ctx, e.art, x, y, es, { flash, shake });
    const headY = y - 112 * es;
    const it = e.intent;
    const label = intentText(it) + (e.intentCut > 0 && it.k === 'atk' ? ` (−${e.intentCut})` : '');
    intentBubble(ctx, x, headY - 10, label, intentColor(it));
    if (e.boss && e.phase === 2) textOut(ctx, 'FASE 2!', x, headY + 30, 16, '#ff8a7a');
    if (ui.targeting !== null && ui.targeting !== undefined) {
      ctx.strokeStyle = '#e0a83a'; ctx.lineWidth = 3; ctx.setLineDash([6, 4]);
      rr(ctx, x - 54 * es, y - 118 * es, 108 * es, 124 * es, 10); ctx.stroke(); ctx.setLineDash([]);
    }
    view.hit(x - 54 * es, y - 118 * es, 108 * es, 124 * es, 'enemy', i);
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
      fx = slot.x; fy = slot.y - 74 * slot.scale;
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

  // combo meter + turn pill
  const th = comboThreshold(run);
  const comboLabel = `Giliran ${c.turn} · RANTAI POS ${Math.min(c.playedThisTurn, th)}/${th}${c.comboFired ? ' ✓' : ''}`;
  ctx.font = '700 14px Georgia, serif';
  const cw2 = ctx.measureText(comboLabel).width + 26;
  panel3d(ctx, W / 2 - cw2 / 2, 74, cw2, 26, 9, 'rgba(74,52,33,0.95)', 'rgba(36,23,8,0.95)');
  text(ctx, comboLabel, W / 2, 88, 14, '#f7c873', true, 'center');
  if (c.log.length) textOut(ctx, c.log[c.log.length - 1], W / 2, 116, 13, '#ffb59d');

  // hand fan geometry
  const hand = c.hand;
  const n = Math.max(1, hand.length);
  const cardW = port ? Math.min(86, (W - 16) / n * 1.12) : Math.min(140, (W * 0.7) / n * 1.16);
  const cardH = cardW * 1.34;
  const step = cardW * 0.86;
  const totalW = cardW + (n - 1) * step;
  const centerX = port ? W / 2 : W * 0.53;
  const baseCy = H - cardH / 2 - (port ? 16 : 24);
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
    const x = slot.x, top = slot.y + 8;
    const nameS = e.name + (e.phase === 2 ? ' — FASE 2' : '');
    let badges = '';
    if (e.block > 0) badges += `🛡${e.block} `;
    if (e.mark > 0) badges += `✉Tercap ${e.mark} `;
    if (e.weak > 0) badges += `🌫${e.weak} `;
    if (e.strength > 0) badges += `⬆+${e.strength}`;
    badges = badges.trim();
    const nameSize = e.boss ? 15.5 : 13;
    ctx.font = `700 ${nameSize}px Georgia, serif`;
    const nameW = ctx.measureText(nameS).width;
    ctx.font = '700 12px Georgia, serif';
    const badgeW = badges ? ctx.measureText(badges).width + 12 : 0;
    const hw = e.boss ? 190 : 118;
    const pw = Math.max(hw, nameW + badgeW) + 18;
    panel3d(ctx, x - pw / 2, top, pw, 37, 8, 'rgba(58,40,24,0.94)', 'rgba(36,23,8,0.94)');
    text(ctx, nameS, x - pw / 2 + 9, top + 11, nameSize, '#fff3c4', true, 'left');
    if (badges) text(ctx, badges, x + pw / 2 - 9, top + 11, 12, '#ffd9a0', true, 'right');
    ctx.fillStyle = '#3a1a14'; rr(ctx, x - hw / 2, top + 20, hw, 12, 4); ctx.fill();
    const efrac = Math.max(0, e.hp / e.maxHp);
    if (efrac > 0) {
      const hg = ctx.createLinearGradient(0, top + 20, 0, top + 32);
      hg.addColorStop(0, '#f0705f'); hg.addColorStop(1, '#a02c20');
      ctx.fillStyle = hg; rr(ctx, x - hw / 2, top + 20, hw * efrac, 12, 4); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x - hw / 2 + 2, top + 21.5, Math.max(0, hw * efrac - 4), 4);
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 1.2; rr(ctx, x - hw / 2, top + 20, hw, 12, 4); ctx.stroke();
    text(ctx, `${Math.max(0, e.hp)}/${e.maxHp}`, x, top + 26.5, 10, '#fff8e6', true, 'center');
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
