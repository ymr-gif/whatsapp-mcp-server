// Runs both entry points in a throwaway copy of the project with fake login and chat
// files. The WhatsApp connection is replaced by a stub, so nothing connects.

import { execFileSync } from "child_process";
import fs from "fs";
import { createRequire } from "module";
import os from "os";
import path from "path";
import ts from "typescript";
import { fileURLToPath } from "url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const typescriptPath = createRequire(import.meta.url).resolve("typescript");
const packages = `${path.sep}node_modules${path.sep}`;
const modules = typescriptPath.slice(0, typescriptPath.lastIndexOf(packages) + packages.length - 1);

const STUB = `
import fs from "fs";
import { saveStoreSoon } from "./store.js";
process.on("exit", () => fs.writeFileSync(new URL("../../new-file", import.meta.url), "x"));
export const isHistorySynced = () => true;
export const sendText = async () => "";
export async function ensureReady() {
  saveStoreSoon();
  await new Promise((r) => setTimeout(r, 1500));
  throw new Error("stub: tests never connect");
}
`;

let dir: string;
let oldUmask: number;
const file = (name: string) => path.join(dir, name);
const mode = (name: string) => (fs.statSync(file(name)).mode & 0o777).toString(8);

function write(name: string, content: string): void {
  fs.mkdirSync(path.dirname(file(name)), { recursive: true });
  fs.writeFileSync(file(name), content);
}

function compile(from: string): void {
  for (const entry of fs.readdirSync(path.join(root, from), { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    if (entry.isDirectory()) compile(source);
    else {
      const { outputText } = ts.transpileModule(fs.readFileSync(path.join(root, source), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      });
      write(source.replace(/^src/, "dist").replace(/\.ts$/, ".js"), outputText);
    }
  }
}

const run = (script: string) =>
  execFileSync(process.execPath, [file(script)], {
    stdio: ["ignore", "ignore", "pipe"],
    timeout: 20000,
  });

beforeEach(() => {
  oldUmask = process.umask(0o022); // the usual default, which lets others read
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-perm-"));
  compile("src");
  write("dist/whatsapp/connection.js", STUB);
  write("package.json", '{ "type": "module" }');
  write("scripts/link.mjs", fs.readFileSync(path.join(root, "scripts/link.mjs"), "utf8"));
  fs.symlinkSync(modules, file("node_modules"));
  write(".baileys-auth/creds.json", "{}");
  write(".baileys-store.json", "{}");
});
afterEach(() => {
  process.umask(oldUmask);
  fs.rmSync(dir, { recursive: true, force: true });
});

function expectPrivate(): void {
  expect(mode(".baileys-auth")).toBe("700");
  expect(mode(".baileys-auth/creds.json")).toBe("600");
  expect(mode(".baileys-store.json")).toBe("600");
  expect(mode("new-file")).toBe("600");
}

describe("file permissions", () => {
  it("are tightened when the server starts", () => {
    run("dist/index.js");
    expectPrivate();
  });

  it("are tightened by the link script, and stay tight when the store is saved", () => {
    write(".baileys-store.json.tmp", "left over from a crash");
    run("scripts/link.mjs");
    expectPrivate();
    expect(fs.readFileSync(file(".baileys-store.json"), "utf8")).toContain('"chats"');
  });
});
