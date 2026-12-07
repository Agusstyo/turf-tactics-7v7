// Hand-in entrypoint for Turf Tactics 7v7.
//
// Copies game/ and screenshots/ from this repository into the output
// directory and writes dossier.json there with the kit's buildDossier.
// The repository directory is resolved from import.meta.url so the
// script works from any current working directory. Node 22 standard
// library only; two runs write identical bytes.

import { chmodSync, cpSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(sourceDir: string, targetDir: string): void {
  rmSync(targetDir, { recursive: true, force: true });
  cpSync(sourceDir, targetDir, { recursive: true });
  normalizeModes(targetDir);
}

// Copied files keep their source modes; pinning them to 0644 keeps two
// runs byte-identical even if a source file's mode drifted.
function normalizeModes(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) normalizeModes(path);
    else if (statSync(path).isFile()) chmodSync(path, 0o644);
  }
}

function main(): void {
  const repoDir = dirname(fileURLToPath(import.meta.url));
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outputDir, { recursive: true });

  copyTree(join(repoDir, 'game'), join(outputDir, 'game'));
  copyTree(join(repoDir, 'screenshots'), join(outputDir, 'screenshots'));

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(outputDir, CAPS);
  } catch (error) {
    if (error instanceof DossierError) {
      console.error(`dossier refused: ${error.message}`);
      process.exit(1);
    }
    throw error;
  }
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`dossier.json written to ${join(outputDir, 'dossier.json')} (${dossier.length} bytes)`);
}

main();
