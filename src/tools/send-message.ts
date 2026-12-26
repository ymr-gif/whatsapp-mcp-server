import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { StoredChat, WhatsAppClient } from "../whatsapp/types.js";

const CONFIRM_TIMEOUT_MS = 5 * 60 * 1000;

// Characters that can hide or reorder what the prompt shows, or look blank (U+2800).
// The first group matches the joiners inside normal emoji, which stay as they are.
const HIDDEN_CHARS =
  /((?<=\p{Extended_Pictographic})\ufe0f|(?<=\p{Extended_Pictographic}|\p{Emoji_Modifier}|\ufe0f)\u200d(?=\p{Extended_Pictographic}))|[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/gu;

const visible = (text: string): string =>
  text.replace(HIDDEN_CHARS, (c, emojiJoiner?: string) =>
    emojiJoiner || c === "\n" ? c : `\\u{${c.codePointAt(0)!.toString(16)}}`,
  );

/** The recipient comes first, so a long message cannot push it out of view. */
function confirmationText(chat: StoredChat, message: string): string {
  // The other person may have chosen this name, so keep it on one line and show the id too.
  const name = visible(chat.name.replace(/\s+/g, " "));
  return [
    "Send this WhatsApp message?",
    `To ${chat.isGroup ? "group" : "contact"}: ${name}`,
    `Number or id: ${visible(chat.id)}`,
    "Message:",
    visible(message),
  ].join("\n");
}

export function registerSendMessage(server: McpServer, whatsapp: WhatsAppClient): void {
  server.registerTool(
    "whatsapp_send_message",
    {
      title: "Send WhatsApp Message",
      description: `Sends a WhatsApp message to a contact.

The server shows the user the recipient and the full text, and sends only if they say yes.
A sent message cannot be undone. Only chats from whatsapp_list_chats are accepted.
If the user declines, nothing is sent. Do not call again unless they ask.

Args:
  chat_id (string): Chat ID from whatsapp_list_chats
  message (string): Text to send (max 4096 chars)

Returns: { success, messageId, to, body, sentAt }

Examples:
  - User: "Send this to my boss" → call with boss's chat_id and the exact text
  - User: "Tell [person] I'll be late" → draft the message, then call`,
      inputSchema: {
        chat_id: z.string().min(1).describe("Chat ID from whatsapp_list_chats"),
        message: z.string().min(1).max(4096).describe("Message text to send"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ chat_id, message }, { signal }) => {
      if (!server.server.getClientCapabilities()?.elicitation?.form) {
        throw new Error(
          "Nothing was sent. This MCP client cannot show a confirmation prompt, " +
            "and the server does not send without one.",
        );
      }

      await whatsapp.ensureReady();
      const chat = whatsapp.getChat(chat_id);
      if (!chat) {
        throw new Error(
          `Nothing was sent. Unknown chat_id "${chat_id}". Call whatsapp_list_chats first.`,
        );
      }

      const answer = await server.server.elicitInput(
        {
          message: confirmationText(chat, message),
          requestedSchema: {
            type: "object",
            properties: {
              send: { type: "boolean", title: "Send this message", default: false },
            },
            required: ["send"],
          },
        },
        { timeout: CONFIRM_TIMEOUT_MS, signal },
      );
      if (answer.action !== "accept" || answer.content?.send !== true) {
        throw new Error("Nothing was sent. The user did not confirm.");
      }

      // The connection may have dropped while the prompt was open.
      await whatsapp.ensureReady();
      signal.throwIfAborted();
      const messageId = await whatsapp.sendText(chat.id, message);
      const result = {
        success: true,
        messageId,
        to: chat.id,
        body: message,
        sentAt: new Date().toISOString(),
      };
      return {
        content: [
          {
            type: "text" as const,
            text: "Message sent.\n" + JSON.stringify(result, null, 2),
          },
        ],
        structuredContent: result,
      };
    },
  );
}
