import type { WAMessage } from "@whiskeysockets/baileys";

const NO_TEXT = "[media/sticker/no-text]";

export function messageBody(m: WAMessage): string {
  const msg = m.message;
  if (!msg) return NO_TEXT;
  return (
    msg.conversation ??
    msg.extendedTextMessage?.text ??
    msg.imageMessage?.caption ??
    msg.videoMessage?.caption ??
    msg.documentMessage?.caption ??
    NO_TEXT
  );
}

export function hasMedia(m: WAMessage): boolean {
  const msg = m.message;
  if (!msg) return false;
  return Boolean(
    msg.imageMessage ||
    msg.videoMessage ||
    msg.audioMessage ||
    msg.documentMessage ||
    msg.stickerMessage,
  );
}
