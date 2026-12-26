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
   - start the QR page (`qr.ts`)
   - load the saved file (`store.ts`)
   - claim the lock so no other process uses the login (`owner-lock.ts`)
   - connect (`connection.ts`)
6. The tool checks that `since_date` is a real date and that the chat exists.
7. It takes the newest 50 saved messages of that chat (`getMessages` in `store.ts`).
8. It drops the ones older than `since_date`.
9. It returns the list, with how many it fetched and how many it kept.
10. Claude reads the result and answers you in words.

Reading does not ask WhatsApp for anything new. It reads what was already saved.

## Sending is different

`src/tools/send-message.ts` calls `sendText` in `connection.ts`, which sends through the socket at
once and records the sent message. No step in the server asks you to approve it.
