import { json, adminClient, requireCron } from "../_shared/auth.ts";

Deno.serve(async (req) => {
  const denied = requireCron(req);
  if (denied) return denied;
  const supabase = await adminClient();
  const { data, error } = await supabase.rpc("expire_reservations");
  if (error) return json({ error: "Reservations could not be released" }, 500);
  return json({ released: data });
});
