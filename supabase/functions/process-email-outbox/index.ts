import { json, adminClient, requireCron } from "../_shared/auth.ts";

Deno.serve(async (req) => {
  const denied = requireCron(req);
  if (denied) return denied;
  const key = Deno.env.get("RESEND_API_KEY") || "";
  const from = Deno.env.get("RESEND_FROM") || "imMBA <imMBA@mail.fju.edu.tw>";
  const supabase = await adminClient();
  const { data: rows, error } = await supabase.rpc("claim_email_outbox", { p_limit: 20 });
  if (error) return json({ error: "Outbox could not be read" }, 500);
  let sent = 0;
  for (const row of rows || []) {
    if (!key) {
      await supabase.from("email_outbox").update({ status: "pending", attempts: row.attempts + 1, last_error: "Mail is not configured" }).eq("id", row.id);
      continue;
    }
    const subjects: Record<string, string> = {
      order_placed: "imMBA order confirmation",
      payment_received: "imMBA payment received",
      ready_for_handoff: "imMBA ready for hand-off",
      shipping_notice: "imMBA hand-off update",
      order_completed: "imMBA order complete",
      order_updated: "imMBA order update",
    };
    const note = String(row.payload?.note || "").trim();
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: row.to_email,
        subject: subjects[row.template] || `imMBA ${String(row.template || "update").replaceAll("_", " ")}`,
        text: note || `Status update for ${row.template}. Open the imMBA site for details. No documents are attached.`,
      }),
    });
    if (response.ok) {
      sent += 1;
      await supabase.from("email_outbox").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", row.id);
    } else {
      await supabase.from("email_outbox").update({ status: "failed", attempts: row.attempts + 1, last_error: "Mail provider refused the message" }).eq("id", row.id);
    }
  }
  return json({ sent, pending: (rows || []).length });
});
