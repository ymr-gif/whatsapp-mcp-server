// Only one process may use the credentials: two sockets on one login corrupt the
// Signal session keys and get the account logged out. The lock file is created
// atomically, so two servers can't both pass the check.

import fs from "fs";
import path from "path";
import { AUTH_DIR, OWNER_LOCK_PATH } from "./paths.js";

export class LockHeldError extends Error {
  constructor(readonly pid: number) {
    super(`Another WhatsApp instance (pid ${pid}) owns the credentials at ${AUTH_DIR}.`);
    this.name = "LockHeldError";
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM"; // exists, owned by another user
  }
}

/** Returns null if this process now holds the lock, else the holder's pid. */
export function tryClaimOwnerLock(lockPath = OWNER_LOCK_PATH): number | null {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.mkdirSync(path.dirname(lockPath), { recursive: true });
      const fd = fs.openSync(lockPath, "wx");
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      return null;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;

      let owner: number | null = null;
      try {
        owner = Number(fs.readFileSync(lockPath, "utf8").trim()) || null;
      } catch {
        owner = null;
      }
      if (owner === process.pid) return null;
      if (owner !== null && isAlive(owner)) return owner;

      try {
        fs.unlinkSync(lockPath);
      } catch {
        // Someone else removed it first.
      }
    }
  }
  return null;
}

export function releaseOwnerLock(lockPath = OWNER_LOCK_PATH): void {
  try {
    const owner = Number(fs.readFileSync(lockPath, "utf8").trim());
    if (owner === process.pid) fs.unlinkSync(lockPath);
  } catch {
    // Not ours, or already gone.
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitForOwnerLock(deadline: number): Promise<void> {
  let announced = false;
  for (;;) {
    const owner = tryClaimOwnerLock();
    if (owner === null) return;

    if (Date.now() >= deadline) throw new LockHeldError(owner);
    if (!announced) {
      process.stderr.write(`${new LockHeldError(owner).message} Waiting for it to exit.\n`);
      announced = true;
    }
    await sleep(1000);
  }
}
