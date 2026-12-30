// Turns Baileys events into store entries.

import type { Chat, Contact, WAMessage } from "@whiskeysockets/baileys";
import { isGroupJid, normalizeJid } from "./jid.js";
import { hasMedia, messageBody } from "./message.js";
import { store } from "./store.js";
import type { StoredMessage } from "./types.js";

const MAX_MESSAGES_PER_CHAT = 1000;
const STATUS_JID = "status@broadcast";

/** Follow an @lid alias to the phone jid when the mapping is known. */
function resolveLid(jid: string): string {
  return jid.endsWith("@lid") ? (store.lidToPn[jid] ?? jid) : jid;
}

/** A stored name, ignoring old entries that only repeat the number. */
function nameIn(names: Record<string, string>, id: string): string | undefined {
  return names[id] !== id.split("@")[0] ? names[id] : undefined;
}

/** The best name known for someone. A name you saved beats one they chose. */
function knownName(jid: string): string | undefined {
  // `contacts` may hold a saved name from an older store, so it ranks above self-chosen ones.
  for (const names of [store.savedNames, store.contacts, store.selfNames]) {
    const name = nameIn(names, resolveLid(jid)) ?? nameIn(names, jid);
    if (name) return name;
  }
  return undefined;
}

function renameDirectChat(jid: string): void {
  const chat = store.chats[jid];
  if (chat && !chat.isGroup) chat.name = knownName(jid) ?? chat.name;
}

export function recordLidMappings(mappings: { pn: string; lid: string }[]): void {
  for (const { pn, lid } of mappings) {
    if (!pn || !lid) continue;
    const lidJid = normalizeJid(lid);
    const pnJid = normalizeJid(pn);
    store.lidToPn[lidJid] = pnJid;
    // A name that arrived under the alias now belongs to the number too.
    for (const names of [store.savedNames, store.contacts, store.selfNames]) {
      const name = nameIn(names, lidJid);
      if (name && !nameIn(names, pnJid)) names[pnJid] = name;
    }
    joinChats(lidJid, pnJid);
    renameDirectChat(pnJid);
  }
}

function joinChats(from: string, to: string): void {
  if (from === to) return;

  const moved = store.messages[from];
  if (moved) {
    const byId = new Map([...moved, ...(store.messages[to] ?? [])].map((m) => [m.id, m]));
    store.messages[to] = oldestFirst([...byId.values()]);
    delete store.messages[from];
  }

  const old = store.chats[from];
  if (old) {
    const kept = store.chats[to];
    const named = [kept, old].find((c) => c && c.name !== c.id.split("@")[0]);
    store.chats[to] = {
      id: to,
      name: named?.name ?? to.split("@")[0],
      isGroup: false,
      unreadCount: Math.max(old.unreadCount, kept?.unreadCount ?? 0),
      lastTs: Math.max(old.lastTs, kept?.lastTs ?? 0),
    };
    delete store.chats[from];
  }
}

function oldestFirst(list: StoredMessage[]): StoredMessage[] {
  list.sort((a, b) => +new Date(a.timestamp) - +new Date(b.timestamp));
  if (list.length > MAX_MESSAGES_PER_CHAT) list.splice(0, list.length - MAX_MESSAGES_PER_CHAT);
  return list;
}

function senderOf(m: WAMessage, chatJid: string): { jid: string; name: string } {
  if (m.key?.fromMe) return { jid: "me", name: "Me" };

  // In a group, remoteJid is the group itself; the sender is `participant`.
  const raw = m.key?.participant ?? m.participant ?? chatJid;
  const jid = resolveLid(normalizeJid(String(raw)));
  // History-synced messages have no pushName, hence the fallbacks.
  const name = knownName(jid) ?? m.pushName ?? jid.split("@")[0];
  return { jid, name };
}

export function recordMessage(m: WAMessage): void {
  const jid = m.key?.remoteJid ? resolveLid(normalizeJid(m.key.remoteJid)) : null;
  if (!jid || jid === STATUS_JID) return;

  const ts = Number(m.messageTimestamp ?? 0);
  const sender = senderOf(m, jid);
  const entry: StoredMessage = {
    id: m.key?.id ?? "",
    from: sender.name,
    fromJid: sender.jid,
    body: messageBody(m),
    timestamp: new Date(ts * 1000).toISOString(),
    fromMe: Boolean(m.key?.fromMe),
    hasMedia: hasMedia(m),
  };

  const list = (store.messages[jid] ??= []);
  const existing = list.findIndex((x) => x.id === entry.id);
  if (existing >= 0) list[existing] = entry;
  else list.push(entry);

  oldestFirst(list);

  const chat = (store.chats[jid] ??= {
    id: jid,
    name: knownName(jid) ?? jid.split("@")[0],
    isGroup: isGroupJid(jid),
    unreadCount: 0,
    lastTs: ts,
  });
  if (ts > chat.lastTs) chat.lastTs = ts;

  // Learn the sender's name from pushName, for group members too.
  if (!m.key?.fromMe && m.pushName && sender.jid !== "me" && !knownName(sender.jid)) {
    store.selfNames[sender.jid] = m.pushName;
    if (!isGroupJid(jid) && sender.jid === jid) chat.name = m.pushName;
  }
}

/** Fix names on messages stored before their contact was known. */
export function backfillSenderNames(): void {
  let fixed = 0;
  for (const messages of Object.values(store.messages)) {
    for (const m of messages) {
      if (m.fromMe || !m.fromJid) continue;
      m.fromJid = resolveLid(m.fromJid);
      const known = knownName(m.fromJid);
      if (known && m.from !== known) {
        m.from = known;
        fixed++;
      }
    }
  }
  if (fixed) process.stderr.write(`Backfilled ${fixed} sender names\n`);
}

export function recordChat(c: Chat | Partial<Chat>): void {
  if (!c.id) return;
  const jid = resolveLid(normalizeJid(c.id));
  if (jid === STATUS_JID) return;

  const existing = store.chats[jid];
  const { subject, username } = c as { subject?: string; username?: string };
  const isGroup = isGroupJid(jid);
  // A direct chat's title is normally your saved name. A contact event overrides it.
  if (!isGroup && c.name && c.name !== username) store.savedNames[jid] ??= c.name;
  const name =
    (isGroup ? undefined : knownName(jid)) ??
    c.name ??
    subject ??
    existing?.name ??
    jid.split("@")[0];
  store.chats[jid] = {
    id: jid,
    name,
    isGroup,
    unreadCount: c.unreadCount ?? existing?.unreadCount ?? 0,
    lastTs: Number(c.conversationTimestamp ?? existing?.lastTs ?? 0),
  };
}

export function recordContact(c: Contact): void {
  if (!c.id) return;
  const id = normalizeJid(c.id);
  const lid = c.lid ?? (id.endsWith("@lid") ? id : undefined);
  const pn = c.phoneNumber ?? (id.endsWith("@s.whatsapp.net") ? id : undefined);
  if (lid && pn) recordLidMappings([{ lid, pn }]);
  const jid = resolveLid(id);
  // `name` is from your address book, unless it is only their username filling a gap.
  const saved = c.name !== c.username ? c.name : undefined;
  const chosen = c.notify ?? c.verifiedName ?? c.name;
  if (saved) store.savedNames[jid] = saved;
  else if (chosen) store.selfNames[jid] = chosen;
  renameDirectChat(jid);
}
