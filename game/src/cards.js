// The letter pool of JURU POS: 36 cards in 4 kinds.
// Serang hits, Tahan blocks, Siasat bends the rules, Bekal keeps the courier alive.
// `fx` lists the effects in order; `up` is what the upgraded (+) copy adds.

export const CARD_KINDS = {
  serang: { label: 'SERANG', color: '#b3372a', dark: '#7e2318' },
  tahan: { label: 'TAHAN', color: '#2e5f8a', dark: '#1d4062' },
  siasat: { label: 'SIASAT', color: '#6b4a9e', dark: '#47306e' },
  bekal: { label: 'BEKAL', color: '#3d7a3a', dark: '#285425' },
};

export const CARDS = [
  // ---- SERANG ----
  { id: 'tongkat', name: 'Pukulan Tongkat', kind: 'serang', cost: 1, rarity: 'biasa', art: 'tongkat',
    text: 'Serang 6.', fx: [{ t: 'dmg', n: 6 }], up: { dmg: 3 } },
  { id: 'karung', name: 'Hantaman Karung', kind: 'serang', cost: 1, rarity: 'biasa', art: 'karung',
    text: 'Serang 8.', fx: [{ t: 'dmg', n: 8 }], up: { dmg: 3 } },
  { id: 'pena', name: 'Tusukan Pena', kind: 'serang', cost: 0, rarity: 'biasa', art: 'pena',
    text: 'Serang 3. Jika membunuh, ambil 1 kartu.', fx: [{ t: 'dmg', n: 3 }, { t: 'drawIfKill', n: 1 }], up: { dmg: 2 } },
  { id: 'batu', name: 'Lempar Batu', kind: 'serang', cost: 1, rarity: 'biasa', art: 'batu',
    text: 'Serang 5 dua kali.', fx: [{ t: 'dmg', n: 5, hits: 2 }], up: { dmg: 2 } },
  { id: 'kuda', name: 'Tendangan Kuda', kind: 'serang', cost: 2, rarity: 'biasa', art: 'kuda',
    text: 'Serang 14.', fx: [{ t: 'dmg', n: 14 }], up: { dmg: 5 } },
  { id: 'parang', name: 'Tebasan Parang', kind: 'serang', cost: 2, rarity: 'biasa', art: 'parang',
    text: 'Serang 11. Beri Tercap 1.', fx: [{ t: 'dmg', n: 11 }, { t: 'mark', n: 1 }], up: { dmg: 3, mark: 1 } },
  { id: 'kilatpos', name: 'Serangan Kilat Pos', kind: 'serang', cost: 1, rarity: 'biasa', art: 'kilat',
    text: 'Serang 7. Jika kartu ke-2+ giliran ini, +5.', fx: [{ t: 'dmgChain', n: 7, bonus: 5 }], up: { dmg: 3 } },
  { id: 'beruntun', name: 'Pukulan Beruntun', kind: 'serang', cost: 1, rarity: 'biasa', art: 'tinju',
    text: 'Serang 4 tiga kali.', fx: [{ t: 'dmg', n: 4, hits: 3 }], up: { dmg: 1 } },
  { id: 'gempuran', name: 'Gempuran Pos', kind: 'serang', cost: 3, rarity: 'biasa', art: 'gempur',
    text: 'Serang 22.', fx: [{ t: 'dmg', n: 22 }], up: { dmg: 7 } },
  // ---- TAHAN ----
  { id: 'perisaikarung', name: 'Perisai Karung', kind: 'tahan', cost: 1, rarity: 'biasa', art: 'karung',
    text: 'Blok 5.', fx: [{ t: 'block', n: 5 }], up: { block: 3 } },
  { id: 'berlindung', name: 'Berlindung di Pos', kind: 'tahan', cost: 1, rarity: 'biasa', art: 'pos',
    text: 'Blok 7.', fx: [{ t: 'block', n: 7 }], up: { block: 3 } },
  { id: 'mundur', name: 'Langkah Mundur', kind: 'tahan', cost: 0, rarity: 'biasa', art: 'kaki',
    text: 'Blok 3.', fx: [{ t: 'block', n: 3 }], up: { block: 2 } },
  { id: 'tembok', name: 'Tembok Batu', kind: 'tahan', cost: 2, rarity: 'biasa', art: 'tembok',
    text: 'Blok 12.', fx: [{ t: 'block', n: 12 }], up: { block: 5 } },
  { id: 'gerbang', name: 'Jaga Gerbang', kind: 'tahan', cost: 1, rarity: 'biasa', art: 'gerbang',
    text: 'Blok 6. Jika ada musuh menyerang, ambil 1 kartu.', fx: [{ t: 'block', n: 6 }, { t: 'drawIfThreat', n: 1 }], up: { block: 3 } },
  { id: 'benteng', name: 'Benteng Surat', kind: 'tahan', cost: 2, rarity: 'biasa', art: 'benteng',
    text: 'Blok 14.', fx: [{ t: 'block', n: 14 }], up: { block: 5 } },
  { id: 'besi', name: 'Perisai Besi', kind: 'tahan', cost: 2, rarity: 'langka', art: 'perisai',
    text: 'Blok 16. Blok tidak hilang giliran depan.', fx: [{ t: 'block', n: 16 }, { t: 'keepBlock' }], up: { block: 6 } },
  // ---- SIASAT ----
  { id: 'stempel', name: 'Stempel Resmi', kind: 'siasat', cost: 1, rarity: 'biasa', art: 'stempel',
    text: 'Beri Tercap 2. Musuh Tercap menerima +50% serangan.', fx: [{ t: 'mark', n: 2 }], up: { mark: 1 } },
  { id: 'berantai', name: 'Stempel Berantai', kind: 'siasat', cost: 1, rarity: 'biasa', art: 'rantai',
    text: 'Beri Tercap 1. Jika musuh sudah Tercap, dapat 1 energi (stempel kedua gratis!).', fx: [{ t: 'markChain', n: 1 }], up: { mark: 1 } },
  { id: 'suratkilat', name: 'Surat Kilat', kind: 'siasat', cost: 0, rarity: 'biasa', art: 'kilat',
    text: 'Ambil 2 kartu. Dapat 1 energi.', fx: [{ t: 'draw', n: 2 }, { t: 'energy', n: 1 }], up: { draw: 1 } },
  { id: 'bacapeta', name: 'Baca Peta', kind: 'siasat', cost: 1, rarity: 'biasa', art: 'peta',
    text: 'Ambil 3 kartu.', fx: [{ t: 'draw', n: 3 }], up: { draw: 1 } },
  { id: 'tipu', name: 'Tipu Muslihat', kind: 'siasat', cost: 1, rarity: 'biasa', art: 'topeng',
    text: 'Serangan musuh ini -4 giliran ini. Ambil 1 kartu.', fx: [{ t: 'weakenIntent', n: 4 }, { t: 'draw', n: 1 }], up: { weaken: 2 } },
  { id: 'tinta', name: 'Tinta Tumpah', kind: 'siasat', cost: 1, rarity: 'biasa', art: 'tinta',
    text: 'Beri Lemah 2 (serangan musuh -25%).', fx: [{ t: 'weak', n: 2 }], up: { weak: 1 } },
  { id: 'segel', name: 'Segel Pos', kind: 'siasat', cost: 2, rarity: 'biasa', art: 'segel',
    text: 'Semua musuh Tercap 3.', fx: [{ t: 'markAll', n: 3 }], up: { mark: 1 } },
  { id: 'bendera', name: 'Isyarat Bendera', kind: 'siasat', cost: 1, rarity: 'biasa', art: 'bendera',
    text: 'Dapat 2 energi.', fx: [{ t: 'energy', n: 2 }], up: { energy: 1 } },
  { id: 'salin', name: 'Salin Surat', kind: 'siasat', cost: 1, rarity: 'biasa', art: 'salin',
    text: 'Blok 2 untuk tiap kartu di tangan.', fx: [{ t: 'blockPerHand', n: 2 }], up: { block: 1 } },
  // ---- BEKAL ----
  { id: 'nasi', name: 'Nasi Bungkus', kind: 'bekal', cost: 1, rarity: 'biasa', art: 'nasi',
    text: 'Pulihkan 4 HP.', fx: [{ t: 'heal', n: 4 }], up: { heal: 2 } },
  { id: 'kopi', name: 'Kopi Tubruk', kind: 'bekal', cost: 0, rarity: 'biasa', art: 'kopi',
    text: 'Dapat 1 energi. Ambil 1 kartu.', fx: [{ t: 'energy', n: 1 }, { t: 'draw', n: 1 }], up: { draw: 1 } },
  { id: 'bekalkering', name: 'Bekal Kering', kind: 'bekal', cost: 1, rarity: 'biasa', art: 'bekal',
    text: 'Pulihkan 3 HP. Blok 5.', fx: [{ t: 'heal', n: 3 }, { t: 'block', n: 5 }], up: { heal: 2, block: 2 } },
  { id: 'obat', name: 'Obat Tradisional', kind: 'bekal', cost: 2, rarity: 'biasa', art: 'obat',
    text: 'Pulihkan 9 HP.', fx: [{ t: 'heal', n: 9 }], up: { heal: 4 } },
  { id: 'minyak', name: 'Minyak Urut', kind: 'bekal', cost: 1, rarity: 'biasa', art: 'minyak',
    text: 'Pulihkan 2 HP. Ambil 2 kartu.', fx: [{ t: 'heal', n: 2 }, { t: 'draw', n: 2 }], up: { heal: 2 } },
  { id: 'kantong', name: 'Kantong Cadangan', kind: 'bekal', cost: 1, rarity: 'biasa', art: 'kantong',
    text: 'Ambil 2 kartu.', fx: [{ t: 'draw', n: 2 }], up: { draw: 1 } },
  { id: 'kudasegar', name: 'Kuda Segar', kind: 'bekal', cost: 2, rarity: 'biasa', art: 'kuda',
    text: 'Dapat 2 energi. Ambil 1 kartu.', fx: [{ t: 'energy', n: 2 }, { t: 'draw', n: 1 }], up: { energy: 1 } },
  // ---- LANGKA ----
  { id: 'sakti', name: 'Surat Sakti', kind: 'siasat', cost: 2, rarity: 'langka', art: 'sakti',
    text: 'Semua musuh kena 8. Semua Tercap 1.', fx: [{ t: 'dmgAll', n: 8 }, { t: 'markAll', n: 1 }], up: { dmg: 3 } },
  { id: 'kerajaan', name: 'Cap Kerajaan', kind: 'siasat', cost: 3, rarity: 'langka', art: 'mahkota',
    text: 'Seranganmu +3 selamanya (tempur ini). Blok 8.', fx: [{ t: 'strength', n: 3 }, { t: 'block', n: 8 }], up: { strength: 1 } },
  { id: 'titah', name: 'Titah Pos', kind: 'siasat', cost: 2, rarity: 'langka', art: 'titah',
    text: 'Ambil 3 kartu. Dapat 1 energi.', fx: [{ t: 'draw', n: 3 }, { t: 'energy', n: 1 }], up: { draw: 1 } },
  { id: 'arsip', name: 'Arsip Agung', kind: 'bekal', cost: 3, rarity: 'langka', art: 'arsip',
    text: 'Pulihkan 6 HP. Blok 12. Ambil 2 kartu.', fx: [{ t: 'heal', n: 6 }, { t: 'block', n: 12 }, { t: 'draw', n: 2 }], up: { heal: 3, block: 4 } },
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

export const STARTER_DECK = [
  'tongkat', 'tongkat', 'tongkat', 'karung',
  'perisaikarung', 'perisaikarung', 'perisaikarung', 'berlindung',
  'stempel', 'suratkilat',
];

// Resolve a card copy {id, up} into display numbers with upgrade applied.
export function cardView(copy) {
  const base = CARD_BY_ID[copy.id];
  const fx = base.fx.map((f) => ({ ...f }));
  if (copy.up && base.up) {
    for (const f of fx) {
      if (f.t === 'dmg' || f.t === 'dmgChain' || f.t === 'dmgAll') f.n += base.up.dmg || 0;
      if (f.t === 'block' || f.t === 'blockPerHand') f.n += base.up.block || 0;
      if (f.t === 'heal') f.n += base.up.heal || 0;
      if (f.t === 'draw') f.n += base.up.draw || 0;
      if (f.t === 'energy') f.n += base.up.energy || 0;
      if (f.t === 'mark' || f.t === 'markChain' || f.t === 'markAll') f.n += base.up.mark || 0;
      if (f.t === 'weak') f.n += base.up.weak || 0;
      if (f.t === 'weakenIntent') f.n += base.up.weaken || 0;
      if (f.t === 'strength') f.n += base.up.strength || 0;
    }
  }
  return { ...base, fx, up: !!copy.up, name: base.name + (copy.up ? '+' : '') };
}

export function needsTarget(copy) {
  const v = cardView(copy);
  return v.fx.some((f) => ['dmg', 'dmgChain', 'mark', 'markChain', 'weak', 'weakenIntent'].includes(f.t));
}
