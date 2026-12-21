import { json, adminClient, requireCron, requireOffice } from "../_shared/auth.ts";

Deno.serve(async (req) => {
  const cron = requireCron(req);
  if (cron) {
    const office = await requireOffice(req);
    if ("error" in office && office.error) return office.error;
    if (office.role !== "super_admin") return json({ error: "Forbidden" }, 403);
  }
  const supabase = await adminClient();
  const { data, error } = await supabase.rpc("analytics_prune");
  if (error) return json({ error: "Analytics could not be pruned" }, 500);
  return json({ removed: data });
});
