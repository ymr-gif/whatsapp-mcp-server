// The QR page, driven through connection.ts with a fake Baileys socket. No WhatsApp.

import fs from "fs";
import http from "http";
import net from "net";
import QRCode from "qrcode";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("fs");
  const { tmpdir } = await import("os");
  return {
    dir: mkdtempSync(`${tmpdir()}/wa-qr-`),
    handlers: {} as Record<string, (update: object) => void>,
  };
});
const qrImage = `${fake.dir}/qr.png`;

vi.mock("../src/whatsapp/paths.js", () => ({
  AUTH_DIR: `${fake.dir}/auth`,
  STORE_PATH: `${fake.dir}/store.json`,
  QR_PATH: `${fake.dir}/qr.png`,
  OWNER_LOCK_PATH: `${fake.dir}/auth/owner`,
}));

vi.mock("@whiskeysockets/baileys", () => ({
  default: () => ({
    ev: {
      on: (name: string, handler: (update: object) => void) => (fake.handlers[name] = handler),
    },
    end: () => {},
  }),
  DisconnectReason: { loggedOut: 401 },
  fetchLatestWaWebVersion: async () => ({ version: [0, 0, 0] }),
  makeCacheableSignalKeyStore: () => ({}),
  useMultiFileAuthState: async () => ({ state: { creds: {}, keys: {} }, saveCreds: () => {} }),
}));

const EVENTS = ["exit", "SIGTERM", "SIGINT", "SIGHUP"];
const emitter: NodeJS.EventEmitter = process;
let before: Record<string, unknown[]>;
let pages: net.Server[];
let ready: Promise<void>;

const update = (change: object) => fake.handlers["connection.update"](change);
const added = (event: string) => emitter.listeners(event).filter((l) => !before[event].includes(l));

const statusFor = (host: string) =>
  new Promise<number | undefined>((resolve, reject) => {
    const { port } = pages[0].address() as net.AddressInfo;
    http
      .get({ host: "127.0.0.1", port, path: "/qr.png", headers: { host } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      })
      .on("error", reject);
  });

beforeEach(async () => {
  pages = [];
  before = Object.fromEntries(EVENTS.map((e) => [e, emitter.listeners(e)]));
  vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const listen = net.Server.prototype.listen as (...args: unknown[]) => net.Server;
  vi.spyOn(net.Server.prototype, "listen").mockImplementation(function (
    this: net.Server,
    ...args: unknown[]
  ) {
    pages.push(this);
    return listen.apply(this, [0, ...args.slice(1)]); // never touch the real port
  });

  vi.resetModules();
  fake.handlers = {};
  const { ensureReady } = await import("../src/whatsapp/connection.js");
  ready = ensureReady(5000);
  await vi.waitFor(() => expect(fake.handlers["connection.update"]).toBeDefined());
});

afterEach(async () => {
  update({ connection: "open" });
  await ready;
  for (const page of pages) page.close();
  for (const event of EVENTS) {
    for (const listener of added(event)) emitter.removeListener(event, listener as () => void);
  }
  fs.rmSync(qrImage, { force: true });
  vi.restoreAllMocks();
});
afterAll(() => fs.rmSync(fake.dir, { recursive: true, force: true }));

async function showQr(): Promise<void> {
  update({ qr: "fake-qr" });
  await vi.waitFor(() => {
    expect(fs.existsSync(qrImage)).toBe(true);
    expect(pages[0]?.listening).toBe(true);
  });
}

describe("QR page", () => {
  it("listens on this computer only", async () => {
    await showQr();
    expect((pages[0].address() as net.AddressInfo).address).toBe("127.0.0.1");
  });

  it("refuses other Host names", async () => {
    await showQr();
    expect(await statusFor("127.0.0.1:8787")).toBe(200);
    expect(await statusFor("localhost:8787")).toBe(200);
    expect(await statusFor("192.168.1.20:8787")).toBe(403);
    expect(await statusFor("evil.example:8787")).toBe(403);
  });

  it("closes and deletes qr.png once linked", async () => {
    await showQr();
    update({ connection: "open" });
    expect(pages[0].listening).toBe(false);
    expect(fs.existsSync(qrImage)).toBe(false);
  });

  it("leaves nothing behind if linking finishes while the image is being written", async () => {
    update({ qr: "fake-qr" });
    update({ connection: "open" });
    await new Promise((r) => setTimeout(r, 300));
    expect(pages.filter((p) => p.listening)).toEqual([]);
    expect(fs.existsSync(qrImage)).toBe(false);
  });

  it("deletes qr.png if the process exits while the image is being written", async () => {
    vi.spyOn(QRCode, "toFile").mockImplementation(((file: string) => {
      fs.writeFileSync(file, "half");
      return new Promise(() => {}); // never finishes
    }) as typeof QRCode.toFile);
    await showQr();
    for (const listener of added("exit")) (listener as () => void)();
    expect(fs.existsSync(qrImage)).toBe(false);
  });

  it("deletes qr.png if the process exits before linking", async () => {
    await showQr();
    for (const listener of added("exit")) (listener as () => void)();
    expect(fs.existsSync(qrImage)).toBe(false);
  });
});
