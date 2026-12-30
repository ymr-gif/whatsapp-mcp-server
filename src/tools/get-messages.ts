import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { WhatsAppClient } from "../whatsapp/types.js";

export function registerGetMessages(server: McpServer, whatsapp: WhatsAppClient): void {
  server.registerTool(
    "whatsapp_get_messages",
    {
      title: "Get WhatsApp Messages",
      description: `Fetches messages from a WhatsApp chat — recent batch or full history.

Get chat_id from whatsapp_list_chats first.

Args:
  chat_id    (string):  Chat ID, e.g. "15550100001@c.us"
  limit      (number):  Messages to fetch (default: 50; set to 9999 for full history)
  since_date (string):  Optional ISO date string — only return messages on/after this date
                        e.g. "2024-01-01" or "2025-06-01T00:00:00"

Returns: Array of { id, from, body, timestamp, fromMe, hasMedia }
         Also returns total_fetched and total_returned counts, and truncated:
         true when older matching messages were left out because of limit.

Notes:
  - Ids look like "15550100001@s.whatsapp.net" (DM) or "...@g.us" (group).
    Legacy "@c.us" ids are accepted and converted.
  - body is "[media/sticker/no-text]" for non-text messages
  - Reads from the local store, which WhatsApp fills on link and keeps updated
    live. History older than that sync is not available, so a large limit
    returns what exists rather than reaching further back.`,
      inputSchema: {
        chat_id: z.string().min(1).describe("Chat ID from whatsapp_list_chats"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(99999)
          .default(50)
          .describe("Messages to fetch. Use 9999 for full history."),
        since_date: z
          .string()
          .optional()
          .describe(
            "Optional ISO date string to filter messages from this date onward, e.g. '2025-01-01'",
          ),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ chat_id, limit, since_date }) => {
      await whatsapp.ensureReady();

      const sinceTs = since_date ? new Date(since_date).getTime() : null;
      if (sinceTs !== null && isNaN(sinceTs)) {
        throw new Error(`Invalid since_date: "${since_date}". Use ISO format like "2025-01-01".`);
      }

      if (!whatsapp.chatExists(chat_id)) {
        throw new Error(
          `Unknown chat_id "${chat_id}". Call whatsapp_list_chats first — ids look ` +
            `like "15550100001@s.whatsapp.net" (DM) or "...@g.us" (group).`,
        );
      }

      // Filter everything stored, then cut, so we know whether matches were left out.
      const stored = whatsapp.getMessages(chat_id, Number.MAX_SAFE_INTEGER);
      const matches = sinceTs
        ? stored.filter((m) => new Date(m.timestamp).getTime() >= sinceTs)
        : stored;
      const messages = matches.slice(-limit);

      const summary = {
        total_fetched: Math.min(stored.length, limit),
        total_returned: messages.length,
        truncated: matches.length > limit,
        since_date: since_date ?? null,
        messages,
      };

      return {
        content: [{ type: "text" as const, text: JSON.stringify(summary, null, 2) }],
        structuredContent: summary,
      };
    },
  );
}
