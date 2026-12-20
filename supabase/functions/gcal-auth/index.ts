// gcal-auth: keeps each staff member's Google Calendar connection on the server, so they connect once.
// The app never sees the long-lived key (refresh token). It only gets a one-hour access token, for the signed-in user only.
// Needs the secret GOOGLE_CLIENT_SECRET (and part35_google_tokens.sql). Until it is set, the app keeps the old way of connecting.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "https://moishifederbnia-cell.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const CLIENT_ID = "1063410484052-87j7o27ouilgpomismvuvq3l8ov0o9g2.apps.googleusercontent.com";
const CLIENT_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET") || "";
const SCOPE = "https://www.googleapis.com/auth/calendar.events";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function google(params: Record<string, string>) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, ...params }),
  });
  return { ok: r.ok, d: await r.json().catch(() => ({})) };
}
async function revoke(token: string) {
  try {
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
    });
  } catch (_e) { /* best effort */ }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(tok);
    if (!u?.user) return json({ error: "auth" }, 401);
    const uid = u.user.id;
    const { data: prof } = await db.from("profiles").select("role").eq("id", uid).maybeSingle();
    if (!prof || !["admin", "team", "ceo"].includes(prof.role)) return json({ error: "role" }, 403);
    if (!CLIENT_SECRET) return json({ configured: false });

    const b = await req.json().catch(() => ({}));
    const saved = await db.from("google_tokens").select("refresh_token").eq("user_id", uid).maybeSingle();
    if (saved.error) { console.error("gcal-auth read", saved.error.message); return json({ configured: false }); }
    const row = saved.data;

    if (b.action === "connect") {
      const code = String(b.code || "");
      if (!code) return json({ error: "code" }, 400);
      const { ok, d } = await google({ grant_type: "authorization_code", code, redirect_uri: "postmessage" });
      if (!ok || !d.access_token) { console.error("gcal-auth exchange", d.error); return json({ configured: true, error: "google" }, 502); }
      if (!String(d.scope || "").split(" ").includes(SCOPE)) return json({ configured: true, error: "scope" }, 400);
      if (d.refresh_token) {
        const w = await db.from("google_tokens").upsert({ user_id: uid, refresh_token: d.refresh_token, updated_at: new Date().toISOString() });
        if (w.error) { console.error("gcal-auth save", w.error.message); return json({ configured: true, error: "save" }, 500); }
      } else {
        // Google gives the long-lived key only on a fresh approval: clear the old approval so the next try is fresh
        await revoke(d.access_token);
        if (row) await db.from("google_tokens").delete().eq("user_id", uid);
        return json({ configured: true, error: "again" }, 409);
      }
      return json({ configured: true, connected: true, access_token: d.access_token, expires_in: d.expires_in });
    }

    if (b.action === "disconnect") {
      if (row) {
        const x = await db.from("google_tokens").delete().eq("user_id", uid);
        if (x.error) return json({ configured: true, error: "save" }, 500);
        await revoke(row.refresh_token);
      }
      return json({ configured: true, connected: false });
    }

    if (b.action === "token") {
      if (!row) return json({ configured: true, connected: false });
      const { ok, d } = await google({ grant_type: "refresh_token", refresh_token: row.refresh_token });
      if (ok && d.access_token) return json({ configured: true, connected: true, access_token: d.access_token, expires_in: d.expires_in });
      if (d.error === "invalid_grant") { // cancelled at Google, or expired: connect again
        await db.from("google_tokens").delete().eq("user_id", uid).eq("refresh_token", row.refresh_token);
        return json({ configured: true, connected: false });
      }
      console.error("gcal-auth refresh", d.error);
      return json({ configured: true, connected: true, error: "google" }, 502);
    }
    return json({ error: "action" }, 400);
  } catch (e) {
    console.error("gcal-auth", (e as Error)?.message);
    return json({ error: "server" }, 500);
  }
});
