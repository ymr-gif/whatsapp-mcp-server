import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";
import { whatsappClient } from "./whatsapp/client.js";
import { restrictPermissions } from "./whatsapp/permissions.js";

async function main(): Promise<void> {
  restrictPermissions();
  await createServer(whatsappClient).connect(new StdioServerTransport());
  // stdout carries the MCP protocol, so all logging goes to stderr.
  process.stderr.write("WhatsApp MCP server running (stdio)\n");
}

main().catch((e) => {
  process.stderr.write("Fatal: " + String(e) + "\n");
  process.exit(1);
});
