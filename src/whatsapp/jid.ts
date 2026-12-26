/** WhatsApp ids vary (@c.us legacy, @s.whatsapp.net, @lid). Normalise for lookups. */
export function normalizeJid(id: string): string {
  let jid = id.trim();
  if (jid.endsWith("@c.us")) jid = jid.replace(/@c\.us$/, "@s.whatsapp.net");
  if (!jid.includes("@")) jid = `${jid.replace(/\D/g, "")}@s.whatsapp.net`;
  return jid;
}

export const isGroupJid = (jid: string): boolean => jid.endsWith("@g.us");
