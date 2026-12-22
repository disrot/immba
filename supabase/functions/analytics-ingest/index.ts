import { cors, json, adminClient } from "../_shared/auth.ts";

const hits = new Map<string, { count: number; reset: number }>();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  const now = Date.now();
  const slot = hits.get(ip);
  if (!slot || slot.reset < now) hits.set(ip, { count: 1, reset: now + 60_000 });
  else if (slot.count >= 30) return json({ error: "Too many events" }, 429);
  else slot.count += 1;
  const body = await req.json().catch(() => ({}));
  const events = Array.isArray(body.events) ? body.events.slice(0, 20) : [];
  const supabase = await adminClient();
  const { data, error } = await supabase.rpc("analytics_ingest", { p_events: events });
  if (error) return json({ error: "Events were not accepted" }, 400);
  return json({ accepted: data });
});
