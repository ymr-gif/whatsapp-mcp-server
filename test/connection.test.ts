// When connection.ts reads the store file, driven with a fake Baileys socket. No WhatsApp.

import fs from "fs";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("fs");
  const { tmpdir } = await import("os");
  return {
    dir: mkdtempSync(`${tmpdir()}/wa-conn-`),
    sockets: [] as Record<string, (update: object) => void>[],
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
  default: () => {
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
