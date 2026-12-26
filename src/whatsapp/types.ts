export type StoredMessage = {
  id: string;
  from: string;
  /** Sender's jid. In groups this is the participant, not the chat. */
  fromJid: string;
  body: string;
  timestamp: string;
  fromMe: boolean;
  hasMedia: boolean;
};

export type StoredChat = {
  id: string;
  name: string;
  isGroup: boolean;
  unreadCount: number;
  lastTs: number;
};

/** Everything the MCP tools need from WhatsApp. Tests supply a fake one. */
export interface WhatsAppClient {
  ensureReady(): Promise<void>;
  isHistorySynced(): boolean;
  listChats(limit: number): StoredChat[];
  chatExists(chatId: string): boolean;
  getChat(chatId: string): StoredChat | undefined;
  getMessages(chatId: string, limit: number): StoredMessage[];
  /** Returns the new message's id. */
  sendText(chatId: string, message: string): Promise<string>;
}
