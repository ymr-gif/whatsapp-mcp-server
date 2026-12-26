// Shows the login QR code in the terminal and on a small local web page.

import fs from "fs";
import http from "http";
import QRCode from "qrcode";
import { QR_PATH } from "./paths.js";

const PORT = 8787;
export const QR_URL = `http://localhost:${PORT}`;

let serverStarted = false;

export function startQrServer(): void {
  if (serverStarted) return;
  serverStarted = true;

  const html = `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="10">
<title>WhatsApp QR</title><style>body{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;background:#111;color:#fff;font-family:sans-serif;}img{width:300px;height:300px;background:#fff;padding:8px;border-radius:8px;}</style></head>
<body><h2>Scan with WhatsApp → Linked Devices</h2><img src="/qr.png?t=${Date.now()}" /><p>Auto-refreshes every 10s</p></body></html>`;

  const server = http.createServer((req, res) => {
    if (req.url?.startsWith("/qr.png")) {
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
  server.on("error", (e) => {
    process.stderr.write(`QR server error (port ${PORT} may be in use): ${e.message}\n`);
  });
  server.unref();
  server.listen(PORT, () => {
    process.stderr.write(`QR server: ${QR_URL}\n`);
  });
}

export async function publishQr(qr: string): Promise<void> {
  try {
    const art = await QRCode.toString(qr, { type: "terminal", small: true });
    process.stderr.write(`\nScan with WhatsApp > Linked Devices\n${art}\n`);
  } catch {
    process.stderr.write("Could not render QR. Raw value: " + qr + "\n");
  }
  try {
    await QRCode.toFile(QR_PATH, qr, { width: 400 });
    process.stderr.write(`QR updated: ${QR_URL}\n`);
  } catch (e) {
    process.stderr.write("Could not save QR image: " + String(e) + "\n");
  }
}
