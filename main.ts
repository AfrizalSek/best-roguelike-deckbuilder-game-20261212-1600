// JURU POS hand-in program (program/v1): stages game/ and screenshots/
// into the output directory and writes dossier.json with the kit library.
// Deterministic: sorted file walk, no clocks, no randomness.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const here = new URL('.', import.meta.url).pathname;
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

function stageTree(name) {
  const src = join(here, name);
  const dst = join(outDir, name);
  if (!existsSync(src)) throw new Error(`missing ${name}/ beside main.ts`);
  mkdirSync(dst, { recursive: true });
  const walk = (dir, rel) => {
    const names = readdirSync(dir).sort();
    for (const name of names) {
      const from = join(dir, name);
      const to = join(dst, rel, name);
      const st = statSync(from);
      if (st.isDirectory()) { mkdirSync(to, { recursive: true }); walk(from, join(rel, name)); }
      else if (st.isFile()) cpSync(from, to);
      else throw new Error(`not a plain file: ${from}`);
    }
  };
  walk(src, '');
}

function checkScreenshots() {
  const dir = join(outDir, 'screenshots');
  const files = readdirSync(dir).filter((f) => !f.startsWith('.')).sort();
  if (files.length < 3 || files.length > 4) throw new Error(`screenshots: ${files.length} files, need 3-4`);
  for (const f of files) {
    if (!/\.(jpe?g|png)$/i.test(f)) throw new Error(`screenshots: ${f} is not PNG/JPEG`);
    const size = statSync(join(dir, f)).size;
    if (size > 262144) throw new Error(`screenshots: ${f} is ${size} bytes, over 256 KiB`);
  }
  return files.length;
}

mkdirSync(outDir, { recursive: true });
stageTree('game');
stageTree('screenshots');
const shots = checkScreenshots();
const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log(`JURU POS staged: ${shots} screenshots, dossier ${dossier.length} bytes`);
