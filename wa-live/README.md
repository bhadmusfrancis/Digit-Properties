# wa-live — live WhatsApp ingestion (groups + DMs)

Captures property posts from WhatsApp groups **and 1:1 direct messages** without
manual exports, feeding the existing `import-whatsapp-chat-batch.ts` pipeline.

- **Groups** → `WhatsApp Chat - LIVE <group>/` → imported under the `--email` author.
- **DMs** → `WhatsApp Chat - LIVE DM <phone>/` → imported under the sender's own
  account (matched by verified `User.phone`; falls back to the `--email` author
  when the sender isn't a verified user).

Two ingest paths (pick one — they write the same folders):

| Path | Stack | Cost | Best for |
|------|-------|------|----------|
| **A. Baileys listener** | Node script in this folder | Free | Full control, runs anywhere Node 20+ runs |
| **B. WAHA webhook** | WAHA Docker container → `waha-webhook.mjs` | Free (WAHA Core) | HTTP/webhook ops, easier remote deploy |

> Both are unofficial (WhatsApp Web protocol). Use a **dedicated SIM/number**,
> keep it **read-only**, and keep the manual export flow as backfill/fallback.

---

## Architecture

```
WhatsApp groups ──► listener (Baileys | WAHA webhook)
                    │  dedupes by message id, downloads media
                    ▼
        <repo>/WhatsApp Chat - LIVE <group>/
            chat.txt   [d/m/yyyy, h:mm:ss AM/PM] ~ Name ~ (+2348…): body <attached: IMG-….jpg>
            _chat.txt  raw-format mirror (required by importer)
            IMG-…/VID-…  media files
                    │
                    ▼  node run-import.mjs   (scheduled)
        import-whatsapp-chat-batch.ts --source-dir <folder> --skip-build
            real-estate filter → price check → dedupe vs All_chats + Mongo (wa-fp)
            → Cloudflare upload (Images/R2) → Mongo import → append All_chats → dedupe listings
```

The listener never posts, never marks messages read, and
`markOnlineOnConnect: false` keeps the number invisible in the groups.

---

## Prerequisites

1. **Dedicated SIM/number.** A cheap prepaid Nigerian SIM in any spare phone.
   Do NOT use your main or business number — unofficial clients can be banned.
   Join it to every target group (ask admins for invite links).
2. **Node.js 20+** (same toolchain the web app uses).
3. `web/node_modules` installed and `web/.env.local` configured
   (`MONGODB_URI`, Cloudflare R2 vars) — required for real imports.
4. Python 3 + `rapidfuzz` (only if you ever run without `--skip-build`; not needed here).

---

## Path A — Baileys listener

### A1. Install

```bash
cd wa-live
npm install
cp config.example.json config.json
```

### A2. Pair the dedicated number

```bash
node baileys-listener.mjs
# scan the QR with the dedicated phone (WhatsApp → Linked devices)
# or pair by code: node baileys-listener.mjs --pair 2348012345678
```

Session is stored in `wa-live/auth/` (git-ignored). After pairing you'll see a
code-515 stream restart once — the script auto-reconnects. On first connect it
also downloads ~3 days of group history (more with the desktop profile it uses).

### A3. Discover group JIDs

```bash
node baileys-listener.mjs --list-groups
#  120363000000000000@g.us  NIGERIA MARKET
#  120363111111111111@g.us  WORLD MARKET 🏤🚗
```

Edit `config.json`: either add each JID with a display `name`, or set
`"captureAllGroups": true` to capture every group the number is in
(group subject becomes the folder name).

Set `"captureDirectMessages": true` to also capture 1:1 messages sent to the
dedicated number — that's the "user WhatsApps a listing to us" flow. Each sender
gets a `WhatsApp Chat - LIVE DM <phone>` folder and the importer attributes the
listing to their account (verified `User.phone` match; unverified senders fall
back to the `--email` author).

**DMs auto-import.** ~90s after a DM batch settles, the listener runs
`run-import.mjs --dm --only <folder>` for that sender (config:
`"autoImportDirectMessages": false` disables). Group folders are untouched by
this — they only import via the scheduled sweep. When a DM listing lands on a
matched non-admin user, `sendChatUploadListingEmail` notifies them by email;
fallback-author imports stay silent.

**WhatsApp auto-replies.** The importer writes per-message outcomes to
`<folder>/_import-results.jsonl` (created / duplicate / no_price). After each
auto-import the listener DMs the sender about fresh outcomes — including a link
to the existing listing when a duplicate matches one in Mongo. Old messages on
re-sweeps never trigger re-replies (<6h window). Config:
`"replyToDirectMessages": false` disables. Note: replying makes the number
no longer strictly read-only — replies are sent only for import outcomes.

**Unverified senders.** Listings from phones not yet verified on an account are
tagged `wa-sender:<digits>` and owned by the fallback author. Reconcile later:

```bash
cd web
npx tsx scripts/reassign-dm-listings.ts          # report
npx tsx scripts/reassign-dm-listings.ts --apply  # reassign + email users
```

### A4. Run

```bash
node baileys-listener.mjs
```

Every captured message appends to `WhatsApp Chat - LIVE <group>/chat.txt` +
`_chat.txt` and saves media beside them. Sender phone numbers come from the
participant JID — no `contacts.txt` guessing needed. LID-masked senders (newer
WhatsApp privacy IDs) fall back to `participantPn` when available, else `unknown`.

Keep it running with PM2/Task Scheduler (`pm2 start baileys-listener.mjs
--name wa-live`), or on a $4 VPS + `pm2 startup`.

---

## Path B — WAHA webhook

### B1. Run WAHA

```bash
docker run -d --name waha -p 3000:3000 \
  -e WHATSAPP_API_KEY=<generate-a-key> \
  -e WHATSAPP_HOOK_URL=http://<receiver-host>:3855/webhook \
  -e WHATSAPP_HOOK_EVENTS=message,message.any \
  devlikeapro/waha
```

Open `http://localhost:3000/dashboard`, create session `default`, scan the QR
with the dedicated number (or use pairing code endpoint).

### B2. Run the receiver

```bash
cd wa-live
WAHA_BASE=http://localhost:3000 WAHA_API_KEY=<same-key> node waha-webhook.mjs
# listens on :3855  →  POST /webhook
```

Configure `config.json` groups the same way (`@g.us` JIDs; WAHA's
`GET /api/{session}/groups` lists them).

> The same pattern works for hosted services (Whapi.Cloud ~$29/mo, Maytapi
> ~$24/mo): they emit message webhooks with media URLs — adapt the `media.url`
> fetch + auth header in `waha-webhook.mjs`.

---

## Import into listings

```bash
cd wa-live
node run-import.mjs              # folders whose chat.txt changed
node run-import.mjs --force      # everything
node run-import.mjs --dry-run    # preview only
node run-import.mjs --dm         # DM folders only (user uploads)
node run-import.mjs --groups     # group folders only
node run-import.mjs --dm --only "WhatsApp Chat - LIVE DM 2348…"  # one sender
```

Each live folder is imported via
`npx tsx scripts/import-whatsapp-chat-batch.ts --source-dir <folder> --skip-build`.
`--skip-build` is correct: the listener writes `chat.txt` in final format
(sender phone already embedded).

**Schedule it** — Windows Task Scheduler (hourly):

```
Program:  node
Args:     C:\Users\User\Desktop\Digit-Properties\wa-live\run-import.mjs
Start in: C:\Users\User\Desktop\Digit-Properties\wa-live
```

or cron: `0 * * * * cd /path/Digit-Properties/wa-live && node run-import.mjs`

Re-running is safe: importer dedupes against `All_chats.txt` and Mongo `wa-fp`
before any Cloudflare media upload.

---

## Protocol rules (unchanged, enforced by the importer)

- Only real-estate posts with `price > 0` are imported.
- Neighbouring same-sender media/text posts merge into one listing.
- Descriptions <250 chars rewritten; originals kept in `All_chats.txt` +
  `originalDescription` with `wa-fp` link and `wa-rewritten` tag.
- `contactSource: 'author'` default.

---

## Ops playbook

| Situation | Action |
|-----------|--------|
| QR re-scan requested | `node baileys-listener.mjs` shows a fresh QR; session persists in `auth/` |
| `loggedOut` / ban | Number is dead. New SIM → delete `wa-live/auth/` → re-pair → rejoin groups. Messages already in `All_chats.txt`/DB are unaffected. |
| Removed from a group | Listener logs `REMOVED from group …`. Rejoin via admin invite; gap = messages missed while away (wa-fp dedupe covers overlap). |
| Deep backfill (>3 days) | Phone-side manual export still wins — drop the export folder in repo root and run the normal importer. |
| chat.txt getting huge | After a successful import you may archive the folder (rename to `…-archived-YYYYMM`); dedupe lives in `All_chats.txt` + Mongo. Keep media until imports settle if you want merge-neighbours to keep working. |
| Reconnect storms | Check the phone has data/Wi-Fi and WhatsApp isn't logged out; the listener retries every 5s. |

**Warm-up:** for the first week keep the number paired on a real phone, join
groups gradually (2–3/day), don't send anything, don't mass-fetch history.
Read-only numbers joining groups slowly rarely trip anti-spam.

---

## File map

```
wa-live/
  baileys-listener.mjs   Path A listener (QR/pairing, history sync, media)
  waha-webhook.mjs       Path B receiver (WAHA webhook → same folders)
  run-import.mjs         scheduled importer over "WhatsApp Chat - LIVE *"
  lib/writer.mjs         shared: folder writer, media naming, msg-id ledger
  config.example.json    group allowlist / captureAllGroups
  state/                 seen message ids, import mtimes, group subjects
  auth/                  Baileys credentials (never commit)
```
