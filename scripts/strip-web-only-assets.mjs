#!/usr/bin/env node
/**
 * Drops browser-only brand assets from the Android web bundle.
 *
 * `public/og-cover.png`, `public/icon-*.png` and `public/apple-touch-icon.png`
 * exist for link previews and "add to home screen" in a real browser. Inside the
 * Capacitor WebView the page is loaded from the APK and those tags are inert, so
 * shipping ~145KB of them just bloats the install.
 *
 * `manifest.webmanifest` is kept: index.html links it, and dropping it would only
 * trade 0.8KB for a guaranteed 404 in the WebView console.
 *
 * Run after `cap sync`, as `pnpm build:android` does.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'android', 'app', 'src', 'main', 'assets', 'public');

const WEB_ONLY = [
  'og-cover.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png',
];

let removed = 0;
for (const name of WEB_ONLY) {
  const file = path.join(publicDir, name);
  if (!fs.existsSync(file)) continue;
  removed += fs.statSync(file).size;
  fs.rmSync(file);
}

if (removed > 0) {
  console.log(`stripped ${(removed / 1024).toFixed(0)} KB of browser-only assets from the Android bundle`);
}
