#!/usr/bin/env node
/**
 * Renders the hero-card background out of tools/hardcover-studio.html.
 *
 * The studio draws its artwork on a <canvas> with a deterministic PRNG, so the
 * only reliable way to get those exact pixels is to run it in a real browser and
 * screenshot the canvas at native size. One headless Chrome run at 2400×1536,
 * then a Lanczos downscale to 1200×768 for the @1x variant.
 *
 *   node scripts/render-hardcover.mjs          # direction 1 (the shipped one)
 *   node scripts/render-hardcover.mjs dir2     # any direction, for comparison
 *
 * Requires `google-chrome` on PATH. Outputs into src/assets/images/:
 *   hero-card@2x.jpg   2400×1536  (≈2.8× a 430px-wide card)
 *   hero-card@1x.jpg   1200×768
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const studio = path.join(root, 'tools', 'hardcover-studio.html');
const outDir = path.join(root, 'src', 'assets', 'brand');
const W = 2400;
const H = 1536;

const direction = process.argv[2] || 'dir1';
const tmp = path.join(outDir, '.hero-card-raw.png');

fs.mkdirSync(outDir, { recursive: true });

execFileSync(
  'google-chrome',
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--virtual-time-budget=4000',
    `--window-size=${W},${H}`,
    `--screenshot=${tmp}`,
    `file://${studio}?export=${direction}`,
  ],
  { stdio: 'ignore' },
);

const bytes = fs.statSync(tmp).size;
if (bytes < 50_000) {
  throw new Error(`screenshot for ${direction} looks empty (${bytes} bytes)`);
}

// Chrome writes PNG; convert to JPG (the card is photographic texture, JPG is
// ~10× smaller for the same perceived quality) and emit the @1x size.
execFileSync(
  'python3',
  [
    '-c',
    `
import sys
from PIL import Image
src, out2, out1 = sys.argv[1:4]
im = Image.open(src).convert('RGB')
im.save(out2, 'JPEG', quality=90, optimize=True, progressive=True)
im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(
    out1, 'JPEG', quality=90, optimize=True, progressive=True)
`,
    tmp,
    path.join(outDir, 'hero-card@2x.jpg'),
    path.join(outDir, 'hero-card@1x.jpg'),
  ],
  { stdio: 'inherit' },
);

fs.rmSync(tmp);
for (const name of ['hero-card@2x.jpg', 'hero-card@1x.jpg']) {
  const file = path.join(outDir, name);
  console.log(`${name}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
}
