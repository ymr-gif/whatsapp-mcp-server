import type { WhatsAppClient } from "../src/whatsapp/types.js";

export function createFakeClient(): WhatsAppClient & { sent: { to: string; body: string }[] };
