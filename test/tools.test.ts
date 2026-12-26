import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeEach, describe, expect, it } from "vitest";
import { createFakeClient } from "../examples/fake-client.mjs";
import { createServer } from "../src/server.js";

const ALEX = "15550100001@s.whatsapp.net";

let whatsapp: ReturnType<typeof createFakeClient>;
let client: Client;

beforeEach(async () => {
  whatsapp = createFakeClient();
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer(whatsapp).connect(serverSide);
  client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientSide);
});

const call = (name: string, args: Record<string, unknown>) =>
  client.callTool({ name, arguments: args });

describe("MCP tools", () => {
  it("offers exactly three tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      "whatsapp_list_chats",
      "whatsapp_get_messages",
      "whatsapp_send_message",
    ]);
  });

  it("lists chats without internal fields", async () => {
    const result = await call("whatsapp_list_chats", { limit: 1 });
    expect(result.structuredContent).toEqual({
      chats: [{ id: ALEX, name: "Alex Example", isGroup: false, unreadCount: 1 }],
      historySynced: true,
    });
  });

  it("filters messages by since_date", async () => {
    const result = await call("whatsapp_get_messages", { chat_id: ALEX, since_date: "2026-01-02" });
    expect(result.structuredContent).toMatchObject({ total_fetched: 3, total_returned: 1 });
  });

  it("applies the limit before since_date", async () => {
    const result = await call("whatsapp_get_messages", {
      chat_id: ALEX,
      limit: 2,
      since_date: "2026-01-01",
    });
    expect(result.structuredContent).toMatchObject({
      total_fetched: 2,
      total_returned: 2,
      messages: [{ id: "A2" }, { id: "A3" }],
    });
  });

  it("rejects a bad since_date and an unknown chat", async () => {
    const badDate = await call("whatsapp_get_messages", { chat_id: ALEX, since_date: "soon" });
    const unknown = await call("whatsapp_get_messages", { chat_id: "nobody" });
    expect(badDate.isError).toBe(true);
    expect(unknown.isError).toBe(true);
  });

  it("sends at once, with no confirmation step", async () => {
    const result = await call("whatsapp_send_message", { chat_id: ALEX, message: "Hello" });
    expect(whatsapp.sent).toEqual([{ to: ALEX, body: "Hello" }]);
    expect(result.structuredContent).toMatchObject({ success: true, messageId: "FAKE1" });
  });

  it("rejects an empty message", async () => {
    const result = await call("whatsapp_send_message", { chat_id: ALEX, message: "" });
    expect(result.isError).toBe(true);
    expect(whatsapp.sent).toEqual([]);
  });
});
