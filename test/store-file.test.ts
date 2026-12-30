// A store file that cannot be read must be kept, not overwritten.

import fs from "fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const dir = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("fs");
  const { tmpdir } = await import("os");
  return mkdtempSync(`${tmpdir()}/wa-store-`);
});
vi.mock("../src/whatsapp/paths.js", () => ({ STORE_PATH: `${dir}/store.json` }));
const file = `${dir}/store.json`;

const copies = () => fs.readdirSync(dir).filter((name) => name.startsWith("store.json.damaged-"));

/** Loads the store in a fresh module, then saves it. */
async function loadThenSave(): Promise<void> {
  vi.resetModules();
  const { loadStore, saveStoreSoon } = await import("../src/whatsapp/store.js");
  loadStore();
  saveStoreSoon();
  vi.runAllTimers();
}

beforeEach(() => {
  for (const name of fs.readdirSync(dir)) fs.rmSync(`${dir}/${name}`);
  vi.restoreAllMocks();
  vi.useFakeTimers();
  vi.spyOn(process.stderr, "write").mockReturnValue(true);
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("damaged store", () => {
  it.each(['{"chats": {"cut off', "null", "[]"])("keeps a copy of %s", async (content) => {
    fs.writeFileSync(file, content);
    await loadThenSave();
    expect(copies()).toHaveLength(1);
    expect(fs.readFileSync(`${dir}/${copies()[0]}`, "utf8")).toBe(content);
  });

  it("is left in place if it cannot be moved", async () => {
    fs.writeFileSync(file, "broken");
    const rename = fs.renameSync;
    vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (from === file) throw new Error("no permission");
      rename(from, to);
    });
    await loadThenSave();
    expect(fs.readFileSync(file, "utf8")).toBe("broken");
  });

  it("is not reported on a first run", async () => {
    await loadThenSave();
    expect(copies()).toEqual([]);
  });
});
