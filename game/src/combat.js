// Combat and run logic for JURU POS. Pure state transitions, no drawing:
// the renderer reads this state, and headless tests drive it directly.

import { CARDS, CARD_BY_ID, STARTER_DECK, cardView, needsTarget } from './cards.js';
import { ENEMIES, spawnEnemy } from './enemies.js';
import { ACTS, buildActMap, nodeAt, reachableNodes } from './runmap.js';
import { RELICS } from './relics.js';
import { makeRng, RUN_SEED } from './rng.js';

export const MAX_ENERGY = 3;
export const HAND_SIZE = 5;

export function newRun(seed = RUN_SEED) {
  const rng = makeRng(seed);
  const run = {
    rng, seed,
    hp: 80, maxHp: 80,
    deck: STARTER_DECK.map((id) => ({ id, up: false })),
    relics: [],
    act: 0, pos: null, path: [],
    map: buildActMap(rng, 0),
    stats: { nodes: 0, cardsPlayed: 0, damage: 0, turns: 0, kills: 0, drafts: 0 },
    screen: 'map',
    combat: null, draft: null, event: null, chest: null,
    message: 'Pilih pos berikutnya di jalan raya pos.',
  };
  return run;
}

function hasRelic(run, id) { return run.relics.includes(id); }

export function encounterFor(run, kind) {
  const tier = ACTS[run.act].tier;
  const pool = ENEMIES.filter((e) => e.tier <= tier && e.id !== 'anak-tikus');
  if (kind === 'boss') return [spawnEnemy(ACTS[run.act].boss)];
  if (kind === 'elite') {
    const elites = ENEMIES.filter((e) => e.elite || e.tier === Math.min(3, tier + 1));
    return [spawnEnemy(run.rng.pick(elites).id, 1.05)];
  }
  const n = run.rng.chance(0.4) ? 2 : 1;
  const out = [];
  for (let i = 0; i < n; i++) out.push(spawnEnemy(run.rng.pick(pool).id, 0.88 + run.act * 0.14));
  return out;
}

export function startCombat(run, kind) {
  const enemies = encounterFor(run, kind);
  const c = {
    kind, enemies, turn: 0,
    drawPile: run.rng.shuffle(run.deck),
    hand: [], discard: [],
    energy: MAX_ENERGY, block: hasRelic(run, 'anyaman') ? 6 : 0,
    strength: 0, weak: 0, sick: 0, keepBlock: false,
    playedThisTurn: 0, comboFired: false, jimatUsed: false,
    log: [], floaters: [], over: false, won: false,
  };
  run.combat = c;
  run.screen = 'combat';
  beginPlayerTurn(run, true);
  return c;
}

function drawCards(run, n) {
  const c = run.combat;
  for (let i = 0; i < n; i++) {
    if (c.drawPile.length === 0) {
      if (c.discard.length === 0) return;
      c.drawPile = run.rng.shuffle(c.discard);
      c.discard = [];
    }
    c.hand.push(c.drawPile.pop());
  }
}

function beginPlayerTurn(run, first = false) {
  const c = run.combat;
  c.turn += 1;
  run.stats.turns += 1;
  if (!c.keepBlock) c.block = first ? c.block : 0;
  c.keepBlock = false;
  c.energy = MAX_ENERGY;
  if (first && hasRelic(run, 'cap-besi')) c.energy += 1;
  if (c.turn % 3 === 0 && hasRelic(run, 'kopi-cadangan')) c.energy += 1;
  c.playedThisTurn = 0;
  c.comboFired = false;
  if (c.sick > 0) {
    run.hp -= c.sick;
    c.log.push(`Sakit menggerogoti ${c.sick} HP.`);
    c.sick = Math.max(0, c.sick - 1);
    if (run.hp <= 0) { run.hp = 0; c.over = true; run.screen = 'over'; return; }
  }
  let draw = HAND_SIZE;
  if (first && hasRelic(run, 'kantong-kulit')) draw += 1;
  drawCards(run, draw);
  for (const e of c.enemies) e.intentCut = 0;
}

export function comboThreshold(run) { return hasRelic(run, 'lonceng') ? 2 : 3; }

function damageEnemy(run, e, amount) {
  const c = run.combat;
  let dmg = amount + c.strength + (hasRelic(run, 'pena-baja') ? 1 : 0);
  if (c.weak > 0) dmg = Math.floor(dmg * 0.75);
  if (e.mark > 0) dmg = Math.floor(dmg * 1.5);
  const blocked = Math.min(e.block, dmg);
  e.block -= blocked;
  const real = dmg - blocked;
  e.hp -= real;
  run.stats.damage += real;
  c.floaters.push({ target: e, text: real > 0 ? `${real}!` : 'blok', kind: real > 0 ? 'dmg' : 'block' });
  if (e.hp <= 0 && !e.dead) { e.dead = true; run.stats.kills += 1; }
  return e.dead;
}

function addMark(run, e, n) {
  e.mark += n + (hasRelic(run, 'stempel-emas') ? 1 : 0);
}

export function canPlay(run, handIdx) {
  const c = run.combat;
  if (!c || c.over) return false;
  const copy = c.hand[handIdx];
  if (!copy) return false;
  return cardView(copy).cost <= c.energy;
}

export function playCard(run, handIdx, targetIdx = 0) {
  const c = run.combat;
  if (!canPlay(run, handIdx)) return { ok: false, why: 'energi kurang' };
  const copy = c.hand[handIdx];
  const view = cardView(copy);
  const alive = c.enemies.filter((e) => !e.dead);
  let target = c.enemies[targetIdx];
  if (!target || target.dead) target = alive[0];
  c.energy -= view.cost;
  c.hand.splice(handIdx, 1);
  c.playedThisTurn += 1;
  run.stats.cardsPlayed += 1;
  let killed = false;
  for (const f of view.fx) {
    switch (f.t) {
      case 'dmg': for (let h = 0; h < (f.hits || 1); h++) killed = damageEnemy(run, target, f.n) || killed; break;
      case 'dmgChain': killed = damageEnemy(run, target, f.n + (c.playedThisTurn >= 2 ? f.bonus : 0)) || killed; break;
      case 'dmgAll': for (const e of alive) killed = damageEnemy(run, e, f.n) || killed; break;
      case 'block': c.block += f.n; break;
      case 'blockPerHand': c.block += f.n * c.hand.length; break;
      case 'keepBlock': c.keepBlock = true; break;
      case 'heal': run.hp = Math.min(run.maxHp, run.hp + f.n); break;
      case 'draw': drawCards(run, f.n); break;
      case 'drawIfKill': if (killed) drawCards(run, f.n); break;
      case 'drawIfThreat': if (alive.some((e) => e.intent.k === 'atk')) drawCards(run, f.n); break;
      case 'energy': c.energy += f.n; break;
      case 'mark': addMark(run, target, f.n); break;
      case 'markChain': {
        const wasMarked = target.mark > 0;
        addMark(run, target, f.n);
        if (wasMarked) { c.energy += 1; c.log.push('Stempel kedua gratis! +1 energi.'); }
        break;
      }
      case 'markAll': for (const e of alive) addMark(run, e, f.n); break;
      case 'weak': target.weak += f.n; break;
      case 'weakenIntent': target.intentCut += f.n; break;
      case 'strength': c.strength += f.n; break;
    }
  }
  c.discard.push(copy);
  if (!c.comboFired && c.playedThisTurn >= comboThreshold(run)) {
    c.comboFired = true;
    drawCards(run, 1);
    c.log.push('RANTAI POS! Ambil 1 kartu.');
  }
  c.enemies = c.enemies.filter((e) => !e.dead || e.boss);
  if (c.enemies.every((e) => e.dead)) return winCombat(run);
  return { ok: true };
}

function enemyAct(run, e) {
  const c = run.combat;
  const it = e.intent;
  const hitPlayer = (n) => {
    let dmg = n + e.strength - e.intentCut;
    if (e.weak > 0) dmg = Math.floor(dmg * 0.75);
    dmg = Math.max(0, dmg);
    const blocked = Math.min(c.block, dmg);
    c.block -= blocked;
    run.hp -= dmg - blocked;
    c.floaters.push({ target: 'player', text: dmg - blocked > 0 ? `-${dmg - blocked}` : 'blok', kind: 'hurt' });
  };
  switch (it.k) {
    case 'atk': for (let h = 0; h < (it.hits || 1); h++) hitPlayer(it.n); break;
    case 'block': e.block += it.n; break;
    case 'buff': e.strength += it.n; break;
    case 'summon': if (c.enemies.filter((x) => !x.dead).length < 3) c.enemies.push(spawnEnemy(it.who)); break;
    case 'sick': if (!(hasRelic(run, 'jimat') && !c.jimatUsed)) c.sick += it.n; else c.jimatUsed = true; break;
    case 'weaken': if (!(hasRelic(run, 'jimat') && !c.jimatUsed)) c.weak += it.n; else c.jimatUsed = true; break;
    case 'steal': if (c.hand.length) c.discard.push(c.hand.splice(run.rng.int(c.hand.length), 1)[0]); break;
  }
  if (e.weak > 0) e.weak -= 1;
  if (e.mark > 0) e.mark -= 1;
  e.step += 1;
  if (e.boss && e.phase === 1 && e.hp <= e.maxHp / 2 && e.phase2) {
    e.phase = 2; e.step = 0;
    c.log.push(`${e.name} masuk FASE 2!`);
  }
  const pat = e.phase === 2 && e.phase2 ? e.phase2 : e.pattern;
  e.intent = pat[e.step % pat.length];
}

export function endTurn(run) {
  const c = run.combat;
  if (!c || c.over) return;
  c.floaters = [];
  c.discard.push(...c.hand);
  c.hand = [];
  for (const e of c.enemies) if (!e.dead) e.block = 0;
  for (const e of c.enemies) {
    if (e.dead) continue;
    enemyAct(run, e);
    if (run.hp <= 0) { run.hp = 0; c.over = true; run.screen = 'over'; return; }
  }
  c.enemies = c.enemies.filter((e) => !e.dead);
  if (c.enemies.length === 0) return winCombat(run);
  if (c.weak > 0) c.weak -= 1;
  beginPlayerTurn(run);
}

function winCombat(run) {
  const c = run.combat;
  c.over = true; c.won = true;
  if (hasRelic(run, 'kuda-cadangan')) run.hp = Math.min(run.maxHp, run.hp + 3);
  if (c.kind === 'elite' && hasRelic(run, 'peta-kulit')) run.hp = Math.min(run.maxHp, run.hp + 6);
  if (c.kind === 'boss') {
    if (run.act >= 2) { run.screen = 'victory'; return { ok: true, won: 'run' }; }
    run.act += 1;
    run.map = buildActMap(run.rng, run.act);
    run.pos = null; run.path = [];
    run.hp = Math.min(run.maxHp, run.hp + 20);
    run.screen = 'map';
    run.message = `${ACTS[run.act].name}. Jalan berlanjut!`;
    return { ok: true, won: 'act' };
  }
  run.draft = draftOptions(run, c.kind === 'elite');
  run.screen = 'draft';
  return { ok: true, won: 'combat' };
}

export function draftOptions(run, elite = false) {
  const n = hasRelic(run, 'buku-laporan') ? 4 : 3;
  const opts = [];
  const seen = new Set();
  while (opts.length < n) {
    const rare = run.rng.chance(elite ? 0.3 : 0.12);
    const pool = CARDS.filter((cd) => (rare ? cd.rarity === 'langka' : cd.rarity === 'biasa'));
    const pick = run.rng.pick(pool);
    if (seen.has(pick.id)) continue;
    seen.add(pick.id);
    opts.push({ id: pick.id, up: false });
  }
  return opts;
}

export function takeDraft(run, idx) {
  if (idx >= 0 && run.draft && run.draft[idx]) {
    run.deck.push(run.draft[idx]);
    run.stats.drafts += 1;
  }
  run.draft = null;
  run.screen = 'map';
  run.message = 'Surat baru masuk kantong. Pilih pos berikutnya.';
}

export function chooseNode(run, dest) {
  const legal = reachableNodes(run.map, run.pos);
  if (!legal.some((d) => d.row === dest.row && d.col === dest.col)) return false;
  run.pos = dest;
  run.path.push(dest);
  const node = nodeAt(run.map, dest);
  node.done = true;
  run.stats.nodes += 1;
  switch (node.kind) {
    case 'tempur': case 'elite': case 'boss': startCombat(run, node.kind); break;
    case 'istirahat': run.screen = 'rest'; break;
    case 'peti': {
      const pool = RELICS.filter((r) => !run.relics.includes(r.id));
      run.chest = pool.length ? run.rng.pick(pool) : null;
      run.screen = 'chest';
      break;
    }
    case 'peristiwa': run.event = makeEvent(run); run.screen = 'event'; break;
  }
  return true;
}

const EVENTS = [
  { title: 'Sumur Tua di Pinggir Jalan', text: 'Airnya jernih. Minum sepuasnya, atau isi kantong surat dengan salinan peta lama?',
    a: { label: 'Minum: pulihkan 8 HP', fx: (run) => { run.hp = Math.min(run.maxHp, run.hp + 8); } },
    b: { label: 'Salin peta: tingkatkan 1 kartu acak', fx: (run) => { const c = run.rng.pick(run.deck.filter((x) => !x.up)); if (c) c.up = true; } } },
  { title: 'Kuli Pikul yang Kelelahan', text: 'Ia menawarkan tenaganya mengangkat karungmu, atau kau beri dia bekalmu.',
    a: { label: 'Dibantu: buang 1 kartu acak dari deck', fx: (run) => { run.deck.splice(run.rng.int(run.deck.length), 1); } },
    b: { label: 'Beri bekal: -4 HP, dapat kartu langka', fx: (run) => { run.hp -= 4; run.deck.push({ id: run.rng.pick(CARDS.filter((c) => c.rarity === 'langka')).id, up: false }); } } },
  { title: 'Pos Kosong Tanpa Penjaga', text: 'Di meja ada cap cadangan dan tumpukan surat belum terkirim.',
    a: { label: 'Ambil cap: kartu Stempel Berantai+', fx: (run) => { run.deck.push({ id: 'berantai', up: true }); } },
    b: { label: 'Kirim surat: pulihkan 5 HP, ambil Surat Kilat', fx: (run) => { run.hp = Math.min(run.maxHp, run.hp + 5); run.deck.push({ id: 'suratkilat', up: false }); } } },
];

function makeEvent(run) { return run.rng.pick(EVENTS); }

export function resolveEvent(run, which) {
  const ev = run.event;
  if (!ev) return;
  ev[which].fx(run);
  if (run.hp <= 0) { run.hp = 0; run.screen = 'over'; return; }
  run.event = null;
  run.screen = 'map';
  run.message = 'Perjalanan berlanjut.';
}

export function restAction(run, action, deckIdx = -1) {
  if (action === 'heal') run.hp = Math.min(run.maxHp, run.hp + Math.round(run.maxHp * 0.4));
  if (action === 'remove' && deckIdx >= 0 && run.deck.length > 5) run.deck.splice(deckIdx, 1);
  if (action === 'upgrade' && deckIdx >= 0 && run.deck[deckIdx]) run.deck[deckIdx].up = true;
  run.screen = 'map';
  run.message = 'Sudah istirahat. Pilih pos berikutnya.';
}

export function takeChest(run) {
  if (run.chest) {
    run.relics.push(run.chest.id);
    if (run.chest.id === 'karung-tebal') { run.maxHp += 10; run.hp += 10; }
  }
  run.chest = null;
  run.screen = 'map';
  run.message = 'Relic baru di kantong. Pilih pos berikutnya.';
}

export { needsTarget };
