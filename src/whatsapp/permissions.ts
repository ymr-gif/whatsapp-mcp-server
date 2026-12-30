// Keeps the login and chat files readable by this account only.

import fs from "fs";
import path from "path";
import { AUTH_DIR, STORE_PATH } from "./paths.js";

function restrict(target: string, mode: number): void {
  try {
    fs.chmodSync(target, mode);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return; // not created yet
    process.stderr.write(`Could not restrict ${target}: ${String(e)}\n`);
  }
}

/** Call first in every entry point. */
export function restrictPermissions(): void {
  process.umask(0o077); // new files get 600, new folders 700

  // The umask does nothing for files that already exist.
  restrict(STORE_PATH, 0o600);
  restrict(AUTH_DIR, 0o700);
  if (!fs.existsSync(AUTH_DIR)) return;
  for (const file of fs.readdirSync(AUTH_DIR)) restrict(path.join(AUTH_DIR, file), 0o600);
}
