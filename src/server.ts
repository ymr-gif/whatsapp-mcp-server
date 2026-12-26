import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerGetMessages } from "./tools/get-messages.js";
import { registerListChats } from "./tools/list-chats.js";
import { registerSendMessage } from "./tools/send-message.js";
import type { WhatsAppClient } from "./whatsapp/types.js";

export function createServer(whatsapp: WhatsAppClient): McpServer {
  const server = new McpServer({ name: "whatsapp-mcp-server", version: "1.0.0" });
  registerListChats(server, whatsapp);
  registerGetMessages(server, whatsapp);
  registerSendMessage(server, whatsapp);
  return server;
}
