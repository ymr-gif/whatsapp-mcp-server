// One-time device link and history sync. Run after `npm run build`.
import { ensureReady, waitForHistory } from "../dist/whatsapp/connection.js";
import { restrictPermissions } from "../dist/whatsapp/permissions.js";
import { listChats } from "../dist/whatsapp/store.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

restrictPermissions();

try {
  await ensureReady(30 * 60 * 1000); // time to scan the QR
  console.log("=== CONNECTED ===");

  console.log("Waiting for history to finish arriving...");
  await waitForHistory();

  console.log("=== CHATS ===");
  for (const c of listChats(200)) {
    console.log(`${c.isGroup ? "[G]" : "[D]"} ${c.name} - ${c.id}`);
  }
  console.log("=== STORE SAVED ===");
  await sleep(15000); // let the delayed save finish
} catch (e) {
  console.log("FAILED: " + e.message);
}
process.exit(0);
