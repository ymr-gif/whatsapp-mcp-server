// Calls the real MCP tools against the fake client. No account, no network.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createServer } from "../dist/server.js";
import { createFakeClient } from "./fake-client.mjs";

const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
await createServer(createFakeClient()).connect(serverSide);
const client = new Client(
  { name: "demo", version: "1.0.0" },
  { capabilities: { elicitation: {} } },
);
// A real client asks you here. The demo prints the prompt and answers yes.
client.setRequestHandler(ElicitRequestSchema, (request) => {
  console.log(`\n[confirmation prompt]\n${request.params.message}\n[demo answers: yes]\n`);
  return { action: "accept", content: { send: true } };
});
await client.connect(clientSide);

async function call(name, args) {
  console.log(`\n> ${name} ${JSON.stringify(args)}`);
  const result = await client.callTool({ name, arguments: args });
  console.log(result.content[0].text);
}

const chat_id = "15550100001@s.whatsapp.net";
await call("whatsapp_list_chats", { limit: 5 });
await call("whatsapp_get_messages", { chat_id, since_date: "2026-01-02" });
await call("whatsapp_send_message", { chat_id, message: "Yes, see you there." });
await client.close();
