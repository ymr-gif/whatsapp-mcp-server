# whatsapp-mcp-server

[![CI](https://github.com/ymr-gif/whatsapp-mcp-server/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ymr-gif/whatsapp-mcp-server/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Claude can read your WhatsApp chats, and sends a message only after you say yes.**

![The three tools run on made-up chats, with the confirmation prompt before sending](docs/demo.svg)

This is an MCP server that lets Claude list your WhatsApp chats, read messages and send text
messages.

| Area         | Built with                                                           |
| ------------ | -------------------------------------------------------------------- |
| **Language** | TypeScript, Node 20.19 or newer                                      |
| **Protocol** | Model Context Protocol over stdio, with the official TypeScript SDK  |
| **WhatsApp** | Baileys, an unofficial library, as a linked device                   |
| **Tests**    | Vitest, with a fake client and a fake socket                         |
| **Delivery** | Built from source; GitHub Actions checks every push and pull request |

**Jump to:** [My role](#my-role) ·
[Sending a message](#sending-a-message) · [Architecture](#architecture) · [Tools](#tools) ·
[Safety choices](#safety-choices) · [Limits](#limits) · [Run it](#run-it)

## My role

I set the direction, made the design and safety decisions, and tested it on my own account. It was
built with Claude Code.

## Sending a message

| What happens                                           | Are you asked? | Is it sent? |
| ------------------------------------------------------ | -------------- | ----------- |
| A chat the server knows, and you say yes               | Yes            | Yes         |
| You say no, close the prompt or leave the box unticked | Yes            | No          |
| No answer for five minutes                             | Yes            | No          |
| Claude names a chat the server does not know           | No             | No          |
| Your MCP client cannot show prompts                    | No             | No          |

A sent message cannot be undone.

## Architecture

![Architecture: Claude calls the server, which keeps chats and login in local files and sends to WhatsApp only after your yes](docs/architecture.svg)

The server connects to WhatsApp on the first tool call and saves incoming chats and messages to a
local file. The read tools answer from that file. A lock keeps two processes from using one login.
One call, start to finish: [docs/how-it-works.md](docs/how-it-works.md).

`npm run check` runs formatting, lint, types, tests and the build. The [tests](test) use a fake
client and a fake socket, so they need no WhatsApp account.

## Tools

| Tool                    | Input                                                    | Result                                       |
| ----------------------- | -------------------------------------------------------- | -------------------------------------------- |
| `whatsapp_list_chats`   | `limit` (1-100, default 30)                              | Chats, newest first: id, name, group, unread |
| `whatsapp_get_messages` | `chat_id`, `limit` (default 50), `since_date` (optional) | Saved messages: sender, text, time, media    |
| `whatsapp_send_message` | `chat_id`, `message` (up to 4096 characters)             | Asks you, then sends and returns the id      |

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

## Run it

<details>
<summary><b>Install and link your account</b></summary>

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

</details>

<details>
<summary><b>Try it with no account</b></summary>

It uses made-up chats. Run `npm install` first.

```sh
npm run demo
```

</details>

## License

[MIT](LICENSE)
