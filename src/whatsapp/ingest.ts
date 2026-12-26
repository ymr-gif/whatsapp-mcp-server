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

function chatDisplayName(jid: string): string {
  const resolved = resolveLid(jid);
  return store.contacts[resolved] || store.contacts[jid] || resolved.split("@")[0];
}

export function recordLidMappings(mappings: { pn: string; lid: string }[]): void {
  for (const { pn, lid } of mappings) {
    if (!pn || !lid) continue;
    store.lidToPn[normalizeJid(lid)] = normalizeJid(pn);
  }
}

function senderOf(m: WAMessage, chatJid: string): { jid: string; name: string } {
  if (m.key?.fromMe) return { jid: "me", name: "Me" };

  // In a group, remoteJid is the group itself; the sender is `participant`.
  const raw = m.key?.participant ?? m.participant ?? chatJid;
  const jid = resolveLid(normalizeJid(String(raw)));
  // History-synced messages have no pushName, hence the fallbacks.
  const name = store.contacts[jid] ?? m.pushName ?? jid.split("@")[0];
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

  list.sort((a, b) => +new Date(a.timestamp) - +new Date(b.timestamp));
  if (list.length > MAX_MESSAGES_PER_CHAT) list.splice(0, list.length - MAX_MESSAGES_PER_CHAT);

  const chat = (store.chats[jid] ??= {
    id: jid,
    name: chatDisplayName(jid),
    isGroup: isGroupJid(jid),
    unreadCount: 0,
    lastTs: ts,
  });
  if (ts > chat.lastTs) chat.lastTs = ts;

  // Learn the sender's name from pushName, for group members too.
  if (!m.key?.fromMe && m.pushName && sender.jid !== "me" && !store.contacts[sender.jid]) {
    store.contacts[sender.jid] = m.pushName;
    if (!isGroupJid(jid) && sender.jid === jid) chat.name = m.pushName;
  }
}

/** Fix names on messages stored before their contact was known. */
export function backfillSenderNames(): void {
  let fixed = 0;
  for (const messages of Object.values(store.messages)) {
    for (const m of messages) {
      if (m.fromMe || !m.fromJid) continue;
      const known = store.contacts[resolveLid(m.fromJid)] ?? store.contacts[m.fromJid];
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
  const subject = (c as { subject?: string }).subject;
  const name = c.name ?? subject ?? existing?.name ?? chatDisplayName(jid);
  store.chats[jid] = {
    id: jid,
    name,
    isGroup: isGroupJid(jid),
    unreadCount: c.unreadCount ?? existing?.unreadCount ?? 0,
    lastTs: Number(c.conversationTimestamp ?? existing?.lastTs ?? 0),
  };
  if (name && !isGroupJid(jid)) store.contacts[jid] ??= name;
}

export function recordContact(c: Contact): void {
  if (!c.id) return;
  const jid = resolveLid(normalizeJid(c.id));
  const name = c.name ?? c.notify ?? c.verifiedName;
  if (!name) return;
  store.contacts[jid] = name;
  // A contact may be addressed by either alias, so index both.
  const lidAlias = Object.entries(store.lidToPn).find(([, pn]) => pn === jid)?.[0];
  if (lidAlias) store.contacts[lidAlias] = name;
  if (store.chats[jid] && !store.chats[jid].isGroup) store.chats[jid].name = name;
}
