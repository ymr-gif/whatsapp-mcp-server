// Connects on first use, so an idle server never touches the credentials.

import makeWASocket, {
  DisconnectReason,
  fetchLatestWaWebVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
  type Chat,
  type Contact,
  type WASocket,
} from "@whiskeysockets/baileys";
import type { Boom } from "@hapi/boom";
import {
  backfillSenderNames,
  recordChat,
  recordContact,
  recordLidMappings,
  recordMessage,
} from "./ingest.js";
import { normalizeJid } from "./jid.js";
import { libraryLogger, quietConsole } from "./library-logs.js";
import { LockHeldError, releaseOwnerLock, waitForOwnerLock } from "./owner-lock.js";
import { AUTH_DIR } from "./paths.js";
import { closeQr, publishQr, QR_URL, removeOwnQrImage } from "./qr.js";
import { loadStore, saveStoreSoon } from "./store.js";

let socket: WASocket | null = null;
let ready = false;
let loggedOut = false;
let historySynced = false;
let lastHistoryAt = 0;
let initPromise: Promise<void> | null = null;
let shutdownHooked = false;
let storeLoaded = false;

/** True once the first history batch has arrived. */
export const isHistorySynced = (): boolean => historySynced;

/** No batch is reliably marked last, so wait until they stop arriving. */
export async function waitForHistory(quietMs = 30_000, maxMs = 10 * 60_000): Promise<void> {
  const deadline = Date.now() + maxMs;
  const quiet = () => lastHistoryAt > 0 && Date.now() - lastHistoryAt >= quietMs;
  while (!quiet() && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1000));
  }
}

function waitUntilReady(timeoutMs: number): Promise<void> {
  if (ready) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const interval = setInterval(() => {
      if (ready) {
        clearInterval(interval);
        resolve();
      } else if (Date.now() - start >= timeoutMs) {
        clearInterval(interval);
        reject(
          new Error(
            `WhatsApp did not connect within ${Math.round(timeoutMs / 1000)}s. ` +
              `If this is a new session, scan the QR at ${QR_URL}`,
          ),
        );
      }
    }, 250);
  });
}

function hookShutdown(): void {
  if (shutdownHooked) return;
  shutdownHooked = true;

  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    process.stderr.write(`\nReceived ${signal}, closing WhatsApp connection...\n`);
    try {
      socket?.end(undefined);
    } catch {
      // Already down.
    }
    releaseOwnerLock();
    process.exit(0);
  };

  for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) {
    process.on(signal, () => shutdown(signal));
  }
  process.on("exit", () => {
    // Must stay synchronous.
    releaseOwnerLock();
    removeOwnQrImage();
  });
}

async function connect(): Promise<void> {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  // The version bundled with Baileys goes stale, and WhatsApp rejects it with 405.
  const { version } = await fetchLatestWaWebVersion();
  process.stderr.write(`Using WhatsApp Web version ${version.join(".")}\n`);

  quietConsole();
  socket = makeWASocket({
    version,
    logger: libraryLogger,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys),
    },
    printQRInTerminal: false, // deprecated upstream; qr.ts renders it
    syncFullHistory: true,
    markOnlineOnConnect: false, // keep notifications on the phone
    browser: ["Claude Code", "Chrome", "1.0.0"],
  });

  socket.ev.on("creds.update", saveCreds);

  socket.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) void publishQr(qr);

    if (connection === "open") {
      ready = true;
      loggedOut = false;
      closeQr();
      process.stderr.write("WhatsApp ready.\n");
    }

    if (connection === "close") {
      ready = false;
      const code = (lastDisconnect?.error as Boom)?.output?.statusCode;
      process.stderr.write(`Connection closed (code ${code ?? "?"}).\n`);

      initPromise = null;
      if (code === DisconnectReason.loggedOut) {
        loggedOut = true;
        process.stderr.write("Logged out. Delete .baileys-auth and re-link via QR.\n");
        return;
      }
      // Any other drop is temporary: reconnect.
      void ensureReady().catch((e) => {
        process.stderr.write("Reconnect failed: " + String(e) + "\n");
      });
    }
  });

  socket.ev.on(
    "messaging-history.set",
    ({ chats, contacts, messages, isLatest, progress, lidPnMappings }) => {
      // Mappings first: chats and messages resolve @lid aliases through them.
      if (lidPnMappings?.length) recordLidMappings(lidPnMappings);
      contacts.forEach(recordContact);
      chats.forEach(recordChat);
      messages.forEach(recordMessage);
      backfillSenderNames();
      saveStoreSoon();
      process.stderr.write(
        `History sync${progress != null ? ` ${progress}%` : ""}: ` +
          `+${chats.length} chats, +${messages.length} messages` +
          `${isLatest ? " (latest)" : ""}\n`,
      );
      if (isLatest) historySynced = true;
      lastHistoryAt = Date.now();
    },
  );

  socket.ev.on("chats.upsert", (chats) => {
    chats.forEach(recordChat);
    saveStoreSoon();
  });
  socket.ev.on("chats.update", (chats) => {
    chats.forEach((c) => recordChat(c as Partial<Chat>));
    saveStoreSoon();
  });
  socket.ev.on("contacts.upsert", (contacts) => {
    contacts.forEach(recordContact);
    backfillSenderNames();
    saveStoreSoon();
  });
  socket.ev.on("contacts.update", (contacts) => {
    contacts.forEach((c) => recordContact(c as Contact));
    backfillSenderNames();
    saveStoreSoon();
  });
  socket.ev.on("lid-mapping.update", (mapping) => {
    recordLidMappings([mapping]);
    backfillSenderNames();
    saveStoreSoon();
  });
  socket.ev.on("messages.upsert", ({ messages }) => {
    messages.forEach(recordMessage);
    saveStoreSoon();
  });
}

async function bootstrap(deadline: number): Promise<void> {
  hookShutdown();
  await waitForOwnerLock(deadline);
  // Once only: after a reconnect, memory is newer than the file.
  if (!storeLoaded) {
    loadStore(); // after the lock: the previous owner may have saved while we waited
    storeLoaded = true;
  }
  await connect();
}

/** Connects if needed and resolves once WhatsApp is ready. */
export async function ensureReady(timeoutMs = 60000): Promise<void> {
  if (ready) return;
  const deadline = Date.now() + timeoutMs;

  if (!initPromise) {
    initPromise = bootstrap(deadline).catch((e) => {
      initPromise = null; // let a later call retry
      throw e;
    });
  }

  try {
    await initPromise;
  } catch (e) {
    if (e instanceof LockHeldError) {
      throw new Error(
        `WhatsApp is in use by another Claude Code window (pid ${e.pid}) and did not ` +
          `release within ${Math.round(timeoutMs / 1000)}s. Close that window, or retry once it is idle.`,
      );
    }
    throw e;
  }

  if (loggedOut) {
    throw new Error(`WhatsApp is logged out. Delete .baileys-auth and re-link via ${QR_URL}`);
  }

  await waitUntilReady(Math.max(1000, deadline - Date.now()));
}

export async function sendText(chatId: string, message: string): Promise<string> {
  if (!socket) throw new Error("WhatsApp socket is not connected.");
  const sent = await socket.sendMessage(normalizeJid(chatId), { text: message });
  if (sent) recordMessage(sent);
  saveStoreSoon();
  return sent?.key?.id ?? "";
}
