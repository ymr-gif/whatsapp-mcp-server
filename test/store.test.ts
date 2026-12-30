import type { WAMessage } from "@whiskeysockets/baileys";
import { beforeEach, describe, expect, it } from "vitest";
import { recordContact, recordLidMappings, recordMessage } from "../src/whatsapp/ingest.js";
import { normalizeJid } from "../src/whatsapp/jid.js";
import { chatExists, getMessages, listChats, store } from "../src/whatsapp/store.js";

const ALEX = "15550100001@s.whatsapp.net";
const GROUP = "120363000000000001@g.us";

const incoming = (id: string, remoteJid: string, ts: number, extra = {}): WAMessage => ({
  key: { id, remoteJid, fromMe: false, ...extra },
  messageTimestamp: ts,
  pushName: "Alex Example",
  message: { conversation: `message ${id}` },
});

beforeEach(() => {
  store.chats = {};
  store.messages = {};
  store.savedNames = {};
  store.selfNames = {};
  store.contacts = {};
  store.lidToPn = {};
});

describe("normalizeJid", () => {
  it("accepts legacy ids and bare numbers", () => {
    expect(normalizeJid("15550100001@c.us")).toBe(ALEX);
    expect(normalizeJid("+1 (555) 010-0001")).toBe(ALEX);
    expect(normalizeJid(GROUP)).toBe(GROUP);
  });
});

describe("store", () => {
  it("keeps messages in time order without duplicates", () => {
    recordMessage(incoming("2", ALEX, 200));
    recordMessage(incoming("1", ALEX, 100));
    recordMessage(incoming("2", ALEX, 200));
    expect(getMessages(ALEX, 10).map((m) => m.id)).toEqual(["1", "2"]);
    expect(getMessages(ALEX, 1).map((m) => m.id)).toEqual(["2"]);
    expect(listChats(10)[0]).toMatchObject({ name: "Alex Example", lastTs: 200 });
  });

  it("names the group member, not the group, as sender", () => {
    recordMessage(incoming("1", GROUP, 100, { participant: ALEX }));
    expect(getMessages(GROUP, 10)[0]).toMatchObject({ from: "Alex Example", fromJid: ALEX });
  });

  it("files an @lid alias under the phone number", () => {
    recordLidMappings([{ pn: ALEX, lid: "999000111@lid" }]);
    recordMessage(incoming("1", "999000111@lid", 100));
    expect(chatExists(ALEX)).toBe(true);
  });

  it("renames a direct chat when the contact arrives", () => {
    recordMessage(incoming("1", ALEX, 100));
    recordContact({ id: ALEX, name: "Alex E." });
    expect(listChats(1)[0].name).toBe("Alex E.");
  });
});
