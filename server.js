// Node.js / Express — Freebise Pre-Uploaded Wallpaper & Background Server (Local + Vercel)
const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3456;

const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const WALLPAPERS_DIR = path.join(PUBLIC_DIR, 'wallpapers');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DB_PATH = path.join(DATA_DIR, 'wallpapers.json');
const VIEWS_PATH = path.join(DATA_DIR, 'views.json');

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif']);
let memoryViews = 1;

function ensureDir(dir) {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  } catch {
    // Ignore on read-only serverless filesystems
  }
}

ensureDir(PUBLIC_DIR);
ensureDir(WALLPAPERS_DIR);
ensureDir(DATA_DIR);

function readWallpapers() {
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeWallpapers(items) {
  try {
    fs.writeFileSync(DB_PATH, JSON.stringify(items, null, 2), 'utf8');
  } catch {
    // Ignore on read-only serverless filesystems
  }
}

function readViews() {
  try {
    const raw = fs.readFileSync(VIEWS_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return typeof parsed.views === 'number' ? parsed.views : memoryViews;
  } catch {
    return memoryViews;
  }
}

function incrementViews() {
  const next = readViews() + 1;
  memoryViews = next;
  try {
    fs.writeFileSync(VIEWS_PATH, JSON.stringify({ views: next, updatedAt: new Date().toISOString() }, null, 2), 'utf8');
  } catch {
    // Ignore on read-only serverless filesystems
  }
  return next;
}

// Auto-discover any new images dj drops into public/wallpapers/
function syncWallpapersCatalog() {
  const existing = readWallpapers();
  const byFilename = new Map(existing.map((w) => [w.filename, w]));
  let changed = false;

  let files = [];
  try {
    files = fs.readdirSync(WALLPAPERS_DIR);
  } catch {
    return existing;
  }

  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    if (!IMAGE_EXTS.has(ext)) continue;
    if (!byFilename.has(file)) {
      const stat = fs.statSync(path.join(WALLPAPERS_DIR, file));
      const base = path.parse(file).name;
      const title = base
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
      existing.push({
        id: base.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
        title,
        category: 'wallpaper',
        aspect: 'desktop',
        width: 0,
        height: 0,
        sizeBytes: stat.size,
        mimeType: ext === '.png' ? 'image/png' : 'image/jpeg',
        filename: file,
        url: `/wallpapers/${encodeURIComponent(file)}`,
        downloads: 0,
        createdAt: stat.mtime.toISOString(),
      });
      changed = true;
    }
  }

  const valid = existing.filter((w) => {
    if (w.url && /^https?:\/\//i.test(w.url)) return true;
    return fs.existsSync(path.join(WALLPAPERS_DIR, path.basename(w.filename || '')));
  });
  if (valid.length !== existing.length) changed = true;

  if (changed) {
    writeWallpapers(valid);
  }
  return valid;
}

app.use(express.json());
app.use(express.static(PUBLIC_DIR));

app.get('/api/health', (_req, res) => {
  const items = syncWallpapersCatalog();
  res.json({ ok: true, count: items.length, views: readViews() });
});

app.get('/api/views', (_req, res) => {
  res.json({ views: readViews() });
});

app.post('/api/views', (_req, res) => {
  const views = incrementViews();
  res.json({ views });
});

app.get('/api/wallpapers', (req, res) => {
  const category = (req.query.category || '').toString().trim().toLowerCase();
  const aspect = (req.query.aspect || '').toString().trim().toLowerCase();
  const q = (req.query.q || '').toString().trim().toLowerCase();

  let items = syncWallpapersCatalog();

  if (category && category !== 'all') {
    items = items.filter((w) => (w.category || '').toLowerCase() === category);
  }
  if (aspect && aspect !== 'all') {
    if (aspect === 'pfp') {
      items = items.filter((w) => ['pfp', 'square', 'portrait'].includes((w.aspect || '').toLowerCase()));
    } else {
      items = items.filter((w) => (w.aspect || '').toLowerCase() === aspect);
    }
  }
  if (q) {
    items = items.filter(
      (w) =>
        (w.title || '').toLowerCase().includes(q) ||
        (w.category || '').toLowerCase().includes(q) ||
        (w.aspect || '').toLowerCase().includes(q)
    );
  }

  res.json({ wallpapers: items });
});

app.get('/api/wallpapers/:id/download', (req, res) => {
  const items = syncWallpapersCatalog();
  const item = items.find((w) => w.id === req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Wallpaper not found.' });
  }

  const ext = path.extname(item.filename || item.url || '.png') || '.png';
  const slug =
    (item.title || 'freebise-wallpaper')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'freebise-wallpaper';

  item.downloads = (item.downloads || 0) + 1;
  writeWallpapers(items);

  if (item.url && /^https?:\/\//i.test(item.url)) {
    return res.redirect(302, item.url);
  }

  const safeName = path.basename(item.filename);
  const filePath = path.join(WALLPAPERS_DIR, safeName);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Wallpaper file missing on disk.' });
  }

  return res.download(filePath, `${slug}${ext}`);
});

if (require.main === module) {
  app.listen(PORT, () => {
    syncWallpapersCatalog();
    console.log(`Freebise running at http://localhost:${PORT}`);
  });
}

module.exports = app;
