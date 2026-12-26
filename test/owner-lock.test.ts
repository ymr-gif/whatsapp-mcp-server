import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { releaseOwnerLock, tryClaimOwnerLock } from "../src/whatsapp/owner-lock.js";

let dir: string;
let lock: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-lock-"));
  lock = path.join(dir, "owner");
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("owner lock", () => {
  it("is claimed once and released by its owner", () => {
    expect(tryClaimOwnerLock(lock)).toBeNull();
    expect(fs.readFileSync(lock, "utf8")).toBe(String(process.pid));
    releaseOwnerLock(lock);
    expect(fs.existsSync(lock)).toBe(false);
  });

  it("respects a live owner", () => {
    fs.writeFileSync(lock, String(process.ppid));
    expect(tryClaimOwnerLock(lock)).toBe(process.ppid);
  });

  it("takes over from a dead owner", () => {
    fs.writeFileSync(lock, "999999999");
    expect(tryClaimOwnerLock(lock)).toBeNull();
  });
});
