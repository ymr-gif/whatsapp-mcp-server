import type makeWASocket from "@whiskeysockets/baileys";

type Logger = NonNullable<Parameters<typeof makeWASocket>[0]["logger"]>;

function report(data: unknown, message?: string): void {
  const text = typeof data === "string" ? data : message;
  if (text) process.stderr.write(`Baileys: ${text}\n`);
}

export const libraryLogger: Logger = {
  level: "warn",
  child: () => libraryLogger,
  trace: () => {},
  debug: () => {},
  info: () => {},
  warn: report,
  error: report,
};

export function quietConsole(): void {
  console.info = () => {};
  console.warn = (first: unknown) => void process.stderr.write(`${String(first)}\n`);
}
