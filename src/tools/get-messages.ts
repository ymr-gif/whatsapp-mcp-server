import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { WhatsAppClient } from "../whatsapp/types.js";

export function registerGetMessages(server: McpServer, whatsapp: WhatsAppClient): void {
  server.registerTool(
    "whatsapp_get_messages",
    {
      title: "Get WhatsApp Messages",
      description: `Returns saved messages from one WhatsApp chat, oldest first.

Args:
  chat_id (string): Chat ID from whatsapp_list_chats
  limit (number): Newest messages to return (default: 50)
  since_date (string): Optional ISO date. Only messages on or after it are returned.

Returns: messages, each { id, from, fromJid, body, timestamp, fromMe, hasMedia }, with
total_fetched, total_returned and truncated (true when limit left out older matches).

Reads the local store. WhatsApp fills it at link time and while the server is connected,
up to 1000 messages per chat. Non-text content shows as "[media/sticker/no-text]".`,
      inputSchema: {
        chat_id: z.string().min(1).describe("Chat ID from whatsapp_list_chats"),
        limit: z.number().int().min(1).max(99999).default(50).describe("Newest messages to return"),
        since_date: z
          .string()
          .optional()
          .describe("Only messages on or after this ISO date, e.g. '2025-01-01'"),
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

      // Filter before cutting, to know whether matches were left out.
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
