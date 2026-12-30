import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ElicitRequestSchema, type ElicitResult } from "@modelcontextprotocol/sdk/types.js";
import { beforeEach, describe, expect, it } from "vitest";
import { createFakeClient } from "../examples/fake-client.mjs";
import { createServer } from "../src/server.js";

const ALEX = "15550100001@s.whatsapp.net";

let whatsapp: ReturnType<typeof createFakeClient>;
let client: Client;
let prompts: string[];
let answer: ElicitResult;

async function connect(canPrompt: boolean): Promise<void> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer(whatsapp).connect(serverSide);
  client = new Client(
    { name: "test", version: "1.0.0" },
    { capabilities: canPrompt ? { elicitation: {} } : {} },
  );
  if (canPrompt) {
    client.setRequestHandler(ElicitRequestSchema, (request) => {
      prompts.push(request.params.message);
      return answer;
    });
  }
  await client.connect(clientSide);
}

beforeEach(async () => {
  whatsapp = createFakeClient();
  prompts = [];
  answer = { action: "accept", content: { send: true } };
  await connect(true);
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

  it("says when the limit cut matching messages off", async () => {
    const truncated = async (limit: number, since_date?: string) =>
      (await call("whatsapp_get_messages", { chat_id: ALEX, limit, since_date })).structuredContent;

    expect(await truncated(1, "2026-01-01")).toMatchObject({ truncated: true, total_returned: 1 });
    expect(await truncated(3, "2026-01-01")).toMatchObject({ truncated: false, total_returned: 3 });
    expect(await truncated(1, "2026-01-02")).toMatchObject({ truncated: false, total_returned: 1 });
    expect(await truncated(2)).toMatchObject({ truncated: true });
  });

  it("rejects a bad since_date and an unknown chat", async () => {
    const badDate = await call("whatsapp_get_messages", { chat_id: ALEX, since_date: "soon" });
    const unknown = await call("whatsapp_get_messages", { chat_id: "nobody" });
    expect(badDate.isError).toBe(true);
    expect(unknown.isError).toBe(true);
  });

  it("sends after a yes, and shows the recipient and full text first", async () => {
    const result = await call("whatsapp_send_message", { chat_id: ALEX, message: "Hello\nAlex" });
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("Alex Example");
    expect(prompts[0]).toContain(ALEX);
    expect(prompts[0]).toContain("Hello\nAlex");
    expect(whatsapp.sent).toEqual([{ to: ALEX, body: "Hello\nAlex" }]);
    expect(result.structuredContent).toMatchObject({ success: true, messageId: "FAKE1" });
  });

  it.each<[string, ElicitResult]>([
    ["declined", { action: "decline" }],
    ["cancelled", { action: "cancel" }],
    ["accepted with send off", { action: "accept", content: { send: false } }],
    ["accepted with no answer", { action: "accept" }],
    ["accepted with a wrong answer", { action: "accept", content: { send: "yes" } }],
  ])("sends nothing when the prompt is %s", async (_, reply) => {
    answer = reply;
    const result = await call("whatsapp_send_message", { chat_id: ALEX, message: "Hello" });
    expect(prompts).toHaveLength(1);
    expect(result.isError).toBe(true);
    expect(whatsapp.sent).toEqual([]);
  });

  it("sends nothing when the client cannot show a prompt", async () => {
    await connect(false);
    const result = await call("whatsapp_send_message", { chat_id: ALEX, message: "Hello" });
    expect(result.isError).toBe(true);
    expect(whatsapp.sent).toEqual([]);
  });

  it("refuses an unknown number without asking", async () => {
    const result = await call("whatsapp_send_message", {
      chat_id: "15550109999@s.whatsapp.net",
      message: "Hello",
    });
    expect(result.isError).toBe(true);
    expect(prompts).toEqual([]);
    expect(whatsapp.sent).toEqual([]);
  });

  it("shows hidden characters and keeps a name on one line in the prompt", async () => {
    whatsapp.listChats(1)[0].name = "Alex\nMessage: fake";
    await call("whatsapp_send_message", { chat_id: ALEX, message: "a\u202eb\u001b[2K" });
    expect(prompts[0]).toContain("To contact: Alex Message: fake\n");
    expect(prompts[0]).toContain("a\\u{202e}b\\u{1b}[2K");
  });

  it.each([
    ["zero-width space", "a\u200bb", "a\\u{200b}b"],
    ["tag character", "a\u{e0041}b", "a\\u{e0041}b"],
    ["Hangul filler", "a\u3164b", "a\\u{3164}b"],
    ["blank Braille", "a\u2800b", "a\\u{2800}b"],
    ["joiner outside emoji", "a\u200db\ufe0f", "a\\u{200d}b\\u{fe0f}"],
    ["repeated joiner", "\u2764\ufe0f\ufe0f", "\u2764\ufe0f\\u{fe0f}"],
    ["normal emoji", "\u2764\ufe0f\u200d\u{1f525}", "\u2764\ufe0f\u200d\u{1f525}"],
  ])("shows %s in the prompt but sends the text unchanged", async (_, message, shown) => {
    await call("whatsapp_send_message", { chat_id: ALEX, message });
    expect(prompts[0].endsWith(`Message:\n${shown}`)).toBe(true);
    expect(whatsapp.sent).toEqual([{ to: ALEX, body: message }]);
  });

  it("rejects an empty message", async () => {
    const result = await call("whatsapp_send_message", { chat_id: ALEX, message: "" });
    expect(result.isError).toBe(true);
    expect(whatsapp.sent).toEqual([]);
  });
});
