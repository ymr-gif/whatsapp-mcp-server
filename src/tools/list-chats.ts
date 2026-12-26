import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { WhatsAppClient } from "../whatsapp/types.js";

export function registerListChats(server: McpServer, whatsapp: WhatsAppClient): void {
  server.registerTool(
    "whatsapp_list_chats",
    {
      title: "List WhatsApp Chats",
      description: `Lists your WhatsApp chats with their IDs and names.

Always call this first to get a chat_id before fetching messages or sending.

Args:
  limit (number): Max chats to return (default: 30, max: 100)

Returns: Array of { id, name, isGroup, unreadCount }

Examples:
  - "What chats do I have?" → call this
  - "Find my boss's chat" → call this, then filter by name`,
      inputSchema: {
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(30)
          .describe("Max number of chats to return"),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ limit }) => {
      await whatsapp.ensureReady();
      const result = whatsapp.listChats(limit).map((c) => ({
        id: c.id,
        name: c.name,
        isGroup: c.isGroup,
        unreadCount: c.unreadCount,
      }));

      // An empty list before the first history sync means "not synced yet", which
      // is very different from "you have no chats" — say so rather than imply it.
      const note =
        result.length === 0 && !whatsapp.isHistorySynced()
          ? "No chats yet — WhatsApp has not finished pushing history. Retry shortly."
          : undefined;

      return {
        content: [
          {
            type: "text" as const,
            text: (note ? note + "\n\n" : "") + JSON.stringify(result, null, 2),
          },
        ],
        structuredContent: { chats: result, historySynced: whatsapp.isHistorySynced() },
      };
    },
  );
}
