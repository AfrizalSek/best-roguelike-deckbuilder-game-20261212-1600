// The postal road map: 3 stretches (ruas), 8 rows each, branching nodes.
// Node kinds: tempur (fight), elite, istirahat (rest), peti (chest), peristiwa (event), boss.

export const ACTS = [
  { name: 'Ruas I — Anyer ke Bogor', boss: 'boss1', tier: 1 },
  { name: 'Ruas II — Bogor ke Semarang', boss: 'boss2', tier: 2 },
  { name: 'Ruas III — Semarang ke Panarukan', boss: 'boss3', tier: 3 },
];

export const NODE_INFO = {
  tempur: { icon: '⚔', label: 'Tempur' },
  elite: { icon: '💀', label: 'Elite' },
  istirahat: { icon: '🏠', label: 'Pos Istirahat' },
  peti: { icon: '📦', label: 'Peti Pos' },
  peristiwa: { icon: '❓', label: 'Peristiwa' },
  boss: { icon: '👑', label: 'BOSS' },
  mulai: { icon: '✉', label: 'Mulai' },
};

const ROW_KINDS = [
  ['tempur'],
  ['tempur', 'tempur', 'peristiwa'],
  ['tempur', 'peti', 'tempur'],
  ['elite', 'tempur', 'istirahat'],
  ['tempur', 'peristiwa', 'tempur'],
  ['istirahat', 'elite', 'tempur'],
  ['peti', 'tempur', 'peristiwa'],
  ['istirahat', 'tempur', 'elite'],
];

export function buildActMap(rng, actIdx) {
  const rows = [];
  for (let r = 0; r < ROW_KINDS.length; r++) {
    const kinds = rng.shuffle(ROW_KINDS[r]);
    const count = r === 0 ? 2 : rng.range(2, 3);
    const row = [];
    for (let i = 0; i < count; i++) {
      row.push({ kind: kinds[i % kinds.length], row: r, col: i, next: [], done: false });
    }
    rows.push(row);
  }
  // link each node to 1-2 nodes in the next row (nearest columns first)
  for (let r = 0; r < rows.length - 1; r++) {
    for (const node of rows[r]) {
      const targets = rows[r + 1]
        .map((n, i) => ({ i, d: Math.abs(n.col - node.col) }))
        .sort((a, b) => a.d - b.d);
      node.next.push(targets[0].i);
      if (targets.length > 1 && rng.chance(0.55)) node.next.push(targets[1].i);
    }
    // make sure every next-row node is reachable
    const reached = new Set(rows[r].flatMap((n) => n.next));
    rows[r + 1].forEach((n, i) => {
      if (!reached.has(i)) rows[r][rng.int(rows[r].length)].next.push(i);
    });
  }
  const boss = { kind: 'boss', row: rows.length, col: 0, next: [], done: false };
  for (const node of rows[rows.length - 1]) node.next = [0];
  return { act: actIdx, rows, boss };
}

export function reachableNodes(map, pos) {
  if (!pos) return map.rows[0].map((_, i) => ({ row: 0, col: i }));
  const cur = pos.row === map.rows.length ? map.boss : map.rows[pos.row][pos.col];
  if (pos.row === map.rows.length) return [];
  if (pos.row === map.rows.length - 1) return [{ row: map.rows.length, col: 0 }];
  return cur.next.map((c) => ({ row: pos.row + 1, col: c }));
}

export function nodeAt(map, pos) {
  return pos.row === map.rows.length ? map.boss : map.rows[pos.row][pos.col];
}
