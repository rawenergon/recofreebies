// Local CLI helper: upload a folder of wallpapers to Hack Club CDN v4 and append to data/wallpapers.json
// Usage: set HACKCLUB_CDN_KEY=sk_cdn_... && node upload-cdn.js <folderPath> [category] [aspect]
const fs = require('fs');
const path = require('path');

const API_KEY = process.env.HACKCLUB_CDN_KEY;
if (!API_KEY) {
  console.error('Missing HACKCLUB_CDN_KEY env var.');
  process.exit(1);
}

const folder = process.argv[2];
const category = (process.argv[3] || 'wallpaper').toLowerCase();
const aspect = (process.argv[4] || 'desktop').toLowerCase();

if (!folder || !fs.existsSync(folder)) {
  console.error('Usage: node upload-cdn.js <folderPath> [category] [aspect]');
  process.exit(1);
}

const DB_PATH = path.join(__dirname, 'data', 'wallpapers.json');
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif']);

async function uploadFile(filePath) {
  const buf = fs.readFileSync(filePath);
  const name = path.basename(filePath);
  const ext = path.extname(name).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

  const form = new FormData();
  form.append('file', new Blob([buf], { type: mime }), name);

  const res = await fetch('https://cdn.hackclub.com/api/v4/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${API_KEY}` },
    body: form,
  });
  if (!res.ok) {
    throw new Error(`Upload failed (${res.status}) for ${name}: ${await res.text()}`);
  }
  return res.json();
}

async function main() {
  const existing = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  const files = fs.readdirSync(folder).filter((f) => IMAGE_EXTS.has(path.extname(f).toLowerCase()));

  for (const file of files) {
    const full = path.join(folder, file);
    const stat = fs.statSync(full);
    const result = await uploadFile(full);
    const url = result.url || result.deployedUrl || result.file_url;
    if (!url) {
      console.warn('No URL returned for', file, result);
      continue;
    }
    const base = path.parse(file).name;
    const title = base.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    existing.unshift({
      id: `${base.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}-${Date.now().toString(36)}`,
      title,
      category,
      aspect,
      width: 0,
      height: 0,
      sizeBytes: stat.size,
      mimeType: 'image/png',
      filename: file,
      url,
      downloads: 0,
      createdAt: new Date().toISOString(),
    });
    console.log(`Uploaded ${file} -> ${url}`);
  }

  fs.writeFileSync(DB_PATH, JSON.stringify(existing, null, 2), 'utf8');
  console.log(`Done. Total wallpapers in catalog: ${existing.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
