// Node.js / Express — Freebise Wallpaper Server (Local + Vercel + Hack Club CDN)
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3456;

const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const WALLPAPERS_DIR = path.join(PUBLIC_DIR, 'wallpapers');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DB_PATH = path.join(DATA_DIR, 'wallpapers.json');
const VIEWS_PATH = path.join(DATA_DIR, 'views.json');

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif']);
const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/avif']);
const GITHUB_REPO = process.env.GITHUB_REPO || 'rawenergon/recofreebies';
const GITHUB_DB_FILE = 'data/wallpapers.json';
let memoryViews = 1;

async function readCatalogOnline() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return null;
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/contents/${GITHUB_DB_FILE}?t=${Date.now()}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Freebise/1.0',
    },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const data = await res.json();
  const decoded = Buffer.from(data.content || '', 'base64').toString('utf8');
  const items = JSON.parse(decoded);
  return { items: Array.isArray(items) ? items : [], sha: data.sha };
}

async function writeCatalogOnline(items, message, knownSha) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return false;
  let sha = knownSha;
  if (!sha) {
    const current = await readCatalogOnline();
    sha = current && current.sha;
  }
  const contentB64 = Buffer.from(JSON.stringify(items, null, 2) + '\n', 'utf8').toString('base64');
  const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/contents/${GITHUB_DB_FILE}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'Freebise/1.0',
    },
    body: JSON.stringify({
      message: message || 'chore: update wallpapers catalog',
      content: contentB64,
      sha,
    }),
  });
  return res.ok;
}

async function getCatalog() {
  if (process.env.GITHUB_TOKEN) {
    try {
      const online = await readCatalogOnline();
      if (online) return online.items;
    } catch {
      // Fallback to bundled catalog on transient GitHub error
    }
  }
  return syncWallpapersCatalog();
}

async function saveCatalog(items, message) {
  const localOk = writeWallpapers(items);
  if (process.env.GITHUB_TOKEN) {
    try {
      const onlineOk = await writeCatalogOnline(items, message);
      return onlineOk || localOk;
    } catch {
      return localOk;
    }
  }
  return localOk;
}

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
    return true;
  } catch {
    return false;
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
    fs.writeFileSync(
      VIEWS_PATH,
      JSON.stringify({ views: next, updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  } catch {
    // Ignore on read-only serverless filesystems
  }
  return next;
}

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
      const title = base.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      existing.unshift({
        id: base.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
        title,
        description: '',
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

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only PNG, JPG, WEBP, and AVIF images are allowed.'));
    }
  },
});

async function uploadToHackClubCdn(buffer, originalName, mimeType) {
  const apiKey = process.env.HACKCLUB_CDN_KEY;
  if (!apiKey) return null;

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType }), originalName);

  const res = await fetch('https://cdn.hackclub.com/api/v4/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Hack Club CDN upload failed (${res.status}): ${text}`);
  }
  const data = await res.json();
  return data.url || data.deployedUrl || data.file_url || null;
}

app.use(express.json());
app.use(express.static(PUBLIC_DIR));

// Hidden upload page route
app.get('/upload', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'upload.html'));
});

// Pinterest-style individual pin page route
app.get('/pin/:id', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.get('/api/health', async (_req, res) => {
  const items = await getCatalog();
  res.json({
    ok: true,
    count: items.length,
    views: readViews(),
    cdnEnabled: Boolean(process.env.HACKCLUB_CDN_KEY),
    onlineDbEnabled: Boolean(process.env.GITHUB_TOKEN),
  });
});

app.get('/api/views', (_req, res) => {
  res.json({ views: readViews() });
});

app.post('/api/views', (_req, res) => {
  const views = incrementViews();
  res.json({ views });
});

app.get('/api/wallpapers', async (req, res) => {
  const category = (req.query.category || '').toString().trim().toLowerCase();
  const aspect = (req.query.aspect || '').toString().trim().toLowerCase();
  const q = (req.query.q || '').toString().trim().toLowerCase();

  let items = await getCatalog();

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
        (w.description || '').toLowerCase().includes(q) ||
        (w.category || '').toLowerCase().includes(q) ||
        (w.aspect || '').toLowerCase().includes(q)
    );
  }

  res.json({ wallpapers: items });
});

app.post('/api/upload', upload.single('wallpaper'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided.' });
    }

    const title =
      (req.body.title || '').toString().trim() ||
      path.parse(req.file.originalname).name ||
      'Untitled Wallpaper';
    const description = (req.body.description || '').toString().trim().slice(0, 300);
    const category = (req.body.category || 'halftone').toString().trim().toLowerCase();
    const aspect = (req.body.aspect || 'desktop').toString().trim().toLowerCase();
    const width = Number.parseInt(req.body.width, 10) || 0;
    const height = Number.parseInt(req.body.height, 10) || 0;

    const ext = path.extname(req.file.originalname).toLowerCase() || '.png';
    const safeExt = IMAGE_EXTS.has(ext) ? ext : '.png';
    const safeFile = `freebise-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`;

    let url = await uploadToHackClubCdn(req.file.buffer, req.file.originalname, req.file.mimetype);
    if (!url) {
      try {
        fs.writeFileSync(path.join(WALLPAPERS_DIR, safeFile), req.file.buffer);
        url = `/wallpapers/${safeFile}`;
      } catch {
        return res.status(500).json({
          error: 'Filesystem is read-only. Set HACKCLUB_CDN_KEY in Vercel env to upload directly to CDN.',
        });
      }
    }

    const entry = {
      id: crypto.randomUUID(),
      title: title.slice(0, 80),
      description,
      category: ['halftone', 'gradient', 'abstract', 'minimal', 'wallpaper'].includes(category) ? category : 'wallpaper',
      aspect: ['desktop', 'mobile', 'pfp', 'portrait', 'square'].includes(aspect) ? aspect : 'desktop',
      width,
      height,
      sizeBytes: req.file.size,
      mimeType: req.file.mimetype,
      filename: safeFile,
      url,
      downloads: 0,
      createdAt: new Date().toISOString(),
    };

    if (req.query.defer === '1') {
      return res.status(201).json({ wallpaper: entry, persisted: false, deferred: true });
    }

    const items = await getCatalog();
    items.unshift(entry);
    const persisted = await saveCatalog(items, `feat: publish wallpaper "${entry.title}"`);

    return res.status(201).json({ wallpaper: entry, persisted });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Upload failed.' });
  }
});

app.post('/api/wallpapers/url', async (req, res) => {
  const url = (req.body.url || '').toString().trim();
  if (!/^https?:\/\//i.test(url)) {
    return res.status(400).json({ error: 'Valid https:// image URL is required.' });
  }

  const title = (req.body.title || '').toString().trim() || 'Untitled Wallpaper';
  const description = (req.body.description || '').toString().trim().slice(0, 300);
  const category = (req.body.category || 'halftone').toString().trim().toLowerCase();
  const aspect = (req.body.aspect || 'desktop').toString().trim().toLowerCase();
  const width = Number.parseInt(req.body.width, 10) || 0;
  const height = Number.parseInt(req.body.height, 10) || 0;

  const entry = {
    id: crypto.randomUUID(),
    title: title.slice(0, 80),
    description,
    category: ['halftone', 'gradient', 'abstract', 'minimal', 'wallpaper'].includes(category) ? category : 'wallpaper',
    aspect: ['desktop', 'mobile', 'pfp', 'portrait', 'square'].includes(aspect) ? aspect : 'desktop',
    width,
    height,
    sizeBytes: 0,
    mimeType: 'image/png',
    filename: path.basename(url.split('?')[0]) || 'wallpaper.png',
    url,
    downloads: 0,
    createdAt: new Date().toISOString(),
  };

  const items = await getCatalog();
  items.unshift(entry);
  const persisted = await saveCatalog(items, `feat: add wallpaper "${entry.title}"`);

  return res.status(201).json({ wallpaper: entry, persisted });
});

app.post('/api/wallpapers/batch', async (req, res) => {
  try {
    const rawEntries = Array.isArray(req.body && req.body.entries) ? req.body.entries : [];
    if (rawEntries.length === 0) {
      return res.status(400).json({ error: 'No wallpaper entries provided.' });
    }

    const validCategories = new Set(['halftone', 'gradient', 'abstract', 'minimal', 'wallpaper']);
    const validAspects = new Set(['desktop', 'mobile', 'pfp', 'portrait', 'square']);

    const entries = [];
    for (const raw of rawEntries) {
      const url = (raw.url || '').toString().trim();
      if (!url) continue;
      const cat = (raw.category || 'abstract').toString().trim().toLowerCase();
      const asp = (raw.aspect || 'mobile').toString().trim().toLowerCase();
      entries.push({
        id: raw.id || crypto.randomUUID(),
        title: ((raw.title || '').toString().trim() || 'Untitled Wallpaper').slice(0, 80),
        description: (raw.description || '').toString().trim().slice(0, 300),
        category: validCategories.has(cat) ? cat : 'wallpaper',
        aspect: validAspects.has(asp) ? asp : 'desktop',
        width: Number.parseInt(raw.width, 10) || 0,
        height: Number.parseInt(raw.height, 10) || 0,
        sizeBytes: Number.parseInt(raw.sizeBytes, 10) || 0,
        mimeType: raw.mimeType || 'image/png',
        filename: raw.filename || path.basename(url.split('?')[0]) || 'wallpaper.png',
        url,
        downloads: 0,
        createdAt: raw.createdAt || new Date().toISOString(),
      });
    }

    if (entries.length === 0) {
      return res.status(400).json({ error: 'No valid entries to publish.' });
    }

    const items = await getCatalog();
    items.unshift(...entries);
    const persisted = await saveCatalog(items, `feat: bulk publish ${entries.length} wallpapers`);

    return res.status(201).json({ wallpapers: entries, count: entries.length, persisted });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Batch publish failed.' });
  }
});

app.delete('/api/wallpapers/:id', async (req, res) => {
  const items = await getCatalog();
  const idx = items.findIndex((w) => w.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Wallpaper not found.' });
  }

  const [removed] = items.splice(idx, 1);
  const persisted = await saveCatalog(items, `chore: remove wallpaper "${removed.title || removed.id}"`);

  if (removed.filename) {
    const filePath = path.join(WALLPAPERS_DIR, path.basename(removed.filename));
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // Ignore on read-only FS
    }
  }

  return res.json({ ok: true, id: removed.id, persisted });
});

app.get('/api/wallpapers/:id/download', async (req, res) => {
  const items = await getCatalog();
  const item = items.find((w) => w.id === req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Wallpaper not found.' });
  }

  const ext = path.extname((item.filename || item.url || '.png').split('?')[0]) || '.png';
  const slug =
    (item.title || 'freebise-wallpaper')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'freebise-wallpaper';
  const downloadName = `${slug}${ext}`;

  item.downloads = (item.downloads || 0) + 1;
  writeWallpapers(items);

  if (item.url && /^https?:\/\//i.test(item.url)) {
    try {
      const upstream = await fetch(item.url);
      if (!upstream.ok) {
        return res.status(502).json({ error: 'Failed to fetch wallpaper from CDN.' });
      }
      const arrBuf = await upstream.arrayBuffer();
      const buf = Buffer.from(arrBuf);
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Length', String(buf.length));
      return res.send(buf);
    } catch {
      return res.status(502).json({ error: 'Failed to download wallpaper from CDN.' });
    }
  }

  const safeName = path.basename(item.filename);
  const filePath = path.join(WALLPAPERS_DIR, safeName);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Wallpaper file missing on disk.' });
  }

  return res.download(filePath, downloadName);
});

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.message });
  }
  if (err) {
    return res.status(400).json({ error: err.message || 'Upload failed.' });
  }
  return res.status(500).json({ error: 'Internal server error.' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    syncWallpapersCatalog();
    console.log(`Freebise running at http://localhost:${PORT}`);
  });
}

module.exports = app;
