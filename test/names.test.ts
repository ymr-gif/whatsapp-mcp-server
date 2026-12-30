// A name you saved must not be replaced by a name the sender chose.

import type { WAMessage } from "@whiskeysockets/baileys";
import fs from "fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  backfillSenderNames,
  recordChat,
  recordContact,
  recordLidMappings,
  recordMessage,
} from "../src/whatsapp/ingest.js";
import { getMessages, listChats, loadStore, saveStoreSoon, store } from "../src/whatsapp/store.js";

// Keep the test away from the real store file.
const dir = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("fs");
  const { tmpdir } = await import("os");
  return mkdtempSync(`${tmpdir()}/wa-names-`);
});
vi.mock("../src/whatsapp/paths.js", () => ({ STORE_PATH: `${dir}/store.json` }));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const ALEX = "15550100001@s.whatsapp.net";
const ALIAS = "999000111@lid";

const incoming = (id: string, pushName: string): WAMessage => ({
  key: { id, remoteJid: ALEX, fromMe: false },
  messageTimestamp: Number(id),
  pushName,
  message: { conversation: id },
});

const chatName = () => listChats(1)[0].name;
const senders = () => getMessages(ALEX, 10).map((m) => m.from);

beforeEach(() => {
  store.chats = {};
  store.messages = {};
  store.savedNames = {};
  store.selfNames = {};
  store.contacts = {};
  store.lidToPn = {};
});

describe("saved names", () => {
  it("stay when a contact update brings only their own name", () => {
    recordMessage(incoming("1", "Alex Official"));
    recordContact({ id: ALEX, name: "Mum" });
    recordContact({ id: ALEX, notify: "Alex Official" });
    recordContact({ id: ALEX, verifiedName: "Alex Ltd" });
    recordMessage(incoming("2", "Alex Official"));
    backfillSenderNames();
    expect(chatName()).toBe("Mum");
    expect(senders()).toEqual(["Mum", "Mum"]);
  });

  it("beat their own name when saved under the @lid alias first", () => {
    recordContact({ id: ALIAS, name: "Mum" });
    recordMessage(incoming("1", "Alex Official"));
    recordContact({ id: ALEX, notify: "Alex Official" });
    recordLidMappings([{ pn: ALEX, lid: ALIAS }]);
    recordMessage(incoming("2", "Alex Official"));
    expect(chatName()).toBe("Mum");
    expect(senders().at(-1)).toBe("Mum");
  });

  it("stay when they come from a store written by the old code", () => {
    store.contacts = { [ALEX]: "Mum" };
    recordMessage(incoming("1", "Alex Official"));
    recordContact({ id: ALEX, notify: "Alex Official" });
    expect(chatName()).toBe("Mum");
    expect(senders()).toEqual(["Mum"]);
  });

  it("are not replaced by a username or a chat title", () => {
    recordContact({ id: ALEX, name: "Mum" });
    recordMessage(incoming("1", "Alex Official"));
    recordContact({ id: ALEX, name: "cool_alex", username: "cool_alex" });
    recordChat({ id: ALEX, name: "Alex Official" });
    expect(chatName()).toBe("Mum");
  });

  it("survive a restart", () => {
    vi.useFakeTimers();
    recordContact({ id: ALEX, name: "Mum" });
    recordMessage(incoming("1", "Alex Official"));
    saveStoreSoon();
    vi.runAllTimers();
    vi.useRealTimers();

    store.chats = {};
    store.savedNames = {};
    loadStore();
    recordContact({ id: ALEX, notify: "Alex Official" });
    expect(chatName()).toBe("Mum");
  });

  it("replace their own name when you save one later", () => {
    recordMessage(incoming("1", "Alex Official"));
    recordContact({ id: ALEX, name: "Mum" });
    expect(chatName()).toBe("Mum");
  });
});

describe("unsaved contacts", () => {
  it("still follow their own name when it changes", () => {
    recordMessage(incoming("1", "Alex"));
    recordContact({ id: ALEX, notify: "Alex B" });
    expect(chatName()).toBe("Alex B");
  });

  it("are not stuck on a number stored by the old code", () => {
    store.contacts = { [ALEX]: "15550100001" };
    recordMessage(incoming("1", "Alex"));
    expect(chatName()).toBe("Alex");
  });
});
