// Enemies of the postal road: 11 kinds and 3 bosses.
// Each follows an intent pattern the player can read before the hit lands.
// Intent kinds: atk (n, hits), block, buff (+strength), summon, sick (poison stacks),
// steal (player discards), weaken (player attacks -25%).

export const ENEMIES = [
  { id: 'mandor', name: 'Mandor Pos', hp: 34, art: 'mandor', tier: 1,
    pattern: [{ k: 'atk', n: 7 }, { k: 'block', n: 8 }, { k: 'atk', n: 9 }] },
  { id: 'perampok', name: 'Perampok Pos', hp: 30, art: 'perampok', tier: 1,
    pattern: [{ k: 'atk', n: 6 }, { k: 'steal' }, { k: 'atk', n: 10 }] },
  { id: 'anjing', name: 'Anjing Liar', hp: 22, art: 'anjing', tier: 1,
    pattern: [{ k: 'atk', n: 3, hits: 2 }, { k: 'atk', n: 5 }] },
  { id: 'tikus', name: 'Tikus Wabah', hp: 24, art: 'tikus', tier: 1,
    pattern: [{ k: 'sick', n: 2 }, { k: 'atk', n: 4 }, { k: 'summon', who: 'anak-tikus' }] },
  { id: 'anak-tikus', name: 'Anak Tikus', hp: 10, art: 'tikus', tier: 1,
    pattern: [{ k: 'atk', n: 3 }] },
  { id: 'banjir', name: 'Banjir Bandang', hp: 40, art: 'banjir', tier: 2,
    pattern: [{ k: 'atk', n: 8 }, { k: 'atk', n: 12 }, { k: 'block', n: 10 }] },
  { id: 'penjaga', name: 'Penjaga Jembatan', hp: 44, art: 'penjaga', tier: 2,
    pattern: [{ k: 'block', n: 10 }, { k: 'buff', n: 2 }, { k: 'atk', n: 11 }] },
  { id: 'pajak', name: 'Petugas Pajak', hp: 36, art: 'pajak', tier: 2,
    pattern: [{ k: 'buff', n: 2 }, { k: 'atk', n: 8 }, { k: 'steal' }] },
  { id: 'bandit', name: 'Bandit Berkuda', hp: 38, art: 'bandit', tier: 2,
    pattern: [{ k: 'atk', n: 5, hits: 2 }, { k: 'atk', n: 12 }] },
  { id: 'ular', name: 'Ular Sawah', hp: 32, art: 'ular', tier: 2,
    pattern: [{ k: 'sick', n: 3 }, { k: 'atk', n: 7 }] },
  { id: 'hantu', name: 'Hantu Pos', hp: 42, art: 'hantu', tier: 3,
    pattern: [{ k: 'weaken', n: 2 }, { k: 'atk', n: 13 }, { k: 'block', n: 12 }] },
  { id: 'kepala', name: 'Kepala Perampok', hp: 58, art: 'kepala', tier: 3, elite: true,
    pattern: [{ k: 'summon', who: 'perampok' }, { k: 'atk', n: 14 }, { k: 'buff', n: 3 }] },
];

export const BOSSES = [
  { id: 'boss1', name: 'Mandor Besar Megamendung', hp: 78, art: 'boss-mandor', boss: true,
    pattern: [{ k: 'atk', n: 11 }, { k: 'summon', who: 'mandor' }, { k: 'atk', n: 7, hits: 2 }, { k: 'block', n: 14 }],
    phase2: [{ k: 'atk', n: 14 }, { k: 'atk', n: 8, hits: 2 }, { k: 'buff', n: 3 }] },
  { id: 'boss2', name: 'Ratu Banjir Alas Roban', hp: 105, art: 'boss-banjir', boss: true,
    pattern: [{ k: 'atk', n: 13 }, { k: 'sick', n: 3 }, { k: 'atk', n: 9, hits: 2 }, { k: 'block', n: 16 }],
    phase2: [{ k: 'atk', n: 18 }, { k: 'sick', n: 4 }, { k: 'atk', n: 12, hits: 2 }] },
  { id: 'boss3', name: 'Gubernur Jalan Raya', hp: 115, art: 'boss-gubernur', boss: true,
    pattern: [{ k: 'atk', n: 15 }, { k: 'buff', n: 3 }, { k: 'atk', n: 10, hits: 2 }, { k: 'steal' }],
    phase2: [{ k: 'atk', n: 15, hits: 2 }, { k: 'summon', who: 'penjaga' }, { k: 'atk', n: 19 }] },
];

export const ENEMY_BY_ID = Object.fromEntries([...ENEMIES, ...BOSSES].map((e) => [e.id, e]));

export function spawnEnemy(id, hpScale = 1) {
  const def = ENEMY_BY_ID[id];
  const hp = Math.round(def.hp * hpScale);
  return {
    id: def.id, name: def.name, art: def.art, boss: !!def.boss, elite: !!def.elite,
    hp, maxHp: hp, block: 0, strength: 0, mark: 0, weak: 0,
    pattern: def.pattern, phase2: def.phase2 || null, phase: 1, step: 0,
    intent: def.pattern[0], intentCut: 0,
  };
}

export function intentText(intent) {
  switch (intent.k) {
    case 'atk': return intent.hits ? `⚔ ${intent.n}×${intent.hits}` : `⚔ ${intent.n}`;
    case 'block': return `🛡 ${intent.n}`;
    case 'buff': return `⬆ +${intent.n}`;
    case 'summon': return '👥 Panggil';
    case 'sick': return `☠ Sakit ${intent.n}`;
    case 'steal': return '✋ Rampas';
    case 'weaken': return `🌫 Lemah ${intent.n}`;
    default: return '?';
  }
}

export function intentColor(intent) {
  if (intent.k === 'atk') return '#e0483a';
  if (intent.k === 'block') return '#4a90c4';
  if (intent.k === 'buff') return '#e0a83a';
  return '#9a6ad4';
}
