// parse-delivery: reads a supplier quote / order / delivery note (PDF or photo already uploaded to the
// "photos" bucket) and returns the lines that should arrive, grouped by room.
// Staff only. Uses the same ANTHROPIC_API_KEY secret as the bot. Deployed with "Verify JWT" off; the code checks the user.
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding/base64";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const AI_KEY = Deno.env.get("ANTHROPIC_API_KEY") || "";
const MODELS = [Deno.env.get("AI_MODEL_DOC") || "claude-sonnet-5-5", Deno.env.get("AI_MODEL") || "claude-haiku-5-5"].filter((m, i, a) => a.indexOf(m) === i);
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const SYSTEM = `You read a supplier document for a construction / renovation company in Israel (price quote, order, or delivery note, usually in Hebrew).
Return every product line that should be delivered, grouped by room.
Rules:
- room: a clean Hebrew room name. Merge variants of the same room ("סלון נסתרת", "סלון שולחן נ", "סלון נ עמוד" all go to "סלון"; "ח.אורחים", "ח אורחים נסת", "רחצה אורחים" go to "חדר אורחים"; "ח הורים", "נישה ר.הורים", "רחצה הורים" go to "חדר הורים"; "מטבח מגנטי", "מתחת אי" go to "מטבח"). Lines without a room go to "כללי".
- note: the original location text from the document when it adds detail beyond the room (e.g. "סלון נסתרת"), else empty.
- item: the product description, short and clear, keep model numbers, wattage, color temperature and sizes.
- qty: quantity with unit as written ("4 יח'", "3 מטר"). 
- line: the line number in the document if there is one, else a running number.
- Skip prices, totals, VAT, delivery fees, payment terms, headers and signatures.
- supplier: supplier name if shown. ref: quote / order / delivery note number if shown.
Keep rooms in the order they first appear. Do not invent lines.`;

const TOOL = {
  name: "lines", description: "Lines to receive, by room",
  input_schema: {
    type: "object",
    properties: {
      supplier: { type: "string" }, ref: { type: "string" },
      rooms: { type: "array", items: { type: "object", properties: {
        name: { type: "string" },
        items: { type: "array", items: { type: "object", properties: {
          line: { type: "integer" }, item: { type: "string" }, qty: { type: "string" }, note: { type: "string" } },
          required: ["item"] } } },
        required: ["name", "items"] } },
    },
    required: ["rooms"],
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const raw = await req.text();
    const b = JSON.parse(raw || "{}");
    // view-only link for people without the app: everything comes from the order's share token, nothing else
    if (b.share) {
      const t = String(b.share);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) return json({ ok: false }, 404);
      const { data: o } = await db.from("orders").select("id,item,ref,status,project_id,supplier_id").eq("share_token", t).maybeSingle();
      if (!o) return json({ ok: false }, 404);
      const [{ data: p }, { data: s }, { data: L }] = await Promise.all([
        db.from("projects").select("name").eq("id", o.project_id).maybeSingle(),
        o.supplier_id ? db.from("suppliers").select("name").eq("id", o.supplier_id).maybeSingle() : Promise.resolve({ data: null }),
        db.from("order_lines").select("id,room,item,qty,room_note,status,note,photos,sort,line_no").eq("order_id", o.id).order("sort"),
      ]);
      const paths = (L || []).flatMap((l: any) => (Array.isArray(l.photos) ? l.photos : [])).filter((x: any) => typeof x === "string").slice(0, 300);
      const urls: Record<string, string> = {};
      if (paths.length) {
        const { data: su } = await db.storage.from("photos").createSignedUrls(paths, 3600);
        (su || []).forEach((x: any) => { if (x.signedUrl && x.path) urls[x.path] = x.signedUrl; });
      }
      return json({ ok: true, item: o.item, ref: o.ref || "", project: p?.name || "", supplier: (s as any)?.name || "",
        lines: (L || []).map((l: any) => ({ room: l.room, item: l.item, qty: l.qty || "", note: l.room_note || "", status: l.status || "", remark: l.note || "",
          photos: (Array.isArray(l.photos) ? l.photos : []).map((x: string) => urls[x]).filter(Boolean) })) });
    }
    const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(tok);
    if (!u?.user) return json({ ok: false, error: "auth" }, 401);
    const { data: prof } = await db.from("profiles").select("role").eq("id", u.user.id).maybeSingle();
    if (!prof || !["admin", "team", "ceo"].includes(prof.role)) return json({ ok: false, error: "role" }, 403);
    if (!AI_KEY) return json({ ok: false, error: "no_ai" });

    const path = String(b.path || "");
    if (!/^[\w-]+\/[\w.-]+$/.test(path)) return json({ ok: false, error: "path" }, 400);
    const { data: file, error } = await db.storage.from("photos").download(path);
    if (error || !file) return json({ ok: false, error: "download" });
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length > 25 * 1024 * 1024) return json({ ok: false, error: "too_big" });
    const isPdf = /\.pdf$/i.test(path) || (bytes[0] === 0x25 && bytes[1] === 0x50);
    const media = isPdf ? "application/pdf" : (/\.png$/i.test(path) ? "image/png" : "image/jpeg");
    const block = isPdf
      ? { type: "document", source: { type: "base64", media_type: media, data: encodeBase64(bytes) } }
      : { type: "image", source: { type: "base64", media_type: media, data: encodeBase64(bytes) } };

    let out: any = null, lastErr = "";
    for (const model of MODELS) {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": AI_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model, max_tokens: 8000, system: SYSTEM,
          tools: [TOOL], tool_choice: { type: "tool", name: "lines" },
          messages: [{ role: "user", content: [block, { type: "text", text: "Extract the lines to receive, by room." }] }],
        }),
      });
      if (res.ok) { out = await res.json(); break; }
      lastErr = "ai_" + res.status + ":" + model + ":" + (await res.text()).slice(0, 200);
      console.log("parse-delivery", lastErr);
    }
    if (!out) return json({ ok: false, error: "ai", detail: lastErr });
    const t = (out.content || []).find((c: any) => c.type === "tool_use")?.input || {};
    const rooms = (Array.isArray(t.rooms) ? t.rooms : []).map((r: any) => ({
      name: String(r.name || "כללי").trim().slice(0, 60) || "כללי",
      items: (Array.isArray(r.items) ? r.items : []).filter((x: any) => x && x.item).slice(0, 400).map((x: any, i: number) => ({
        line: Number.isFinite(+x.line) ? +x.line : i + 1,
        item: String(x.item).trim().slice(0, 300),
        qty: String(x.qty || "").trim().slice(0, 40),
        note: String(x.note || "").trim().slice(0, 80),
      })),
    })).filter((r: any) => r.items.length);
    return json({ ok: true, supplier: String(t.supplier || "").slice(0, 80), ref: String(t.ref || "").slice(0, 60), rooms });
  } catch (e) {
    return json({ ok: false, error: "fail", detail: String(e).slice(0, 200) }, 500);
  }
});
