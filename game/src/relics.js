// Relics of the postal road: 12 keepsakes that bend the rules of a run.

export const RELICS = [
  { id: 'cap-besi', name: 'Cap Pos Besi', icon: '🔩', text: '+1 energi di giliran pertama tiap tempur.' },
  { id: 'kantong-kulit', name: 'Kantong Kulit', icon: '👜', text: 'Ambil +1 kartu di giliran pertama.' },
  { id: 'kuda-cadangan', name: 'Kuda Cadangan', icon: '🐴', text: 'Pulihkan 3 HP sesudah menang tempur.' },
  { id: 'buku-laporan', name: 'Buku Laporan', icon: '📒', text: 'Pilihan draft 4 kartu, bukan 3.' },
  { id: 'stempel-emas', name: 'Stempel Emas', icon: '🥇', text: 'Setiap Tercap yang kau beri +1 tumpukan.' },
  { id: 'anyaman', name: 'Perisai Anyaman', icon: '🧺', text: 'Mulai tempur dengan Blok 6.' },
  { id: 'kopi-cadangan', name: 'Kopi Cadangan', icon: '☕', text: '+1 energi tiap giliran ke-3.' },
  { id: 'peta-kulit', name: 'Peta Kulit', icon: '🗺', text: 'Menang elite memulihkan 6 HP.' },
  { id: 'jimat', name: 'Jimat Pos', icon: '🧿', text: 'Debuff pertama tiap tempur dibatalkan.' },
  { id: 'karung-tebal', name: 'Karung Tebal', icon: '🎒', text: 'HP maksimum +10.' },
  { id: 'pena-baja', name: 'Pena Baja', icon: '🖋', text: 'Semua seranganmu +1.' },
  { id: 'lonceng', name: 'Lonceng Pos', icon: '🔔', text: 'Rantai Pos aktif di kartu ke-2 (bukan ke-3).' },
];

export const RELIC_BY_ID = Object.fromEntries(RELICS.map((r) => [r.id, r]));
