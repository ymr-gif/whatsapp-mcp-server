import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { WhatsAppClient } from "../whatsapp/types.js";

export function registerSendMessage(server: McpServer, whatsapp: WhatsAppClient): void {
  server.registerTool(
    "whatsapp_send_message",
    {
      title: "Send WhatsApp Message",
      description: `Sends a WhatsApp message to a contact.

⚠️ IMPORTANT: This sends immediately and cannot be undone.
Always confirm the exact message and recipient with the user before calling this.

Args:
  chat_id (string): Chat ID from whatsapp_list_chats
  message (string): Text to send (max 4096 chars)

Returns: { success, messageId, to, body, sentAt }

Examples:
  - User: "Send this to my boss" → confirm content, then call with boss's chat_id
  - User: "Tell [person] I'll be late" → draft message, confirm, then send`,
      inputSchema: {
        chat_id: z.string().min(1).describe("Chat ID from whatsapp_list_chats"),
        message: z.string().min(1).max(4096).describe("Message text to send"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ chat_id, message }) => {
      await whatsapp.ensureReady();
      const messageId = await whatsapp.sendText(chat_id, message);
      const result = {
        success: true,
        messageId,
        to: chat_id,
        body: message,
        sentAt: new Date().toISOString(),
      };
      return {
        content: [
          {
            type: "text" as const,
            text: "✅ Message sent.\n" + JSON.stringify(result, null, 2),
          },
        ],
        structuredContent: result,
      };
    },
  );
}
