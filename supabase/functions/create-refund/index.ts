import { cors, json, requireOffice } from "../_shared/auth.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const secret = Deno.env.get("STRIPE_SECRET_KEY") || "";
  if (!secret) return json({ error: "Stripe is not configured" }, 503);
  const office = await requireOffice(req);
  if ("error" in office && office.error) return office.error;
  const body = await req.json().catch(() => ({}));
  const orderId = String(body.order_id || "");
  if (!orderId) return json({ error: "Order is required" }, 400);
  const { data: order } = await office.supabase
    .from("orders")
    .select("id,status,amount_total,stripe_payment_intent")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || order.status !== "paid" || !order.stripe_payment_intent) return json({ error: "Order cannot be refunded" }, 400);
  const stripe = await fetch("https://api.stripe.com/v1/refunds", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ payment_intent: order.stripe_payment_intent, amount: String(order.amount_total) }),
  });
  const refund = await stripe.json();
  if (!stripe.ok) return json({ error: "Refund failed" }, 502);
  await office.supabase.from("orders").update({ status: "refunded", updated_at: new Date().toISOString() }).eq("id", order.id);
  return json({ id: refund.id, status: refund.status });
});
