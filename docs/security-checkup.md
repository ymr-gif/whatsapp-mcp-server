# Security and reliability checkup

Open items, most urgent first. Tick each one after its check passes. Use a test contact you
control for anything that sends.

## Security

- [ ] **1. QR page open to the network** (`src/whatsapp/qr.ts`)
  - Fix: listen on `127.0.0.1`, reject other `Host` headers, close the page and delete `qr.png`
    once connected.
  - Check: while linking, `ss -ltn | grep 8787` shows `127.0.0.1:8787` only. After linking,
    nothing listens and `qr.png` is gone.
- [ ] **2. Sending: no confirmation, unknown numbers accepted** (`src/tools/send-message.ts`)
  - Fix: refuse chats that fail `chatExists`; require a yes in code (MCP elicitation or an
    allowed-recipient list); set `destructiveHint: true`.
  - Check: with the fake client, sending to an unknown number returns an error and nothing is
    sent. A send without a yes sends nothing.
- [ ] **3. Sender's own name replaces a saved name** (`src/whatsapp/ingest.ts`)
  - Fix: keep saved names apart from self-chosen ones; saved names win.
  - Check: a test saves a contact name, then receives a different self-chosen name for the same
    number. The saved name stays.
- [ ] **4. Open file permissions** (`src/index.ts`, `scripts/link.mjs`, `src/whatsapp/store.ts`)
  - Fix: set `process.umask(0o077)` at startup in both entry points; `chmod` existing files.
  - Check: after a new message is saved,
    `stat -c '%a %n' .baileys-store.json .baileys-auth` shows `600` and `700`.

## Reliability

- [ ] **5. Store loads before the lock** (`connection.ts`). Fix: load after the lock. Check: a
      second server that waited keeps messages the first one saved.
- [ ] **6. Reconnect reloads the store** (`connection.ts`). Fix: load once per process. Check: a
      message received just before a dropped connection is still there.
- [ ] **7. A damaged store is overwritten** (`store.ts`). Fix: rename it aside before starting
      empty. Check: start with a broken test file; a copy of it remains.
- [ ] **8. `since_date` results are cut silently** (`get-messages.ts`). Fix: return `truncated`.
      Check: with more matches than `limit`, it is `true`.
- [ ] **9. `npm audit` reports `zod` 3.** Fix: move to `zod` 4. Check: `npm audit` is clean and
      `npm run check` passes.

After any fix: `npm run check`, then update the README security section.
