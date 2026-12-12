import fs from 'node:fs';
import path from 'node:path';
import { resolveRawSourcePath } from './prepare-music.mjs';
import { execFileSync } from 'node:child_process';

const art = JSON.parse(fs.readFileSync('src/data/assetManifest.json', 'utf8'));
const pack = 'public/assets/field-art.json';
const packTime = fs.existsSync(pack) ? fs.statSync(pack).mtimeMs : 0;
const sources = ['scripts/prepare-assets.mjs', 'scripts/pixelArtIcons.mjs', 'scripts/sproutUiExtractor.mjs',
  ...fs.readdirSync('.').filter((name) => name.toLowerCase().endsWith('.zip'))];
if (!packTime || sources.some((name) => fs.statSync(name).mtimeMs > packTime)
  || Object.values(art.images).some((image) => !fs.existsSync(path.join('public', image.path)))) {
  execFileSync(process.execPath, ['scripts/prepare-assets.mjs'], { stdio: 'inherit' });
}

const { tracks } = JSON.parse(fs.readFileSync('music/tracks.json', 'utf8'));
const configTime = Math.max(fs.statSync('music/tracks.json').mtimeMs, fs.statSync('scripts/prepare-music.mjs').mtimeMs);
const musicManifest = 'src/data/musicManifest.json';
const preparedAt = fs.existsSync(musicManifest) ? fs.statSync(musicManifest).mtimeMs : 0;
const missingMusic = Object.entries(tracks).some(([id, config]) => {
  const source = resolveRawSourcePath(id, config, { rootDir: process.cwd(), rawDir: 'music/raw' });
  if (!source) return false;
  const output = path.join('public', 'assets', 'music', id + '.ogg');
  return !fs.existsSync(output) || preparedAt < Math.max(configTime, fs.statSync(source).mtimeMs);
});
if (missingMusic) execFileSync(process.execPath, ['scripts/prepare-music.mjs'], { stdio: 'inherit' });
