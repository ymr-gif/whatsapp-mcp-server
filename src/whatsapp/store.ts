// Baileys v7 has no in-memory store, and WhatsApp only pushes full history on
// first link. So chats and messages are collected from events and saved to disk;
// otherwise every restart would start with nothing.

import fs from "fs";
import { normalizeJid } from "./jid.js";
import { STORE_PATH } from "./paths.js";
import type { StoredChat, StoredMessage } from "./types.js";

type Store = {
  chats: Record<string, StoredChat>;
  messages: Record<string, StoredMessage[]>;
  /** Names from your address book. These win. */
  savedNames: Record<string, string>;
  /** Names people chose for themselves. */
  selfNames: Record<string, string>;
  /** Older store files mixed both kinds here. Read, never added to by new names. */
  contacts: Record<string, string>;
  /** WhatsApp addresses some contacts by an @lid alias; this maps it to the phone jid. */
  lidToPn: Record<string, string>;
};

export const store: Store = {
  chats: {},
  messages: {},
  savedNames: {},
  selfNames: {},
  contacts: {},
  lidToPn: {},
};

// Set if a damaged store could not be moved, so that nothing is written over it.
let keepFileAsIs = false;

/** Renames a store that cannot be read, so a later save does not destroy it. */
function setAside(reason: unknown): void {
  const copy = `${STORE_PATH}.damaged-${Date.now()}`;
  try {
    fs.chmodSync(STORE_PATH, 0o600);
    fs.renameSync(STORE_PATH, copy);
    process.stderr.write(`Store could not be read (${String(reason)}). Kept as ${copy}\n`);
  } catch (e) {
    keepFileAsIs = true;
    process.stderr.write(`Store could not be read or moved; nothing will be saved: ${String(e)}\n`);
  }
}

export function loadStore(): void {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("not a store");
  } catch (e) {
    // A missing file is a first run. Anything else is damage.
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") setAside(e);
    return;
  }
  try {
    store.chats = raw.chats ?? {};
    store.messages = raw.messages ?? {};
    store.savedNames = raw.savedNames ?? {};
    store.selfNames = raw.selfNames ?? {};
    store.contacts = raw.contacts ?? {};
    store.lidToPn = raw.lidToPn ?? {};
    const messageCount = Object.values(store.messages).reduce((n, m) => n + m.length, 0);
    process.stderr.write(
      `Loaded store: ${Object.keys(store.chats).length} chats, ${messageCount} messages\n`,
    );
  } catch (e) {
    setAside(e); // valid JSON with the wrong shape inside
  }
}

let saveTimer: NodeJS.Timeout | null = null;

export function saveStoreSoon(): void {
  if (saveTimer || keepFileAsIs) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      // Write then rename, so a crash mid-write can't truncate the store.
      const tmp = STORE_PATH + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(store));
      fs.chmodSync(tmp, 0o600); // a leftover tmp file keeps its old permissions
      fs.renameSync(tmp, STORE_PATH);
    } catch (e) {
      process.stderr.write("Store save failed: " + String(e) + "\n");
    }
  }, 1000);
  saveTimer.unref();
}

export function listChats(limit: number): StoredChat[] {
  return Object.values(store.chats)
    .sort((a, b) => b.lastTs - a.lastTs)
    .slice(0, limit);
}

export function getMessages(chatId: string, limit: number): StoredMessage[] {
  const all = store.messages[normalizeJid(chatId)] ?? [];
  return all.slice(Math.max(0, all.length - limit));
}

export function chatExists(chatId: string): boolean {
  return Boolean(store.chats[normalizeJid(chatId)]);
}

export function getChat(chatId: string): StoredChat | undefined {
  return store.chats[normalizeJid(chatId)];
}
