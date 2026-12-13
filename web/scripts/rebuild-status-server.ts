/**
 * Live status page for the media rebuild — http://localhost:4545
 *
 * Reads scripts/rebuild-media.log (written by rebuild-media-from-local.ts --apply
 * via `tee`) plus a live Mongo count of listings still on res.cloudinary.com.
 * Auto-refreshes every 5s. Stop with Ctrl+C.
 *
 *   npx tsx scripts/rebuild-status-server.ts [--port 4545]
 */
import { createServer } from 'http';
import { existsSync, readFileSync, statSync } from 'fs';
import path from 'path';

const PORT = Number(process.argv[process.argv.indexOf('--port') + 1]) || 4545;
const LOG_PATH = path.resolve(process.cwd(), 'scripts', 'rebuild-media.log');
const TOTAL_TARGET = 1829; // dry-run resolvable count

const APP_ORIGIN = (() => {
  try {
    const raw = readFileSync(path.resolve(process.cwd(), '.env.local'), 'utf8');
    const m = raw.match(/^NEXT_PUBLIC_APP_URL=(.+)$/m);
    return (m?.[1]?.trim() || 'https://digitproperties.com').replace(/\/+$/, '');
  } catch {
    return 'https://digitproperties.com';
  }
})();

// ---------------------------------------------------------------------------
// Status collection
// ---------------------------------------------------------------------------
let mongo: typeof import('mongoose') | null = null;
let mongoReady = false;
let mongoCache: { remaining: number; at: number } = { remaining: -1, at: 0 };

async function ensureMongo() {
  if (mongoReady) return mongo;
  mongoReady = true;
  try {
    const { config } = await import('dotenv');
    const envPath = path.resolve(process.cwd(), '.env.local');
    if (existsSync(envPath)) config({ path: envPath });
    if (!process.env.MONGODB_URI) return null;
    mongo = (await import('mongoose')).default;
    const { mongoUriForConnect } = await import('./lib/mongo-uri');
    await mongo.connect(mongoUriForConnect(process.env.MONGODB_URI));
  } catch (e) {
    console.warn('mongo status unavailable:', e instanceof Error ? e.message : e);
    mongo = null;
  }
  return mongo;
}

async function remainingCloudinary(): Promise<number> {
  if (Date.now() - mongoCache.at < 15_000) return mongoCache.remaining;
  const m = await ensureMongo();
  if (!m) return -1;
  try {
    const col = m.connection.db!.collection('listings');
    mongoCache = {
      remaining: await col.countDocuments({
        $or: [{ 'images.url': /res\.cloudinary\.com/i }, { 'videos.url': /res\.cloudinary\.com/i }],
      }),
      at: Date.now(),
    };
  } catch {
    mongoCache = { remaining: -1, at: Date.now() };
  }
  return mongoCache.remaining;
}

type Status = {
  rebuilt: number;
  failed: number;
  uploads: number;
  remainingCloudinary: number;
  ratePerMin: number | null;
  etaMin: number | null;
  lastLines: { text: string; url: string | null }[];
  logMtime: string | null;
  running: boolean;
};

async function collectStatus(): Promise<Status> {
  const lines = existsSync(LOG_PATH) ? readFileSync(LOG_PATH, 'utf8').split(/\r?\n/) : [];
  const rebuiltLines = lines.filter((l) => l.startsWith('rebuilt '));
  const rebuilt = rebuiltLines.length;
  const failed = lines.filter((l) => /\bFAIL\b/.test(l)).length;
  const remaining = await remainingCloudinary();

  // Rate over the run: mtimes aren't per-line, so estimate from the last 100
  // rebuilt lines vs log mtime is unreliable — use first/last timestamps we can
  // derive only if the log has timestamped lines; otherwise null.
  const ratePerMin: number | null = null;
  const etaMin: number | null = null;

  const lastLines = lines
    .filter(Boolean)
    .slice(-40)
    .reverse()
    .map((l) => {
      const m = l.match(/^rebuilt (\S+?)(?=: )/);
      const url = m ? (m[1].startsWith('http') ? m[1] : `${APP_ORIGIN}/listings/${m[1]}`) : null;
      return { text: l, url };
    });

  const st = existsSync(LOG_PATH) ? statSync(LOG_PATH) : null;
  return {
    rebuilt,
    failed,
    uploads: rebuilt, // each rebuilt line = one listing updated
    remainingCloudinary: remaining,
    ratePerMin,
    etaMin,
    lastLines,
    logMtime: st ? new Date(st.mtimeMs).toISOString() : null,
    running: st ? Date.now() - st.mtimeMs < 120_000 : false,
  };
}

// ---------------------------------------------------------------------------
// HTML
// ---------------------------------------------------------------------------
const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><title>Media rebuild status</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { font: 14px/1.5 ui-monospace, Consolas, monospace; background: #0d1117; color: #c9d1d9; margin: 0; padding: 24px; max-width: 880px; }
  h1 { font-size: 18px; color: #f0f6fc; margin: 0 0 4px; }
  .sub { color: #8b949e; font-size: 12px; margin-bottom: 20px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
  .card { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 14px; }
  .card .v { font-size: 26px; font-weight: 700; color: #f0f6fc; }
  .card .l { font-size: 11px; color: #8b949e; text-transform: uppercase; letter-spacing: .05em; }
  .ok .v { color: #3fb950; } .warn .v { color: #d29922; } .bad .v { color: #f85149; }
  .bar { height: 10px; background: #21262d; border-radius: 6px; overflow: hidden; margin-bottom: 8px; }
  .bar > div { height: 100%; background: #1f6feb; transition: width .5s; }
  .barlabel { font-size: 12px; color: #8b949e; margin-bottom: 20px; display: flex; justify-content: space-between; }
  #log { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 12px 14px; height: 46vh; overflow-y: auto; white-space: pre-wrap; font-size: 12px; }
  #log div { padding: 1px 0; }
  .fail { color: #f85149; }
  .pulse { display:inline-block; width:8px; height:8px; border-radius:50%; margin-right:6px; }
  .pulse.on { background:#3fb950; box-shadow:0 0 6px #3fb950; } .pulse.off { background:#8b949e; }
  a { color:#58a6ff; }
</style></head><body>
<h1><span id="pulse" class="pulse off"></span>Media rebuild — live status</h1>
<div class="sub">Source: scripts/rebuild-media.log + MongoDB · refreshes every 5s · stop the run with Ctrl+C in its terminal</div>
<div class="grid">
  <div class="card ok"><div class="v" id="rebuilt">–</div><div class="l">listings rebuilt</div></div>
  <div class="card"><div class="v" id="remaining">–</div><div class="l">still on cloudinary</div></div>
  <div class="card bad"><div class="v" id="failed">–</div><div class="l">failures</div></div>
  <div class="card"><div class="v" id="pct">–</div><div class="l">of 1,829 target</div></div>
</div>
<div class="bar"><div id="bar" style="width:0%"></div></div>
<div class="barlabel"><span id="progressText">–</span><span id="mtime">–</span></div>
<div id="log"></div>
<script>
async function tick() {
  try {
    const s = await (await fetch('/api/status')).json();
    document.getElementById('rebuilt').textContent = s.rebuilt;
    document.getElementById('remaining').textContent = s.remainingCloudinary < 0 ? '?' : s.remainingCloudinary;
    document.getElementById('failed').textContent = s.failed;
    const pct = Math.min(100, Math.round(s.rebuilt / ${TOTAL_TARGET} * 100));
    document.getElementById('pct').textContent = pct + '%';
    document.getElementById('bar').style.width = pct + '%';
    document.getElementById('progressText').textContent = s.rebuilt + ' / ' + ${TOTAL_TARGET} + ' rebuilt';
    document.getElementById('mtime').textContent = 'log updated ' + (s.logMtime ? new Date(s.logMtime).toLocaleTimeString() : 'never');
    document.getElementById('pulse').className = 'pulse ' + (s.running ? 'on' : 'off');
    const el = document.getElementById('log');
    el.innerHTML = s.lastLines.map(l => {
      const cls = /FAIL/.test(l.text) ? 'fail' : '';
      const esc = l.text.replace(/</g,'&lt;');
      return '<div class="' + cls + '">' + (l.url ? '<a href="' + l.url + '" target="_blank">' + esc + '</a>' : esc) + '</div>';
    }).join('');
  } catch (e) { /* retry next tick */ }
}
tick(); setInterval(tick, 5000);
</script></body></html>`;

// ---------------------------------------------------------------------------
createServer(async (req, res) => {
  if (req.url === '/api/status') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(await collectStatus()));
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(PAGE);
}).listen(PORT, () => console.log(`Status page: http://localhost:${PORT}`));
