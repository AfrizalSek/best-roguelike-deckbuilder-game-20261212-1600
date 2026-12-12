# JURU POS: 36 Kartu · 4 Jenis · 11 Musuh · 3 Boss · 12 Relic · 3 Ruas Pos

![best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)
![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/AfrizalSek/best-roguelike-deckbuilder-game-20261212-1600/rank.svg)
![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/AfrizalSek/best-roguelike-deckbuilder-game-20261212-1600/reward.svg)

Bounty: [best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600)

A roguelike deckbuilder on the Great Post Road (Jalan Raya Pos). You are the
postal courier carrying 40 letters from Anyer to Panarukan: build your mail
bag of letters, read every enemy's intent before it lands, and cross three
branching stretches of road, each ending in a boss that ends the run segment.

## Systems

- **36 cards, 4 kinds** — Serang (attack), Tahan (block), Siasat (tricks),
  Bekal (supplies). Starter bag of 10, draft 1-of-3 after every victory,
  rares, upgrades (+), and card removal at rest posts.
- **Named combos that really interact** — Stempel Berantai: stamping an
  already-marked enemy refunds 1 energy; Tercap marks make every hit +50%;
  Surat Kilat chains draw + energy; RANTAI POS: the 3rd card each turn draws
  another (2nd with the Lonceng Pos relic).
- **Combat** — 3 energy per turn with a big counter, 5-card hand, deck and
  discard counters, block, floating damage numbers, a large End Turn button.
- **11 enemies + 3 bosses** — mandor, post robbers, flood, plague rats,
  bridge guards, tax officers, horse bandits, ghosts… every intent shown
  (attack 12, block, buff, summon, sickness, steal) and every intent changes
  what you should play. Bosses enter phase 2 at half health.
- **Road map** — 3 stretches × 8 branching rows (fight / elite / rest /
  chest / event) ending at the boss; victory and defeat screens tally the
  run (posts passed, cards played, damage, kills, turns).
- **12 relics** — Cap Pos Besi, Stempel Emas, Lonceng Pos and more, shown
  in the HUD and bending the rules.
- **Controls** — click a card (then an enemy when it needs a target), keys
  1–5 and Space, or tap on touch screens. Layout adapts to portrait and
  landscape.

## Run

`node serve.ts` then open http://localhost:8080 — fully offline, no network.

Hand-in: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` writes
`game/`, `screenshots/` and `dossier.json` deterministically.
