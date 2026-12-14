'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const BRIDGE_CONFIG_PATH = path.join(__dirname, 'config.json');

const VIDEO_EXTS = new Set(['.mp4', '.webm', '.ogg', '.ogv', '.m4v', '.mov']);
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.bmp']);

const MIME_TYPES = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.ogv': 'video/ogg',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp'
};

const PREVIEW_CANDIDATES = [
  'preview.jpg',
  'preview.jpeg',
  'preview.png',
  'preview.webp',
  'preview.gif'
];

function loadBridgeConfig() {
  const defaults = {
    host: '127.0.0.1',
    port: 47291,
    monitorKey: 'Monitor0',
    wallpaperEngineConfigPath: ''
  };
  try {
    if (!fs.existsSync(BRIDGE_CONFIG_PATH)) {
      return defaults;
    }
    const parsed = JSON.parse(fs.readFileSync(BRIDGE_CONFIG_PATH, 'utf8'));
    return {
      host: typeof parsed.host === 'string' && parsed.host.trim() ? parsed.host.trim() : defaults.host,
      port: Number.isInteger(parsed.port) && parsed.port > 0 && parsed.port < 65536 ? parsed.port : defaults.port,
      monitorKey: typeof parsed.monitorKey === 'string' && parsed.monitorKey.trim() ? parsed.monitorKey.trim() : defaults.monitorKey,
      wallpaperEngineConfigPath: typeof parsed.wallpaperEngineConfigPath === 'string' ? parsed.wallpaperEngineConfigPath.trim() : ''
    };
  } catch (err) {
    console.warn('[Bridge] Failed to read bridge/config.json, using defaults:', err.message);
    return defaults;
  }
}

function readJsonSafe(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function extractSelectedWallpapersMap(weConfig) {
  if (!weConfig || typeof weConfig !== 'object') {
    return null;
  }

  for (const key of Object.keys(weConfig)) {
    if (key.startsWith('?') || key === 'general') {
      continue;
    }
    const selected = weConfig[key]?.general?.wallpaperconfig?.selectedwallpapers;
    if (selected && typeof selected === 'object' && Object.keys(selected).length > 0) {
      return selected;
    }
  }

  const fallbackSelected = weConfig.general?.wallpaperconfig?.selectedwallpapers;
  if (fallbackSelected && typeof fallbackSelected === 'object' && Object.keys(fallbackSelected).length > 0) {
    return fallbackSelected;
  }

  return null;
}

function readSteamPathFromRegistry() {
  if (process.platform !== 'win32') {
    return null;
  }
  try {
    const out = execFileSync('reg.exe', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], {
      encoding: 'utf8',
      timeout: 1500,
      windowsHide: true
    });
    const m = /SteamPath\s+REG_SZ\s+([^\r\n]+)/i.exec(out);
    if (m && m[1]) {
      return path.normalize(m[1].trim().replace(/\//g, '\\'));
    }
  } catch {
    // Ignore registry read failures
  }
  return null;
}

function collectSteamLibraryPaths() {
  const regSteam = readSteamPathFromRegistry();
  const roots = [
    regSteam,
    process.env['ProgramFiles(x86)'] ? path.join(process.env['ProgramFiles(x86)'], 'Steam') : null,
    process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Steam') : null,
    'C:\\Steam',
    'D:\\Steam',
    'D:\\SteamLibrary',
    'E:\\Steam',
    'E:\\SteamLibrary'
  ].filter(Boolean);

  const libraries = new Set(roots);

  for (const root of roots) {
    const vdfPath = path.join(root, 'steamapps', 'libraryfolders.vdf');
    if (!fs.existsSync(vdfPath)) {
      continue;
    }
    try {
      const text = fs.readFileSync(vdfPath, 'utf8');
      const regex = /"path"\s+"([^"]+)"/gi;
      let match;
      while ((match = regex.exec(text)) !== null) {
        const libPath = match[1].replace(/\\\\/g, '\\');
        if (libPath) {
          libraries.add(libPath);
        }
      }
    } catch {
      // Ignore unreadable VDF files
    }
  }

  return Array.from(libraries);
}

function findWallpaperEngineConfigPath(bridgeCfg) {
  if (bridgeCfg.wallpaperEngineConfigPath) {
    const resolved = path.resolve(bridgeCfg.wallpaperEngineConfigPath);
    if (fs.existsSync(resolved)) {
      return resolved;
    }
    console.warn(`[Bridge] Configured wallpaperEngineConfigPath not found: ${resolved}`);
  }

  const candidates = [];
  for (const libRoot of collectSteamLibraryPaths()) {
    const cfgPath = path.join(libRoot, 'steamapps', 'common', 'wallpaper_engine', 'config.json');
    if (!fs.existsSync(cfgPath)) {
      continue;
    }
    try {
      const stat = fs.statSync(cfgPath);
      const parsed = readJsonSafe(cfgPath);
      const hasSelected = Boolean(extractSelectedWallpapersMap(parsed));
      candidates.push({ cfgPath, hasSelected, mtimeMs: stat.mtimeMs });
    } catch {
      // Skip inaccessible candidate
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  // Prefer configs that actually contain selectedwallpapers, then newest mtime
  candidates.sort((a, b) => {
    if (a.hasSelected !== b.hasSelected) {
      return a.hasSelected ? -1 : 1;
    }
    return b.mtimeMs - a.mtimeMs;
  });

  return candidates[0].cfgPath;
}

function parseWeSchemeColor(value) {
  if (typeof value !== 'string') {
    return undefined;
  }
  const parts = value.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return undefined;
  }
  const rgb = parts.map((n) => {
    const scaled = n <= 1 ? Math.round(n * 255) : Math.round(n);
    return Math.max(0, Math.min(255, scaled));
  });
  // Ignore pure black default ("0 0 0") so Dark Anime theme stays legible
  if (rgb[0] === 0 && rgb[1] === 0 && rgb[2] === 0) {
    return undefined;
  }
  return '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('');
}

function resolveProjectMedia(itemDir, selectedFile, project) {
  const candidates = [];

  if (selectedFile && fs.existsSync(selectedFile)) {
    const ext = path.extname(selectedFile).toLowerCase();
    if (VIDEO_EXTS.has(ext)) {
      return { type: 'video', filePath: selectedFile };
    }
    if (IMAGE_EXTS.has(ext)) {
      return { type: 'image', filePath: selectedFile };
    }
  }

  if (project && typeof project.file === 'string' && project.file.trim()) {
    candidates.push(path.resolve(itemDir, project.file.trim()));
  }

  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) {
      continue;
    }
    const ext = path.extname(candidate).toLowerCase();
    if (VIDEO_EXTS.has(ext)) {
      return { type: 'video', filePath: candidate };
    }
    if (IMAGE_EXTS.has(ext)) {
      return { type: 'image', filePath: candidate };
    }
  }

  // Scene / Web wallpaper: fall back to preview image in workshop directory
  if (project && typeof project.preview === 'string' && project.preview.trim()) {
    const previewPath = path.resolve(itemDir, project.preview.trim());
    if (fs.existsSync(previewPath)) {
      const ext = path.extname(previewPath).toLowerCase();
      if (VIDEO_EXTS.has(ext)) {
        return { type: 'video', filePath: previewPath };
      }
      if (IMAGE_EXTS.has(ext)) {
        return { type: 'image', filePath: previewPath };
      }
    }
  }

  for (const name of PREVIEW_CANDIDATES) {
    const previewPath = path.join(itemDir, name);
    if (fs.existsSync(previewPath)) {
      return { type: 'image', filePath: previewPath };
    }
  }

  return { type: 'scene', filePath: null };
}

function resolveCurrentWallpaper(weConfigPath, bridgeCfg) {
  if (!weConfigPath || !fs.existsSync(weConfigPath)) {
    return {
      payload: { type: 'scene', url: '', title: 'Wallpaper Engine config not found' },
      filePath: null,
      signature: 'missing-config'
    };
  }

  const weConfig = readJsonSafe(weConfigPath);
  const selectedMap = extractSelectedWallpapersMap(weConfig);
  if (!selectedMap) {
    return {
      payload: { type: 'scene', url: '', title: 'No active monitor wallpaper' },
      filePath: null,
      signature: 'no-selected'
    };
  }

  const monitorEntry =
    selectedMap[bridgeCfg.monitorKey] ||
    selectedMap.Monitor0 ||
    selectedMap[Object.keys(selectedMap)[0]];

  const rawSelectedFile = typeof monitorEntry?.file === 'string' ? monitorEntry.file.trim() : '';
  if (!rawSelectedFile) {
    return {
      payload: { type: 'scene', url: '', title: 'No wallpaper selected' },
      filePath: null,
      signature: 'empty-file'
    };
  }

  const selectedFile = path.resolve(rawSelectedFile);
  const itemDir = path.dirname(selectedFile);
  const projectPath = path.join(itemDir, 'project.json');
  const project = fs.existsSync(projectPath) ? readJsonSafe(projectPath) : null;

  const title =
    (typeof project?.title === 'string' && project.title.trim()) ||
    path.basename(itemDir) ||
    'Wallpaper Engine';

  const accentColor = parseWeSchemeColor(project?.general?.properties?.schemecolor?.value);
  const media = resolveProjectMedia(itemDir, selectedFile, project);

  if (!media.filePath) {
    return {
      payload: {
        type: 'scene',
        url: '',
        title,
        timestamp: Date.now(),
        ...(accentColor ? { accentColor } : {})
      },
      filePath: null,
      signature: `scene|${selectedFile}|${title}`
    };
  }

  let version = Date.now();
  try {
    const stat = fs.statSync(media.filePath);
    version = Math.floor(stat.mtimeMs);
  } catch {
    // Keep timestamp fallback
  }

  const url = `http://${bridgeCfg.host}:${bridgeCfg.port}/media/wallpaper?v=${version}`;
  const payload = {
    type: media.type,
    url,
    title,
    timestamp: version,
    ...(accentColor ? { accentColor } : {})
  };

  return {
    payload,
    filePath: media.filePath,
    signature: `${media.type}|${media.filePath}|${version}|${title}|${accentColor || ''}`
  };
}

function isAllowedOrigin(origin) {
  if (typeof origin !== 'string' || !origin.trim()) {
    return false;
  }
  return (
    /^chrome-extension:\/\/[a-z0-9_-]+$/i.test(origin) ||
    /^moz-extension:\/\/[a-z0-9-]+$/i.test(origin) ||
    /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)
  );
}

function getCorsHeaders(req) {
  const origin = req?.headers?.origin;
  const headers = {
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type',
    'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length',
    'Vary': 'Origin'
  };
  if (isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function parseByteRange(rangeHeader, fileSize) {
  if (typeof rangeHeader !== 'string' || !rangeHeader.trim()) {
    return null;
  }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match || (match[1] === '' && match[2] === '')) {
    return { valid: false };
  }

  let start;
  let end;

  if (match[1] === '') {
    const suffixLen = Number(match[2]);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
      return { valid: false };
    }
    start = Math.max(0, fileSize - suffixLen);
    end = fileSize - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? fileSize - 1 : Math.min(fileSize - 1, Number(match[2]));
  }

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start >= fileSize ||
    end < start
  ) {
    return { valid: false };
  }

  return { valid: true, start, end };
}

function sendJson(req, res, statusCode, body) {
  const data = Buffer.from(JSON.stringify(body), 'utf8');
  res.writeHead(statusCode, {
    ...getCorsHeaders(req),
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': data.length,
    'Cache-Control': 'no-store'
  });
  res.end(data);
}

async function streamMediaWithRange(req, res, filePath) {
  if (!filePath) {
    sendJson(req, res, 404, { error: 'No active media file' });
    return;
  }

  let stat;
  try {
    stat = await fs.promises.stat(filePath);
  } catch {
    sendJson(req, res, 404, { error: 'Media file not found' });
    return;
  }

  if (!stat.isFile()) {
    sendJson(req, res, 404, { error: 'Not a file' });
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const fileSize = stat.size;
  const corsHeaders = getCorsHeaders(req);
  const rangeHeader = req.headers.range;

  if (rangeHeader) {
    const parsedRange = parseByteRange(rangeHeader, fileSize);
    if (!parsedRange || !parsedRange.valid) {
      res.writeHead(416, {
        ...corsHeaders,
        'Content-Range': `bytes */${fileSize}`
      });
      res.end();
      return;
    }

    const { start, end } = parsedRange;

    const chunkSize = end - start + 1;
    res.writeHead(206, {
      ...corsHeaders,
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'Cache-Control': 'no-cache'
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath, { start, end });
    const destroyStream = () => {
      if (!stream.destroyed) {
        stream.destroy();
      }
    };
    req.on('close', destroyStream);
    res.on('close', destroyStream);
    stream.on('error', () => {
      if (!res.destroyed) {
        res.destroy();
      }
    });
    stream.pipe(res);
    return;
  }

  res.writeHead(200, {
    ...corsHeaders,
    'Accept-Ranges': 'bytes',
    'Content-Length': fileSize,
    'Content-Type': contentType,
    'Cache-Control': 'no-cache'
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  const destroyStream = () => {
    if (!stream.destroyed) {
      stream.destroy();
    }
  };
  req.on('close', destroyStream);
  res.on('close', destroyStream);
  stream.on('error', () => {
    if (!res.destroyed) {
      res.destroy();
    }
  });
  stream.pipe(res);
}

function encodeWsFrame(opcode, payloadBuffer) {
  const len = payloadBuffer.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuffer]);
}

function startBridge() {
  const bridgeCfg = loadBridgeConfig();
  const weConfigPath = findWallpaperEngineConfigPath(bridgeCfg);

  let currentState = resolveCurrentWallpaper(weConfigPath, bridgeCfg);
  const wsClients = new Set();
  const sseClients = new Set();

  function broadcastUpdate(payload) {
    const json = JSON.stringify(payload);

    const wsFrame = encodeWsFrame(0x1, Buffer.from(json, 'utf8'));
    for (const socket of wsClients) {
      if (!socket.destroyed && socket.writable) {
        try { socket.write(wsFrame); } catch { wsClients.delete(socket); }
      }
    }

    const sseFrame = `event: wallpaper\ndata: ${json}\n\n`;
    for (const res of sseClients) {
      if (!res.destroyed && res.writable) {
        try { res.write(sseFrame); } catch { sseClients.delete(res); }
      }
    }
  }

  let refreshTimer = null;
  function refreshState(retriesLeft = 2) {
    const nextState = resolveCurrentWallpaper(weConfigPath, bridgeCfg);
    if (nextState.signature === 'missing-config' || (nextState.signature === 'no-selected' && retriesLeft > 0)) {
      if (retriesLeft > 0) {
        setTimeout(() => refreshState(retriesLeft - 1), 150);
        return;
      }
    }
    if (nextState.signature !== currentState.signature) {
      currentState = nextState;
      console.log(
        `[Bridge] Wallpaper changed -> [${currentState.payload.type}] "${currentState.payload.title}"`
      );
      broadcastUpdate(currentState.payload);
    }
  }

  let dirWatcher = null;
  if (weConfigPath) {
    const watchDir = path.dirname(weConfigPath);
    const targetName = path.basename(weConfigPath).toLowerCase();
    try {
      dirWatcher = fs.watch(watchDir, (eventType, filename) => {
        if (filename && filename.toLowerCase() !== targetName) {
          return;
        }
        if (refreshTimer) {
          clearTimeout(refreshTimer);
        }
        refreshTimer = setTimeout(() => {
          refreshTimer = null;
          refreshState(2);
        }, 300);
      });
      dirWatcher.on('error', (err) => {
        console.warn('[Bridge] Watcher error:', err.message);
      });
    } catch (err) {
      console.warn('[Bridge] Unable to watch Wallpaper Engine folder:', err.message);
    }
  }

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, getCorsHeaders(req));
      res.end();
      return;
    }

    const reqPath = (req.url || '/').split('?')[0];

    if (reqPath === '/api/current-wallpaper' && req.method === 'GET') {
      // Refresh synchronously on demand in case watcher missed a write
      const latest = resolveCurrentWallpaper(weConfigPath, bridgeCfg);
      if (latest.signature !== currentState.signature) {
        currentState = latest;
      }
      sendJson(req, res, 200, currentState.payload);
      return;
    }

    if (reqPath === '/media/wallpaper' && (req.method === 'GET' || req.method === 'HEAD')) {
      await streamMediaWithRange(req, res, currentState.filePath);
      return;
    }

    if (reqPath === '/api/events' && req.method === 'GET') {
      res.writeHead(200, {
        ...getCorsHeaders(req),
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
      });
      res.write(`event: wallpaper\ndata: ${JSON.stringify(currentState.payload)}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    sendJson(req, res, 404, { error: 'Not found' });
  });

  server.on('upgrade', (req, socket) => {
    const reqPath = (req.url || '/').split('?')[0];
    const origin = req.headers.origin;
    if (origin && !isAllowedOrigin(origin)) {
      socket.destroy();
      return;
    }
    const key = req.headers['sec-websocket-key'];
    if (reqPath !== '/ws' || typeof key !== 'string') {
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');

    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    wsClients.add(socket);
    socket.on('data', (buf) => {
      if (buf.length < 2) {
        return;
      }
      const opcode = buf[0] & 0x0f;
      if (opcode === 0x8) {
        // Close frame
        socket.end(encodeWsFrame(0x8, Buffer.alloc(0)));
        wsClients.delete(socket);
      } else if (opcode === 0x9) {
        // Ping frame -> reply Pong
        socket.write(encodeWsFrame(0xA, Buffer.alloc(0)));
      }
    });
    socket.on('close', () => wsClients.delete(socket));
    socket.on('error', () => wsClients.delete(socket));
  });

  const keepAliveTimer = setInterval(() => {
    const pingFrame = encodeWsFrame(0x9, Buffer.alloc(0));
    for (const socket of wsClients) {
      if (!socket.destroyed && socket.writable) {
        try { socket.write(pingFrame); } catch { wsClients.delete(socket); }
      }
    }
    for (const res of sseClients) {
      if (!res.destroyed && res.writable) {
        try { res.write(': keepalive\n\n'); } catch { sseClients.delete(res); }
      }
    }
  }, 30000);

  server.on('error', (err) => {
    console.error(`[Bridge] Server error (${err.code || err.message})`);
    shutdown(1);
  });

  server.listen(bridgeCfg.port, bridgeCfg.host, () => {
    console.log(`[Bridge] Anime WE Bridge running at http://${bridgeCfg.host}:${bridgeCfg.port}`);
    console.log(`[Bridge] Wallpaper Engine config: ${weConfigPath || 'NOT FOUND (set path in bridge/config.json)'}`);
    console.log(
      `[Bridge] Active wallpaper: [${currentState.payload.type}] "${currentState.payload.title}"`
    );
  });

  let shuttingDown = false;
  function shutdown(exitCode = 0) {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    clearInterval(keepAliveTimer);
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    if (dirWatcher) {
      try { dirWatcher.close(); } catch {}
      dirWatcher = null;
    }
    for (const socket of wsClients) {
      socket.destroy();
    }
    for (const res of sseClients) {
      res.end();
    }
    try {
      server.close(() => process.exit(exitCode));
    } catch {
      process.exit(exitCode);
    }
    setTimeout(() => process.exit(exitCode), 500).unref();
  }

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));
}

if (require.main === module) {
  startBridge();
}

module.exports = {
  isAllowedOrigin,
  getCorsHeaders,
  parseByteRange,
  parseWeSchemeColor,
  readJsonSafe,
  extractSelectedWallpapersMap,
  encodeWsFrame
};
