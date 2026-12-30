// connection.ts, driven with a fake Baileys socket. No WhatsApp.

import fs from "fs";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Logger = {
  child: (fields: object) => Logger;
  info: (data: object, message: string) => void;
  warn: (data: object, message: string) => void;
};

const fake = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("fs");
  const { tmpdir } = await import("os");
  return {
    dir: mkdtempSync(`${tmpdir()}/wa-conn-`),
    sockets: [] as Record<string, (update: object) => void>[],
    configs: [] as { logger?: Logger }[],
  };
});
const storeFile = `${fake.dir}/store.json`;
const lockFile = `${fake.dir}/auth/owner`;

vi.mock("../src/whatsapp/paths.js", () => ({
  AUTH_DIR: `${fake.dir}/auth`,
  STORE_PATH: `${fake.dir}/store.json`,
  QR_PATH: `${fake.dir}/qr.png`,
  OWNER_LOCK_PATH: `${fake.dir}/auth/owner`,
}));

vi.mock("@whiskeysockets/baileys", () => ({
  default: (config: { logger?: Logger }) => {
    fake.configs.push(config);
    const handlers: (typeof fake.sockets)[number] = {};
    fake.sockets.push(handlers);
    return {
      ev: { on: (name: string, handler: (update: object) => void) => (handlers[name] = handler) },
      end: () => {},
    };
  },
  DisconnectReason: { loggedOut: 401 },
  fetchLatestWaWebVersion: async () => ({ version: [0, 0, 0] }),
  makeCacheableSignalKeyStore: () => ({}),
  useMultiFileAuthState: async () => ({ state: { creds: {}, keys: {} }, saveCreds: () => {} }),
}));

const ALEX = "15550100001@s.whatsapp.net";
const EVENTS = ["exit", "SIGTERM", "SIGINT", "SIGHUP"];
const emitter: NodeJS.EventEmitter = process;
let before: Record<string, unknown[]>;
const { info, warn } = console;

const stored = (...ids: string[]) =>
  JSON.stringify({ messages: { [ALEX]: ids.map((id) => ({ id })) } });

/** Fresh copies of the modules, as in a newly started server. */
async function startServer() {
  const { ensureReady } = await import("../src/whatsapp/connection.js");
  const { getMessages } = await import("../src/whatsapp/store.js");
  return { ensureReady, ids: () => getMessages(ALEX, 10).map((m) => m.id) };
}

async function socket(number: number) {
  await vi.waitFor(() => expect(fake.sockets[number]?.["messages.upsert"]).toBeDefined(), 5000);
  return fake.sockets[number];
}

beforeEach(() => {
  before = Object.fromEntries(EVENTS.map((e) => [e, emitter.listeners(e)]));
  vi.spyOn(process.stderr, "write").mockReturnValue(true);
  vi.resetModules();
  fake.sockets.length = 0;
  fake.configs.length = 0;
  fs.mkdirSync(`${fake.dir}/auth`, { recursive: true });
  fs.rmSync(lockFile, { force: true });
  fs.writeFileSync(storeFile, stored("first"));
});
afterEach(() => {
  for (const event of EVENTS) {
    for (const listener of emitter.listeners(event)) {
      if (!before[event].includes(listener)) {
        emitter.removeListener(event, listener as () => void);
      }
    }
  }
  vi.restoreAllMocks();
  vi.useRealTimers();
  Object.assign(console, { info, warn });
});
afterAll(() => fs.rmSync(fake.dir, { recursive: true, force: true }));

describe("store loading", () => {
  it("keeps what the previous server saved while this one waited", async () => {
    fs.writeFileSync(lockFile, String(process.ppid)); // another live process
    const server = await startServer();
    const ready = server.ensureReady(10000);
    await new Promise((r) => setTimeout(r, 200));

    fs.writeFileSync(storeFile, stored("first", "second")); // its last save
    fs.rmSync(lockFile); // then it exits

    (await socket(0))["connection.update"]({ connection: "open" });
    await ready;
    expect(server.ids()).toEqual(["first", "second"]);
  });

  it("keeps an unsaved message when the connection drops and comes back", async () => {
    const server = await startServer();
    const ready = server.ensureReady(10000);
    const dropped = await socket(0);
    dropped["connection.update"]({ connection: "open" });
    await ready;

    const live = { key: { remoteJid: ALEX, id: "live" }, message: { conversation: "hi" } };
    dropped["messages.upsert"]({ messages: [live] });
    dropped["connection.update"]({ connection: "close" }); // before the delayed save

    (await socket(1))["connection.update"]({ connection: "open" });
    expect(server.ids()).toContain("live");
  });
});

const LID = "9990001@lid";

const message = (id: string, remoteJid: string, messageTimestamp: number) => ({
  key: { remoteJid, id },
  messageTimestamp,
  message: { conversation: id },
});

async function connected() {
  fs.writeFileSync(storeFile, "{}");
  const server = await startServer();
  const ready = server.ensureReady(10000);
  const events = await socket(0);
  events["connection.update"]({ connection: "open" });
  await ready;
  return { events, ...(await import("../src/whatsapp/store.js")) };
}

type Events = (typeof fake.sockets)[number];

function syncUnderLid(events: Events) {
  events["messaging-history.set"]({
    chats: [{ id: LID, conversationTimestamp: 20 }],
    contacts: [],
    messages: [message("a", LID, 10), message("b", LID, 20)],
  });
}

const saved = { id: ALEX, name: "WA TEST" };

describe("@lid chats", () => {
  it.each([
    [
      "a contact that carries both ids",
      (events: Events) =>
        events["contacts.upsert"]([{ ...saved, lid: LID, phoneNumber: ALEX }] as object),
    ],
    [
      "a contact listed under the @lid id",
      (events: Events) =>
        events["contacts.upsert"]([{ ...saved, id: LID, phoneNumber: ALEX }] as object),
    ],
    [
      "a lid-mapping update",
      (events: Events) => {
        events["contacts.upsert"]([saved] as object);
        events["lid-mapping.update"]({ lid: LID, pn: ALEX });
      },
    ],
  ])("joins the two chats under the saved name after %s", async (_how, link) => {
    const { events, listChats, getMessages, store } = await connected();
    syncUnderLid(events);
    events["messages.upsert"]({ messages: [message("b", ALEX, 20), message("c", ALEX, 30)] });

    link(events);

    expect(listChats(10)).toMatchObject([{ id: ALEX, name: "WA TEST", lastTs: 30 }]);
    expect(getMessages(ALEX, 10).map((m) => [m.id, m.from, m.fromJid])).toEqual(
      ["a", "b", "c"].map((id) => [id, "WA TEST", ALEX]),
    );
    expect(store.messages[LID]).toBeUndefined();
  });

  it("names an unlinked @lid chat once its link arrives", async () => {
    const { events, listChats } = await connected();
    events["contacts.upsert"]([saved] as object);
    syncUnderLid(events);
    expect(listChats(10)).toMatchObject([{ id: LID, name: "9990001" }]);

    events["lid-mapping.update"]({ lid: LID, pn: ALEX });
    expect(listChats(10)).toMatchObject([{ id: ALEX, name: "WA TEST" }]);
  });

  it("uses the saved name for a chat that arrives after the contact", async () => {
    const { events, listChats } = await connected();
    events["contacts.upsert"]([{ ...saved, lid: LID, phoneNumber: ALEX }] as object);
    syncUnderLid(events);
    expect(listChats(10)).toMatchObject([{ id: ALEX, name: "WA TEST" }]);
  });
});

describe("history sync", () => {
  it("is waited for until batches stop, up to a limit", async () => {
    const { events } = await connected();
    const { waitForHistory } = await import("../src/whatsapp/connection.js");
    const batch = () => events["messaging-history.set"]({ chats: [], contacts: [], messages: [] });
    vi.useFakeTimers();

    const done = vi.fn();
    batch();
    void waitForHistory(30_000, 600_000).then(done);
    await vi.advanceTimersByTimeAsync(20_000);
    batch(); // a late one restarts the quiet spell
    await vi.advanceTimersByTimeAsync(29_000);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(done).toHaveBeenCalled();

    const capped = vi.fn();
    batch();
    void waitForHistory(30_000, 10_000).then(capped);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(capped).toHaveBeenCalled();
  });
});

describe("library logs", () => {
  it("stay off stdout and leave out details", async () => {
    const stdout = vi.spyOn(process.stdout, "write");
    const consoleInfo = vi.spyOn(console, "info").mockImplementation(() => {});
    const stderr = vi.spyOn(process.stderr, "write");
    await connected();

    const logger = fake.configs[0].logger!;
    logger.info({ histNotification: { mediaKey: "SECRET" } }, "got history notification");
    logger.child({}).warn({ directPath: "SECRET" }, "download failed");
    console.info("Closing session:", { privKey: "SECRET" });
    console.warn("Session already closed", { privKey: "SECRET" });

    const printed = stderr.mock.calls.flat().join("");
    expect(printed).toContain("download failed");
    expect(printed).toContain("Session already closed");
    expect(printed).not.toContain("SECRET");
    expect(consoleInfo).not.toHaveBeenCalled();
    expect(stdout).not.toHaveBeenCalled();
  });
});
