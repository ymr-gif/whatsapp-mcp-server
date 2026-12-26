# whatsapp-mcp-server

An MCP server that lets Claude list your WhatsApp chats, read messages and send text messages.

![The three tools called on made-up chats](docs/demo.svg)

## What it can do

| Tool                    | Input                                                    | Result                                                  |
| ----------------------- | -------------------------------------------------------- | ------------------------------------------------------- |
| `whatsapp_list_chats`   | `limit` (1-100, default 30)                              | Chats, newest first: id, name, group flag, unread count |
| `whatsapp_get_messages` | `chat_id`, `limit` (default 50), `since_date` (optional) | Saved messages: sender, text, time, media flag          |
| `whatsapp_send_message` | `chat_id`, `message` (up to 4096 characters)             | Sends the text and returns the message id               |

## How it works

```mermaid
flowchart LR
    C[Claude] <-->|MCP over stdio| S[src/server.ts + src/tools]
    S <--> D[(local chat store<br/>.baileys-store.json)]
    S -->|send| B[Baileys socket]
    B <-->|WhatsApp Web protocol| W[WhatsApp]
    B -->|events| D
```

WhatsApp pushes chats and messages to the socket. The server saves them to a local file, and the
read tools answer from that file. The socket opens on the first tool call, and a lock file stops
two processes from using one login at once.

A full walk through one call: [docs/how-it-works.md](docs/how-it-works.md).

## Setup

Needs Node 20.19 or newer and a WhatsApp account on your phone.

```sh
npm install
npm run link    # builds, shows a QR code, waits for the first sync
```

Scan the QR with WhatsApp > Linked Devices. `link` prints your chat names and ids to the terminal.

Then add the server to Claude Code:

```sh
claude mcp add whatsapp -- node "$PWD/dist/index.js"
```

To try it with no account and made-up chats:

```sh
npm run demo
```

For development: `npm run check` (format, lint, types, tests, build). Tests use a fake client.

## Privacy and limits

- **Unofficial.** It uses [Baileys](https://github.com/WhiskeySockets/Baileys), a WhatsApp Web
  library that WhatsApp does not support. WhatsApp could restrict an account that uses it.
- **It can send messages.** See the security issues below.
- **Chat data is stored unencrypted** in `.baileys-store.json`, and the login in `.baileys-auth/`.
  Both are git-ignored. Protect them like passwords.
- Text your tools return goes to the model you are using.
- History is limited to what WhatsApp sent at link time plus what arrived while the server was
  connected, up to 1000 messages per chat.
- Media is not downloaded. Only text and captions are read; other content shows as
  `[media/sticker/no-text]`.
- `limit` is applied before `since_date`, so you get at most `limit` of the newest matches, with no
  notice that more exist.

## Known security issues

These are known and **not fixed yet**. Plan and checks: [docs/security-checkup.md](docs/security-checkup.md).

- **The QR login page is open to your network.** It listens on port 8787 on all interfaces.
  Link only on a network you trust.
- **Sending has no confirmation and accepts unknown numbers.** The tool description asks Claude
  to confirm, but no code enforces it. An incoming message could try to talk the model into
  sending. Whether you see a prompt depends on your MCP client's permission settings.
- **A sender's own name can replace your saved contact name**, so a chat may show a name the
  other person chose. Check the number before you trust the name.
- **File permissions are left at the system default.** On a shared computer, other accounts may
  be able to read the chat store and login files.

## How this was made

- The first version was written with Claude in June 2026, on `whatsapp-web.js`.
- In July 2026 it moved to Baileys.
- In December 2026 Claude reorganised the code and added the tests and docs for publishing.

## License

[MIT](LICENSE)
