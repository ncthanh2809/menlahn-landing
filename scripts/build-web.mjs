import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

export const PUBLIC_FILES = [
  'index.html',
  'thanh-toan/index.html',
  'kien-thuc/index.html',
  'kien-thuc/mua-sua-chua-kefir-tphcm/index.html',
  'kien-thuc/sua-chua-kefir-gia-bao-nhieu/index.html',
  'kien-thuc/so-sanh-sua-chua-kefir-va-sua-chua-thuong/index.html',
  'logo.png',
  'logo.webp',
  'hero-kefir.png',
  'hero-kefir.webp',
  'kefir-chai.png',
  'kefir-chai.webp',
  'kefir-chai-500ml.png',
  'kefir-chai-500ml.webp'
];

function copyFileClean(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

export function buildDist() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  for (const rel of PUBLIC_FILES) {
    const src = path.join(ROOT, rel);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing required public file: ${rel}`);
    }
    copyFileClean(src, path.join(DIST, rel));
  }

  const publicDir = path.join(ROOT, 'public');
  if (fs.existsSync(publicDir)) {
    for (const entry of fs.readdirSync(publicDir, { withFileTypes: true })) {
      if (entry.isFile()) {
        copyFileClean(path.join(publicDir, entry.name), path.join(DIST, entry.name));
      }
    }
  }

  console.log(`Built clean static dist/ (${PUBLIC_FILES.length} core files + public/ SEO assets).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  buildDist();
}
