import { rest, supabase } from "./supabase.js?v=secure2";

const leave = (page) => {
  location.replace(page);
};

const { data } = await supabase.auth.getUser();
if (!data.user) {
  leave("login.html");
} else {
  try {
    const rows = await rest(`profiles?id=eq.${data.user.id}&select=role,intent`);
    const profile = Array.isArray(rows) ? rows[0] : null;
    const role = profile?.role || "";
    const intent = profile?.intent || "";
    if (role === "admin" || role === "super_admin") {
      document.documentElement.setAttribute("data-office-ready", "1");
    } else if (role === "marketplace" || intent === "marketplace") {
      leave("marketplace.html");
    } else if (role === "pending" || role === "rejected") {
      leave(role === "rejected" ? "pending.html?blocked=1" : "pending.html");
    } else {
      leave("login.html");
    }
  } catch {
    leave("login.html");
  }
}
