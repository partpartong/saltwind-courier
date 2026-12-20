// Saltwind Courier — entrypoint for make.fun (Node standard library only).
//
// The game itself is the static site under game/ (open game/index.html in a
// desktop browser; it plays offline with no network requests). This program
// hands the entry in: it copies game/ and screenshots/ beside this file to
// the output directory and writes dossier.json there with buildDossier from
// the vendored kit library, under the caps the scorer enforces.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally with `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const ENTRY_NAME = 'Saltwind Courier';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: dossier text budget, at most 4 screenshots of at most
// 256 KiB each, and the game/ tree limits (file count, total bytes, and the
// longest allowed path under game/).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntry(): void {
  mkdirSync(out, { recursive: true });
  const gameDir = join(here, 'game');
  if (!existsSync(join(gameDir, 'index.html'))) {
    throw new Error(`${ENTRY_NAME}: game/index.html is missing beside main.ts`);
  }
  cpSync(gameDir, join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  const shotsDir = join(here, 'screenshots');
  if (existsSync(shotsDir)) {
    cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });
  }
}

function writeDossier(): void {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const parsed = JSON.parse(new TextDecoder().decode(dossier)) as {
    images?: unknown[];
    text?: string;
  };
  const imageCount = Array.isArray(parsed.images) ? parsed.images.length : 0;
  const textBytes = typeof parsed.text === 'string' ? parsed.text.length : 0;
  console.log(
    `${ENTRY_NAME}: dossier.json written to ${out} (${imageCount} screenshots, ${textBytes} chars of source text)`,
  );
}

try {
  copyEntry();
  writeDossier();
} catch (err) {
  if (err instanceof DossierError) {
    // The grader keeps a run's output from the entrant, so a local run is
    // where a refusal can be read and fixed before submitting.
    console.error(`${ENTRY_NAME}: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
