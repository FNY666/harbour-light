// Harbour Light — the entrypoint make.fun runs (Node 22, standard library only).
//
// The game is this repository's game/ folder: plain static files (index.html plus its ES modules)
// that a desktop browser opens offline. Nothing is fetched from the network, nothing is bundled,
// no library is required. This program is the hand-off: it copies game/ and screenshots/ into
// the output directory and writes dossier.json there, the summary a judge reads, using the
// vendored make.fun library.
//
//   node main.ts                       # writes /output (the grader's directory)
//   MAKEFUN_OUTPUT_DIR=out node main.ts   # writes ./out, for a local check
//
// The vendored library is used as-is: it is the scorer's own code, and a dossier it would refuse
// is an entry the scorer would refuse, so the caps below are the scorer's (reference/gate.json).

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps. Only text_max_bytes shapes the bytes we write; the rest refuse an entry the
// scorer would refuse (over four screenshots, or one over 256 KiB; over 993 files in game/, or
// 48 MiB of game files, or a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Copy one directory into the output, if it is there. */
function copyIn(name: string): void {
  const from = join(here, name);
  if (!existsSync(from)) return;
  cpSync(from, join(outDir, name), { recursive: true });
}

/** A short, human-readable inventory of what we are about to hand in. */
function inventory(): string[] {
  const lines: string[] = [];
  for (const name of ['game', 'screenshots']) {
    const dir = join(outDir, name);
    if (!existsSync(dir)) {
      lines.push(`${name}/: missing`);
      continue;
    }
    let files = 0;
    let bytes = 0;
    const walk = (path: string): void => {
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        const child = join(path, entry.name);
        if (entry.isDirectory()) walk(child);
        else if (entry.isFile()) {
          files++;
          bytes += statSync(child).size;
        }
      }
    };
    walk(dir);
    lines.push(`${name}/: ${files} files, ${bytes.toLocaleString('en-US')} bytes`);
  }
  return lines;
}

mkdirSync(outDir, { recursive: true });
copyIn('game');
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
copyIn('screenshots');

for (const line of inventory()) console.error(`main.ts: ${line}`);

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.error(`main.ts: dossier.json written (${dossier.byteLength.toLocaleString('en-US')} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first refusal it meets. The grader keeps our output, so this print
  // is the only place we will hear about it: say what it refused and fail loudly.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
