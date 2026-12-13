// JURU POS entry point: screens, input (mouse, keys 1-5/Space, touch),
// 3D presentation triggers (card flight, courier lunge, hit shake) and the
// staged screenshot states used for the entry's four shots.

import {
  newRun, chooseNode, playCard, endTurn, takeDraft, restAction,
  takeChest, resolveEvent, startCombat, canPlay, needsTarget,
} from './combat.js';
import { makeView, drawCombat, drawMap, drawTitle, drawDraft, drawRest, drawChest, drawEvent, drawEnd } from './render.js';
import { spawnEnemy } from './enemies.js';
import { cardView } from './cards.js';

const canvas = document.getElementById('game');
const view = makeView(canvas);
view.resize();
window.addEventListener('resize', view.resize);

let run = newRun();
run.screen = 'title';
const ui = { hover: -1, selected: -1, targeting: null, restMode: null };

function draw() {
  view.hits = [];
  view.runRef = run;
  switch (run.screen) {
    case 'title': drawTitle(view, run); break;
    case 'map': drawMap(view, run, ui); break;
    case 'combat': drawCombat(view, run, ui); break;
    case 'draft': drawDraft(view, run); break;
    case 'rest': drawRest(view, run, ui); break;
    case 'chest': drawChest(view, run); break;
    case 'event': drawEvent(view, run); break;
    case 'over': drawEnd(view, run, false); break;
    case 'victory': drawEnd(view, run, true); break;
  }
}

const t0 = performance.now();
let drawErrors = 0;
function loop() {
  // Schedule the next frame FIRST: a throwing draw must never be able to
  // stop the loop (that froze the game mid-flight once — a stale hover
  // index crashed drawCombat and rAF was never re-armed).
  requestAnimationFrame(loop);
  view.t = (performance.now() - t0) / 1000;
  if (view.flight && view.t - view.flight.t0 > view.flight.dur * 1.35) view.flight = null;
  try {
    draw();
    drawErrors = 0;
  } catch (err) {
    // Failsafe: drop transient presentation state and keep playing.
    drawErrors += 1;
    view.flight = null;
    ui.hover = -1; ui.selected = -1; ui.targeting = null;
    if (drawErrors === 1) console.error('draw recovered:', err);
  }
}

// Presentation reactions to fresh floaters: hit flash/shake, screen shake.
function reactToFloaters(before) {
  const c = run.combat;
  if (!c) return;
  for (let i = before; i < c.floaters.length; i++) {
    const f = c.floaters[i];
    const n = parseInt(f.text, 10);
    if (f.target === 'player') {
      if (f.kind === 'hurt' && Math.abs(n) >= 10) { view.shake = 5; view.shakeAt = view.t; }
    } else {
      view.hitAt.set(f.target, view.t);
      if (f.kind === 'dmg' && n >= 15) { view.shake = 4; view.shakeAt = view.t; }
    }
  }
}

function doPlay(i, targetIdx) {
  const c = run.combat;
  const copy = c.hand[i];
  const rect = view.cardRects[i];
  const before = c.floaters.length;
  const res = playCard(run, i, targetIdx);
  if (!res || !res.ok) return false;
  ui.hover = -1; // the hand just changed shape; a stale hover index must not survive it
  // card flight: from the hand slot to the target (or the courier for self cards)
  const kind = cardView(copy).kind;
  let tx = view.courierRect ? view.courierRect.x : view.W * 0.13;
  let ty = view.courierRect ? view.courierRect.y - 90 : view.H * 0.5;
  if (kind === 'serang' || kind === 'siasat') {
    const er = view.enemyRects[targetIdx] || view.enemyRects[0];
    if (er) { tx = er.x; ty = er.y - 70 * er.scale; }
  }
  view.flight = {
    copy,
    x0: rect ? rect.cx : view.W / 2, y0: rect ? rect.cy : view.H - 120,
    x1: tx, y1: ty, t0: view.t, dur: 0.38,
  };
  if (kind === 'serang') view.lungeAt = view.t;
  reactToFloaters(before);
  return true;
}

function tryPlayCard(i) {
  const c = run.combat;
  if (!c || !canPlay(run, i)) return;
  if (needsTarget(c.hand[i])) {
    if (ui.targeting === i) { doPlay(i, 0); ui.targeting = null; ui.selected = -1; }
    else { ui.targeting = i; ui.selected = i; }
  } else {
    doPlay(i, 0);
    ui.targeting = null; ui.selected = -1;
  }
}

function handleHit(hit) {
  if (!hit) return;
  switch (hit.action) {
    case 'start': run.screen = 'map'; break;
    case 'restart': run = newRun((run.seed + 1) >>> 0); run.screen = 'map'; ui.targeting = null; ui.restMode = null; break;
    case 'node': chooseNode(run, hit.data); ui.restMode = null; break;
    case 'card': tryPlayCard(hit.data); break;
    case 'enemy':
      if (ui.targeting !== null) { doPlay(ui.targeting, hit.data); ui.targeting = null; ui.selected = -1; }
      break;
    case 'endturn': {
      const before = run.combat ? run.combat.floaters.length : 0;
      endTurn(run);
      reactToFloaters(before);
      ui.targeting = null; ui.selected = -1; ui.hover = -1;
      break;
    }
    case 'draft': takeDraft(run, hit.data); break;
    case 'rest-heal': restAction(run, 'heal'); ui.restMode = null; break;
    case 'rest-remove-mode': ui.restMode = 'remove'; break;
    case 'rest-upgrade-mode': ui.restMode = 'upgrade'; break;
    case 'rest-remove': restAction(run, 'remove', hit.data); ui.restMode = null; break;
    case 'rest-upgrade': restAction(run, 'upgrade', hit.data); ui.restMode = null; break;
    case 'chest': takeChest(run); break;
    case 'event': resolveEvent(run, hit.data); break;
  }
}

function hitAt(x, y) {
  for (let i = view.hits.length - 1; i >= 0; i--) {
    const h = view.hits[i];
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
  }
  return null;
}

canvas.addEventListener('pointermove', (e) => {
  view.px = e.clientX; view.py = e.clientY;
  const h = hitAt(e.clientX, e.clientY);
  ui.hover = h && h.action === 'card' ? h.data : -1;
  view.hoverDraft = h && h.action === 'draft' ? h.data : -1;
  canvas.style.cursor = h ? 'pointer' : 'default';
});
canvas.addEventListener('pointerdown', (e) => {
  view.px = e.clientX; view.py = e.clientY;
  const h = hitAt(e.clientX, e.clientY);
  if (h && h.action === 'card') ui.hover = h.data; // touch: lift+tilt the touched card
  handleHit(h);
});
window.addEventListener('keydown', (e) => {
  if (run.screen === 'title' && (e.key === 'Enter' || e.key === ' ')) { run.screen = 'map'; return; }
  if (run.screen !== 'combat') return;
  if (e.key >= '1' && e.key <= '9') tryPlayCard(Number(e.key) - 1);
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    const before = run.combat ? run.combat.floaters.length : 0;
    endTurn(run);
    reactToFloaters(before);
    ui.targeting = null;
  }
  if (e.key === 'Escape') ui.targeting = null;
});

// ---------- staged screenshot states (deterministic) ----------
function stageShot(n) {
  run = newRun();
  view.t = 1.25; // fixed animation clock: breathing, glow and shine are deterministic
  view.staged = true;
  if (n === 1) {
    // Cover combat: act II elite road fight, mid-turn, combo about to fire.
    run.act = 1;
    run.relics = ['cap-besi', 'stempel-emas', 'anyaman'];
    run.deck = [
      { id: 'berantai', up: true }, { id: 'suratkilat', up: false }, { id: 'gempuran', up: false },
      { id: 'benteng', up: false }, { id: 'parang', up: false }, { id: 'tongkat', up: false },
      { id: 'perisaikarung', up: false }, { id: 'kopi', up: false }, { id: 'stempel', up: false },
      { id: 'karung', up: false }, { id: 'nasi', up: false }, { id: 'batu', up: false },
    ];
    run.hp = 52;
    run.pos = { row: 4, col: 1 };
    run.path = [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 1 }, { row: 3, col: 0 }, { row: 4, col: 1 }];
    const c = startCombat(run, 'tempur');
    c.enemies = [spawnEnemy('penjaga'), spawnEnemy('bandit')];
    c.enemies[0].hp = 31; c.enemies[0].mark = 2; c.enemies[0].intent = { k: 'atk', n: 12 };
    c.enemies[1].hp = 38; c.enemies[1].intent = { k: 'atk', n: 5, hits: 2 };
    c.turn = 3; c.energy = 2; c.block = 9; c.playedThisTurn = 3; c.comboFired = true;
    c.hand = [{ id: 'berantai', up: true }, { id: 'suratkilat', up: false }, { id: 'gempuran', up: false }, { id: 'benteng', up: false }, { id: 'parang', up: false }];
    c.drawPile = run.deck.slice(0, 6); c.discard = run.deck.slice(6, 9);
    c.floaters = [{ target: c.enemies[0], text: '18!', kind: 'dmg', dx: 74, dy: 8 }];
    c.log = ['RANTAI POS! Ambil 1 kartu.'];
    ui.hover = 0;
    view.px = view.W * 0.34; view.py = view.H * 0.72; // pointer pose: hovered card tilts toward it
    // a letter mid-flight to the marked guard, courier just lunged
    view.flight = {
      copy: { id: 'karung', up: false },
      x0: view.W * 0.44, y0: view.H * 0.74, x1: view.W * 0.645, y1: view.H * 0.40,
      t0: view.t - 0.09, dur: 0.38,
    };
    view.lungeAt = view.t - 0.2;
    view.hitAt.set(c.enemies[0], view.t - 0.2);
    run.screen = 'combat';
  } else if (n === 2) {
    run.act = 1;
    run.relics = ['cap-besi', 'peta-kulit'];
    run.hp = 58;
    run.path = [{ row: 0, col: 1 }, { row: 1, col: 1 }, { row: 2, col: 2 }, { row: 3, col: 1 }, { row: 4, col: 1 }];
    run.pos = { row: 4, col: 1 };
    for (const p of run.path) { const nd = p.row === run.map.rows.length ? run.map.boss : run.map.rows[p.row][p.col]; if (nd) nd.done = true; }
    run.screen = 'map';
    run.message = 'Ruas II: jalan bercabang menuju Ratu Banjir.';
  } else if (n === 3) {
    run.act = 0;
    run.hp = 47;
    run.deck = run.deck.concat([{ id: 'parang', up: false }, { id: 'segel', up: false }]);
    run.draft = [{ id: 'sakti', up: false }, { id: 'berantai', up: false }, { id: 'benteng', up: false }];
    view.hoverDraft = 0;
    view.px = view.W * 0.35; view.py = view.H * 0.55;
    run.screen = 'draft';
  } else if (n === 4) {
    run.act = 2;
    run.relics = ['cap-besi', 'lonceng', 'pena-baja', 'karung-tebal'];
    run.maxHp = 80; run.hp = 23;
    run.pos = { row: 8, col: 0 };
    run.path = [{ row: 0, col: 0 }, { row: 1, col: 0 }, { row: 2, col: 1 }, { row: 3, col: 1 }, { row: 4, col: 2 }, { row: 5, col: 1 }, { row: 6, col: 0 }, { row: 7, col: 1 }, { row: 8, col: 0 }];
    const c = startCombat(run, 'boss');
    c.enemies[0].hp = 61; c.enemies[0].phase = 2; c.enemies[0].intent = { k: 'atk', n: 18, hits: 2 }; c.enemies[0].mark = 3;
    c.turn = 6; c.energy = 3; c.block = 14; c.strength = 3; c.playedThisTurn = 1;
    c.hand = [{ id: 'kerajaan', up: false }, { id: 'gempuran', up: true }, { id: 'suratkilat', up: false }, { id: 'besi', up: false }, { id: 'arsip', up: false }];
    c.drawPile = run.deck.slice(0, 8); c.discard = run.deck.slice(8, 11);
    c.floaters = [{ target: c.enemies[0], text: '33!', kind: 'dmg', dx: -118, dy: 16 }];
    c.log = ['Gubernur Jalan Raya masuk FASE 2!'];
    view.lungeAt = view.t - 0.16;
    view.hitAt.set(c.enemies[0], view.t - 0.2);
    run.screen = 'combat';
  }
  draw();
}

const params = new URLSearchParams(location.search);
const shot = Number(params.get('shot') || 0);
if (shot >= 1 && shot <= 4) {
  stageShot(shot);
} else {
  loop();
}
