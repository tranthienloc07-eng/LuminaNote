import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const distSrc = path.join(rootDir, 'dist');
const distDest = path.join(__dirname, 'app-dist');
const buildSrc = path.join(__dirname, 'assets');
const buildDest = path.join(__dirname, 'build-assets');

if (!fs.existsSync(distSrc)) {
  console.error('Missing root dist/ folder. Run "npm run build" in root first.');
  process.exit(1);
}

fs.rmSync(distDest, { recursive: true, force: true });
fs.cpSync(distSrc, distDest, { recursive: true });

if (fs.existsSync(buildSrc)) {
  fs.rmSync(buildDest, { recursive: true, force: true });
  fs.cpSync(buildSrc, buildDest, { recursive: true });
}

console.log('Prepared electron/app-dist and electron/build-assets successfully.');
