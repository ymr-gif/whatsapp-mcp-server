import path from "path";
import { fileURLToPath } from "url";

// Two levels up from dist/whatsapp/ is the project root.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const AUTH_DIR = path.join(root, ".baileys-auth");
export const STORE_PATH = path.join(root, ".baileys-store.json");
export const QR_PATH = path.join(root, "qr.png");
export const OWNER_LOCK_PATH = path.join(AUTH_DIR, ".wa-mcp-owner");
