// One-time device link and first history sync. Run after `npm run build`.
// Prints your chat names and ids to this terminal.
import { ensureReady, isHistorySynced } from "../dist/whatsapp/connection.js";
import { restrictPermissions } from "../dist/whatsapp/permissions.js";
import { listChats } from "../dist/whatsapp/store.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

restrictPermissions();

try {
  await ensureReady(30 * 60 * 1000); // time to scan the QR
  console.log("=== CONNECTED ===");

  for (let i = 0; i < 120; i++) {
    await sleep(5000);
    const chats = listChats(200);
    console.log(`[sync] chats=${chats.length} historySynced=${isHistorySynced()}`);
    if (isHistorySynced() && chats.length) break;
  }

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
