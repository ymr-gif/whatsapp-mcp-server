import { ensureReady, isHistorySynced, sendText } from "./connection.js";
import { chatExists, getChat, getMessages, listChats } from "./store.js";
import type { WhatsAppClient } from "./types.js";

/** The real client. Nothing connects until ensureReady() is called. */
export const whatsappClient: WhatsAppClient = {
  ensureReady: () => ensureReady(),
  isHistorySynced,
  listChats,
  chatExists,
  getChat,
  getMessages,
  sendText,
};
