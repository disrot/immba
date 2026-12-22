import { json, adminClient, requireCron, requireOffice } from "../_shared/auth.ts";

Deno.serve(async (req) => {
  const cron = requireCron(req);
  if (cron) {
    const office = await requireOffice(req);
    if ("error" in office && office.error) return office.error;
    if (office.role !== "super_admin") return json({ error: "Forbidden" }, 403);
  }
  const url = new URL(req.url);
  const execute = url.searchParams.get("execute") === "1";
  const supabase = await adminClient();
  const { data, error } = await supabase.rpc("storage_cleanup_candidates");
  if (error) return json({ error: "Cleanup list could not be read" }, 500);
  if (!execute) return json(data);
  const removed: string[] = [];
  for (const item of data.items || []) {
    if (item.referenced) continue;
    const { error: removeError } = await supabase.storage.from(item.bucket).remove([item.path]);
    if (!removeError) removed.push(item.path);
  }
  return json({ ...data, dry_run: false, removed });
});
