# whatsapp-mcp-server

An MCP server that lets Claude list your WhatsApp chats, read messages and send text messages.

I wanted to ask Claude about my chats without letting it send anything on its own.

![The three tools run on made-up chats, with the confirmation prompt before sending](docs/demo.svg)

## Safety choices

- **It asks before every send.** You see the name, the number or id, and the full text. Hidden
  characters are shown as codes. No yes, no send.
- **It only sends to chats it already knows.** A made-up number is refused.
- **Your saved contact names win** over the names senders choose for themselves.
- **The QR login page opens on this computer only.** It closes after linking and the image is
  deleted.
- **Login and chat files are readable by your account only** (Unix file modes).
- **Cut results say so.** When `limit` leaves out matching messages, the result has
  `truncated: true`.
- **Library logs stay off stdout,** and their details are dropped, so session keys are not printed.

## Tools

| Tool                    | Input                                                    | Result                                       |
| ----------------------- | -------------------------------------------------------- | -------------------------------------------- |
| `whatsapp_list_chats`   | `limit` (1-100, default 30)                              | Chats, newest first: id, name, group, unread |
| `whatsapp_get_messages` | `chat_id`, `limit` (default 50), `since_date` (optional) | Saved messages: sender, text, time, media    |
| `whatsapp_send_message` | `chat_id`, `message` (up to 4096 characters)             | Asks you, then sends and returns the id      |

## How it works

The server connects to WhatsApp on the first tool call and saves incoming chats and messages to a
local file. The read tools answer from that file. A lock keeps two processes from using one login.
One call, start to finish: [docs/how-it-works.md](docs/how-it-works.md).

## Setup

You need Node 20.19 or newer and a WhatsApp account on your phone.

```sh
git clone https://github.com/ymr-gif/whatsapp-mcp-server.git
cd whatsapp-mcp-server
npm install
npm run link
claude mcp add whatsapp -- node "$PWD/dist/index.js"
```

`npm run link` shows a QR code. Scan it with WhatsApp > Linked Devices. It waits for your history,
then prints your chat names and ids.

Sending needs an MCP client that can show confirmation prompts. Without one, sending is refused.

To try it with no account:

```sh
npm run demo
```

## Tests

`npm run check` runs formatting, lint, types, tests and the build. The tests use a fake client and
a fake socket, so they need no WhatsApp account.

## Limits

- **Unofficial library.** It uses [Baileys](https://github.com/WhiskeySockets/Baileys), which
  WhatsApp does not support. WhatsApp could restrict or ban an account that uses it.
- **Stored unencrypted.** Chats are in `.baileys-store.json` and the login in `.baileys-auth/`.
  Treat them like passwords.
- **Your model sees what the tools return.**
- **The prompt is only as safe as your client.** One set to answer by itself removes it.
- **History is partial.** You get what WhatsApp sent at link time and what arrived while connected,
  up to 1000 messages per chat. `link` stops after 30 quiet seconds, or 10 minutes.
- **Text only.** Media is not downloaded. Captions are read.
- **Open item:** `npm audit` flags `zod` 3. See the
  [security checkup](docs/security-checkup.md).

## Authorship

Built with Claude Code. I set the direction, made the design and safety decisions, and tested it
on my own account.

## License

[MIT](LICENSE)
