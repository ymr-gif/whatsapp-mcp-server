# One call, start to finish

You ask Claude: "What did Alex Example say since January 2?" Claude already has the chat id from
an earlier `whatsapp_list_chats` call.

## Before the question: how messages got there

1. `src/whatsapp/connection.ts` holds the socket to WhatsApp.
2. WhatsApp pushes events: history at first link, then new messages.
3. `src/whatsapp/ingest.ts` turns each event into a small record: sender, text, time.
4. `src/whatsapp/store.ts` keeps the records in memory and saves them to a file one second later.

## The call

1. Claude Code started `dist/index.js` (from `src/index.ts`) and talks to it over stdin and stdout.
2. At start, `src/server.ts` registered three tools. Claude saw their names, descriptions and inputs.
3. Claude sends: run `whatsapp_get_messages` with `chat_id` and `since_date: "2026-01-02"`.
4. The MCP SDK checks the inputs against the schema. Bad input stops here. `limit` defaults to 50.
5. `src/tools/get-messages.ts` calls `ensureReady()`. On the first call this opens the socket:
   - claim the lock so no other process uses the login (`owner-lock.ts`)
   - load the saved file, once per process (`store.ts`)
   - connect (`connection.ts`); if not linked yet, show the QR page until it is (`qr.ts`)
6. The tool checks that `since_date` is a real date and that the chat exists.
7. It takes all saved messages of that chat (`getMessages` in `store.ts`) and drops the ones
   older than `since_date`.
8. It keeps the newest 50 of what is left.
9. It returns the list, with counts, and `truncated: true` if older matches did not fit.
10. Claude reads the result and answers you in words.

Reading does not ask WhatsApp for anything new. It reads what was already saved.

## Sending is different

1. `src/tools/send-message.ts` stops if your MCP client cannot show a confirmation prompt.
2. It refuses any chat that is not in the saved list.
3. It asks you through the client (MCP elicitation), showing the name, the number or id, and the
   full text.
4. Only a yes continues. A no, a closed prompt or five minutes of silence sends nothing.
5. `sendText` in `connection.ts` sends through the socket and records the sent message.

The server trusts the answer the client returns. A client set to answer prompts by itself removes
this protection.
