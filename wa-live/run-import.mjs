/**
 * Feeds every "WhatsApp Chat - LIVE …" batch folder into the existing importer.
 *
 *   node run-import.mjs            import folders whose chat.txt changed
 *   node run-import.mjs --force    import all live folders
 *   node run-import.mjs --dry-run  pass --dry-run to the importer (no DB writes)
 *   node run-import.mjs --dm       only "WhatsApp Chat - LIVE DM *" (1:1 uploads)
 *   node run-import.mjs --groups   only "WhatsApp Chat - LIVE <group>" folders
 *   node run-import.mjs --dm --only "WhatsApp Chat - LIVE DM 2348…"  one folder
 *   (--dm/--groups keep the two pipelines separate; the listener triggers
 *    --dm --only runs, the scheduled task sweeps everything.)
 *
 * Requires web/node_modules (tsx) and web/.env.local for a real upload.
 * Safe to run on a schedule (Task Scheduler / cron) — the importer's own
 * wa-fp + similarity dedupe skips already-imported messages.
 */
import { execFileSync } from 'child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const WEB = path.join(REPO_ROOT, 'web');
const IMPORTER = path.join(WEB, 'scripts', 'import-whatsapp-chat-batch.ts');
const TSX_CLI = path.join(WEB, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const STATE_FILE = path.join(HERE, 'state', 'import-state.json');

const DRY_RUN = process.argv.includes('--dry-run');
const FORCE = process.argv.includes('--force');
const DM_ONLY = process.argv.includes('--dm');
const GROUPS_ONLY = process.argv.includes('--groups');
const onlyIdx = process.argv.indexOf('--only');
const ONLY = onlyIdx >= 0 ? process.argv[onlyIdx + 1] : null;

const isDmDir = (name) => /^whatsapp chat - live dm /i.test(name);

function loadState() {
  try {
    return JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function liveDirs() {
  return readdirSync(REPO_ROOT, { withFileTypes: true })
    .filter((e) => e.isDirectory() && /^whatsapp chat - live /i.test(e.name))
    .map((e) => path.join(REPO_ROOT, e.name))
    .filter((d) => existsSync(path.join(d, 'chat.txt')) && existsSync(path.join(d, '_chat.txt')))
    .filter((d) => {
      const dm = isDmDir(path.basename(d));
      if (DM_ONLY && !dm) return false;
      if (GROUPS_ONLY && dm) return false;
      if (ONLY && path.basename(d).toLowerCase() !== ONLY.toLowerCase()) return false;
      return true;
    })
    .sort();
}

const state = loadState();
const dirs = liveDirs();

if (!dirs.length) {
  console.log('No live batch folders found.');
  process.exit(0);
}

for (const dir of dirs) {
  const name = path.basename(dir);
  const chatFile = path.join(dir, 'chat.txt');
  const mtime = statSync(chatFile).mtimeMs;
  const prev = state[name]?.chatMtimeMs || 0;

  if (!FORCE && mtime <= prev) {
    console.log(`— ${name}: unchanged since last import, skipping`);
    continue;
  }

  console.log(`\n=== Importing ${name} ===`);
  const args = [IMPORTER, '--source-dir', dir, '--skip-build'];
  if (DRY_RUN) args.push('--dry-run');
  try {
    if (existsSync(TSX_CLI)) {
      execFileSync(process.execPath, [TSX_CLI, ...args], { cwd: WEB, stdio: 'inherit' });
    } else {
      execFileSync('npx', ['tsx', ...args], { cwd: WEB, stdio: 'inherit', shell: process.platform === 'win32' });
    }
    if (!DRY_RUN) {
      state[name] = { chatMtimeMs: statSync(chatFile).mtimeMs, lastRunAt: new Date().toISOString() };
      writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
    }
  } catch (e) {
    console.log(`  importer exited with error for ${name} (status ${e.status ?? '?'}) — continuing`);
  }
}

console.log('\nDone.');
