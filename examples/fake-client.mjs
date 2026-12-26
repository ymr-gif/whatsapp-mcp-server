// A pretend WhatsApp with made-up people. Used by the demo and the tests.

const ALEX = "15550100001@s.whatsapp.net";
const HIKERS = "120363000000000001@g.us";

const message = (id, from, body, timestamp, fromMe = false) => ({
  id,
  from,
  fromJid: fromMe ? "me" : ALEX,
  body,
  timestamp,
  fromMe,
  hasMedia: false,
});

export function createFakeClient() {
  const chats = [
    { id: ALEX, name: "Alex Example", isGroup: false, unreadCount: 1, lastTs: 1767348000 },
    { id: HIKERS, name: "Weekend Hikers", isGroup: true, unreadCount: 0, lastTs: 1767261600 },
  ];
  const messages = {
    [ALEX]: [
      message("A1", "Alex Example", "Lunch on Friday?", "2026-01-01T09:00:00.000Z"),
      message("A2", "Me", "Sure. Noon?", "2026-01-01T09:05:00.000Z", true),
      message("A3", "Alex Example", "Noon works. The noodle place?", "2026-01-02T10:00:00.000Z"),
    ],
    [HIKERS]: [],
  };
  const sent = [];

  return {
    sent,
    ensureReady: async () => {},
    isHistorySynced: () => true,
    listChats: (limit) => chats.slice(0, limit),
    chatExists: (id) => id in messages,
    getChat: (id) => chats.find((c) => c.id === id),
    getMessages: (id, limit) => (messages[id] ?? []).slice(-limit),
    sendText: async (to, body) => {
      sent.push({ to, body });
      return `FAKE${sent.length}`;
    },
  };
}
