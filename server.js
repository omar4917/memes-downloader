const express = require('express');
const cors = require('cors');
const axios = require('axios');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

const app = express();
const PORT = 3456;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── Config ──────────────────────────────────────────────────────────────────
const CONFIG_PATH = path.join(__dirname, 'config.json');
const VLIPSY_API = 'https://apiv2.vlipsy.com/v1';
const VLIPSY_KEY = 'vl_hFxn07bG43d0n9t';

const DEFAULT_IDM_PATHS = [
  'C:\\Program Files (x86)\\Internet Download Manager\\IDMan.exe',
  'C:\\Program Files\\Internet Download Manager\\IDMan.exe',
];

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
    }
  } catch (e) { /* ignore */ }
  return {};
}

function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf-8');
}

function findIdm(customPath) {
  if (customPath && fs.existsSync(customPath)) return customPath;
  for (const p of DEFAULT_IDM_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function getDownloadFolder() {
  const cfg = loadConfig();
  if (cfg.downloadFolder && fs.existsSync(cfg.downloadFolder)) return cfg.downloadFolder;
  const def = path.join(__dirname, 'downloads');
  if (!fs.existsSync(def)) fs.mkdirSync(def, { recursive: true });
  return def;
}

// ── API: Config ─────────────────────────────────────────────────────────────
app.get('/api/config', (req, res) => {
  const cfg = loadConfig();
  const downloadFolder = getDownloadFolder();
  const idmPath = findIdm(cfg.idmPath);
  res.json({
    downloadFolder,
    idmPath: idmPath || null,
    idmFound: !!idmPath,
    useWatermark: cfg.useWatermark || false,
  });
});

app.post('/api/config', (req, res) => {
  const cfg = loadConfig();
  const { downloadFolder, idmPath, useWatermark } = req.body;
  if (downloadFolder !== undefined) cfg.downloadFolder = downloadFolder;
  if (idmPath !== undefined) cfg.idmPath = idmPath;
  if (useWatermark !== undefined) cfg.useWatermark = useWatermark;
  saveConfig(cfg);
  res.json({ ok: true });
});

// ── API: Vlipsy Proxy ───────────────────────────────────────────────────────
app.get('/api/trending', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 30;
    const pos = parseInt(req.query.pos) || 0;
    const { data } = await axios.get(`${VLIPSY_API}/vlips/trending`, {
      params: { key: VLIPSY_KEY, limit, pos },
      timeout: 15000,
    });
    res.json(data);
  } catch (err) {
    console.error('Trending error:', err.message);
    res.status(500).json({ error: 'Failed to fetch trending clips' });
  }
});

app.get('/api/search', async (req, res) => {
  try {
    const q = req.query.q || '';
    const limit = parseInt(req.query.limit) || 30;
    const pos = parseInt(req.query.pos) || 0;
    const { data } = await axios.get(`${VLIPSY_API}/vlips/search`, {
      params: { key: VLIPSY_KEY, q, limit, pos },
      timeout: 15000,
    });
    res.json(data);
  } catch (err) {
    console.error('Search error:', err.message);
    res.status(500).json({ error: 'Failed to search clips' });
  }
});

// ── API: Download via IDM ───────────────────────────────────────────────────
app.post('/api/download/idm', async (req, res) => {
  const { clips } = req.body; // [{ url, filename }]
  const cfg = loadConfig();
  const idmExe = findIdm(cfg.idmPath);

  if (!idmExe) {
    return res.status(400).json({ error: 'IDM executable not found. Please configure the path in Settings.' });
  }

  const downloadFolder = getDownloadFolder();
  const results = [];

  for (const clip of clips) {
    try {
      await new Promise((resolve, reject) => {
        execFile(idmExe, ['/d', clip.url, '/p', downloadFolder, '/f', clip.filename, '/a', '/n'], (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
      results.push({ filename: clip.filename, status: 'queued' });
    } catch (err) {
      results.push({ filename: clip.filename, status: 'error', message: err.message });
    }
  }

  // Start the queue after adding all files
  try {
    execFile(idmExe, ['/s'], () => {});
  } catch (e) { /* ignore */ }

  res.json({ results, downloadFolder });
});

// ── API: Direct Download ────────────────────────────────────────────────────
app.post('/api/download/direct', async (req, res) => {
  const { clips } = req.body; // [{ url, filename }]
  const downloadFolder = getDownloadFolder();
  const results = [];

  for (const clip of clips) {
    try {
      const filePath = path.join(downloadFolder, clip.filename);
      const writer = fs.createWriteStream(filePath);
      const response = await axios.get(clip.url, { responseType: 'stream', timeout: 60000 });
      response.data.pipe(writer);
      await new Promise((resolve, reject) => {
        writer.on('finish', resolve);
        writer.on('error', reject);
      });
      results.push({ filename: clip.filename, status: 'downloaded' });
    } catch (err) {
      results.push({ filename: clip.filename, status: 'error', message: err.message });
    }
  }

  res.json({ results, downloadFolder });
});

// ── SPA fallback ────────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n  🎬 Vlipsy Meme Downloader running at  http://localhost:${PORT}\n`);
});
