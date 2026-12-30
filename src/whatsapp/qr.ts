// Shows the login QR code in the terminal and on a web page only this computer can open.

import fs from "fs";
import http from "http";
import QRCode from "qrcode";
import { QR_PATH } from "./paths.js";

const PORT = 8787;
export const QR_URL = `http://127.0.0.1:${PORT}`;
// Refusing other Host names stops a web site from reaching the page through DNS tricks.
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);

let server: http.Server | null = null;
let wroteImage = false;
let timesClosed = 0;

function startQrServer(): void {
  if (server) return;

  const html = `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="10">
<title>WhatsApp QR</title><style>body{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;background:#111;color:#fff;font-family:sans-serif;}img{width:300px;height:300px;background:#fff;padding:8px;border-radius:8px;}</style></head>
<body><h2>Scan with WhatsApp → Linked Devices</h2><img src="/qr.png?t=${Date.now()}" /><p>Auto-refreshes every 10s</p></body></html>`;

  const page = http.createServer((req, res) => {
    if (!ALLOWED_HOSTS.has(req.headers.host ?? "")) {
      res.writeHead(403);
      res.end("Forbidden");
    } else if (req.url?.startsWith("/qr.png")) {
      try {
        const data = fs.readFileSync(QR_PATH);
        res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end("QR not yet generated");
      }
    } else {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(html);
    }
  });
  page.on("error", (e) => {
    process.stderr.write(`QR server error (port ${PORT} may be in use): ${e.message}\n`);
  });
  page.unref();
  page.listen(PORT, "127.0.0.1", () => {
    // Closed before it finished opening.
    if (server !== page) page.close();
    else process.stderr.write(`QR server: ${QR_URL}\n`);
  });
  server = page;
}

function removeImage(): void {
  try {
    fs.rmSync(QR_PATH, { force: true });
  } catch (e) {
    process.stderr.write("Could not delete QR image: " + String(e) + "\n");
  }
}

export async function publishQr(qr: string): Promise<void> {
  const closedBefore = timesClosed;
  startQrServer();
  try {
    const art = await QRCode.toString(qr, { type: "terminal", small: true });
    process.stderr.write(`\nScan with WhatsApp > Linked Devices\n${art}\n`);
  } catch {
    process.stderr.write("Could not render QR. Raw value: " + qr + "\n");
  }
  try {
    wroteImage = true; // set first: the file exists before the write finishes
    await QRCode.toFile(QR_PATH, qr, { width: 400 });
  } catch (e) {
    process.stderr.write("Could not save QR image: " + String(e) + "\n");
  }
  // Linking finished while the image was being written.
  if (timesClosed !== closedBefore) removeImage();
}

/** Linking is done: close the page and delete the image. */
export function closeQr(): void {
  timesClosed++;
  server?.close();
  server?.closeAllConnections();
  server = null;
  removeImage();
}

/** For the exit handler. Leaves alone an image that another process is using to link. */
export function removeOwnQrImage(): void {
  if (wroteImage) removeImage();
}
