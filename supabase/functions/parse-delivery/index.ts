// parse-delivery: reads a supplier quote / order / delivery note (PDF or photo already uploaded to the
// "photos" bucket) and returns the lines that should arrive, grouped by room.
// Staff only. Uses the same ANTHROPIC_API_KEY secret as the bot. Deployed with "Verify JWT" off; the code checks the user.
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding/base64";
import { PDFDocument } from "npm:pdf-lib@1.17.1";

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
- sku (k): the catalog / part number (מק"ט, מס' קטלוגי, קוד פריט, SKU) exactly as written, when the line has one; it is often a separate column. Do not put it inside the item text.
- qty: quantity with unit as written ("4 יח'", "3 מטר"). 
- line: the line number in the document if there is one, else a running number.
- Skip prices, totals, VAT, delivery fees, payment terms, headers and signatures.
- supplier: supplier name if shown. ref: quote / order / delivery note number if shown.
Keep rooms in the order they first appear. Do not invent lines.
How to find the room of each line (work it out yourself from the layout):
- Room per line: a column or text next to each item says the room / location (e.g. "סלון נסתרת"). Use it for that line.
- Room as a heading: a heading or a separate row names a room ("חדר הורים", "קומה א - מטבח", "סלון:"), and the items under it (often many) belong to it until the next heading. Give every one of them that room.
- Mixed: a heading sets the room, and a note next to a line can refine it (keep the refinement in n).
- If the pages you get START with items before any room heading and those items show no room of their own, they continue the room from the previous page: set g to "" (empty) for them. Do not guess "כללי" for those.
- Headings, subtotals and section titles are not product lines.
IMPORTANT: documents often have 50-300 lines over many pages. Return EVERY product line on the pages you get, one entry per line, even when lines look similar or repeat. Never summarize.`;

const TOOL = {
  name: "lines", description: "Every product line on these pages",
  input_schema: {
    type: "object",
    properties: {
      supplier: { type: "string" }, ref: { type: "string" },
      lines: { type: "array", description: "ALL product lines on these pages, in document order. Never summarize, merge or skip.", items: { type: "object", properties: {
        l: { type: "integer", description: "line number in the document, if shown" },
        i: { type: "string", description: "item description" },
        k: { type: "string", description: "catalog / part number (מק\"ט, SKU, קוד פריט) exactly as written, if the line has one" },
        q: { type: "string", description: "quantity with unit" },
        g: { type: "string", description: "clean Hebrew room name (merged, see rules); empty only for items at the top of the pages that continue the previous page's room" },
        n: { type: "string", description: "original location text when it adds detail" } },
        required: ["i"] } },
    },
    required: ["lines"],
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
      const { data: o } = await db.from("orders").select("id,item,ref,status,project_id,supplier_id,recv_signed_by,recv_signed_at,recv_signature,recv_media").eq("share_token", t).maybeSingle();
      if (!o) return json({ ok: false }, 404);
      const [{ data: p }, { data: s }, { data: L }] = await Promise.all([
        db.from("projects").select("name").eq("id", o.project_id).maybeSingle(),
        o.supplier_id ? db.from("suppliers").select("name").eq("id", o.supplier_id).maybeSingle() : Promise.resolve({ data: null }),
        db.from("order_lines").select("id,room,item,sku,qty,room_note,status,note,photos,sort,line_no").eq("order_id", o.id).order("sort"),
      ]);
      const paths = (L || []).flatMap((l: any) => (Array.isArray(l.photos) ? l.photos : [])).filter((x: any) => typeof x === "string").slice(0, 300);
      if (o.recv_signature) paths.push(o.recv_signature);
      const media: string[] = (Array.isArray((o as any).recv_media) ? (o as any).recv_media : []).filter((x: any) => typeof x === "string").slice(0, 20);
      paths.push(...media);
      const urls: Record<string, string> = {};
      if (paths.length) {
        const { data: su } = await db.storage.from("photos").createSignedUrls(paths, 3600);
        (su || []).forEach((x: any) => { if (x.signedUrl && x.path) urls[x.path] = x.signedUrl; });
      }
      return json({ ok: true, item: o.item, ref: o.ref || "", signed_by: o.recv_signed_by || "", signed_at: o.recv_signed_at || "", signature: o.recv_signature ? urls[o.recv_signature] || "" : "", media: media.map((x) => ({ url: urls[x] || "", video: /\.(mp4|mov|webm|m4v|3gp)$/i.test(x) })).filter((x) => x.url), project: p?.name || "", supplier: (s as any)?.name || "",
        lines: (L || []).map((l: any) => ({ room: l.room, item: l.item, sku: l.sku || "", qty: l.qty || "", note: l.room_note || "", status: l.status || "", remark: l.note || "",
          photos: (Array.isArray(l.photos) ? l.photos : []).map((x: string) => urls[x]).filter(Boolean) })) });
    }
    const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(tok);
    if (!u?.user) return json({ ok: false, error: "auth" }, 401);
    const { data: prof } = await db.from("profiles").select("role").eq("id", u.user.id).maybeSingle();
    if (!prof || !["admin", "team", "ceo"].includes(prof.role)) return json({ ok: false, error: "role" }, 403);
    if (!AI_KEY) return json({ ok: false, error: "no_ai" });

    // one or more files (a quote that arrived as 2-3 photos, or a PDF plus a photo), read in the order given
    const paths: string[] = (Array.isArray(b.paths) ? b.paths : [b.path]).map((x: any) => String(x || "")).filter(Boolean).slice(0, 10);
    if (!paths.length || paths.some((p) => !/^[\w-]+\/[\w.-]+$/.test(p))) return json({ ok: false, error: "path" }, 400);
    const chunks: any[] = [];
    let pageCount = 0;
    for (const path of paths) {
      const { data: file, error } = await db.storage.from("photos").download(path);
      if (error || !file) return json({ ok: false, error: "download" });
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length > 25 * 1024 * 1024) return json({ ok: false, error: "too_big" });
      const isPdf = /\.pdf$/i.test(path) || (bytes[0] === 0x25 && bytes[1] === 0x50);
      const media = /\.png$/i.test(path) ? "image/png" : "image/jpeg";
      // a long PDF is read 2 pages at a time (in parallel), so no line is dropped for lack of room in one answer
      if (isPdf) {
        let src: any = null, pc = 1;
        try { src = await PDFDocument.load(bytes, { ignoreEncryption: true }); pc = src.getPageCount(); } catch (_e) { src = null; }
        if (!src || pc <= 2) chunks.push({ pages: [pageCount + 1, pageCount + pc], block: { type: "document", source: { type: "base64", media_type: "application/pdf", data: encodeBase64(bytes) } } });
        else for (let p = 0; p < Math.min(pc, 40); p += 2) {
          const d = await PDFDocument.create();
          const idx = [p, p + 1].filter((k) => k < pc);
          (await d.copyPages(src, idx)).forEach((pg: any) => d.addPage(pg));
          chunks.push({ pages: [pageCount + p + 1, pageCount + idx[idx.length - 1] + 1], block: { type: "document", source: { type: "base64", media_type: "application/pdf", data: encodeBase64(await d.save()) } } });
        }
        pageCount += pc;
      } else { pageCount += 1; chunks.push({ pages: [pageCount, pageCount], block: { type: "image", source: { type: "base64", media_type: media, data: encodeBase64(bytes) } } }); }
    }
    if (chunks.length > 30) chunks.length = 30;

    let lastErr = "";
    const ask = async (ch: any) => {
      for (let attempt = 0; attempt < 2; attempt++) for (const model of MODELS) {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "x-api-key": AI_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
          body: JSON.stringify({
            model, max_tokens: 16000, system: SYSTEM,
            tools: [TOOL], tool_choice: { type: "tool", name: "lines" },
            messages: [{ role: "user", content: [ch.block, { type: "text", text: "These are pages " + ch.pages[0] + "-" + ch.pages[1] + " of " + pageCount + ". List every product line on them." }] }],
          }),
        });
        if (res.ok) { const o = await res.json(); const t = (o.content || []).find((c: any) => c.type === "tool_use")?.input; if (t) return t; lastErr = "no_tool:" + model; continue; }
        lastErr = "ai_" + res.status + ":" + model + ":" + (await res.text()).slice(0, 160);
        console.log("parse-delivery", lastErr);
      }
      return null;
    };
    const outs: any[] = [];
    for (let k = 0; k < chunks.length; k += 10) outs.push(...await Promise.all(chunks.slice(k, k + 10).map(ask)));
    const good = outs.filter(Boolean);
    if (!good.length) return json({ ok: false, error: "ai", detail: lastErr });
    const missed = outs.map((o, k) => o ? null : chunks[k].pages.join("-")).filter(Boolean);
    const byRoom = new Map<string, any[]>();
    let n = 0, lastRoom = "";
    // chunks stay in page order: lines with no room at the top of a chunk continue the room the previous pages ended with
    for (const t of outs) { if (!t) { lastRoom = ""; continue; } for (const x of (Array.isArray(t.lines) ? t.lines : [])) {
      if (!x || !x.i) continue;
      let g = String(x.g || "").trim().slice(0, 60);
      if (!g) g = lastRoom || "כללי"; else lastRoom = g;
      if (!byRoom.has(g)) byRoom.set(g, []);
      byRoom.get(g)!.push({ line: Number.isFinite(+x.l) && +x.l > 0 ? +x.l : ++n + 10000, item: String(x.i).trim().slice(0, 300), sku: String(x.k || "").trim().slice(0, 60), qty: String(x.q || "").trim().slice(0, 40), note: String(x.n || "").trim().slice(0, 80) });
    } }
    const rooms = [...byRoom.entries()].map(([name, items]) => ({ name, items: items.slice(0, 600) }));
    const head = good.find((t: any) => t.supplier || t.ref) || {};
    const t = { supplier: head.supplier, ref: head.ref };
    return json({ ok: true, supplier: String(t.supplier || "").slice(0, 80), ref: String(t.ref || "").slice(0, 60), rooms, pages: pageCount, missed });
  } catch (e) {
    return json({ ok: false, error: "fail", detail: String(e).slice(0, 200) }, 500);
  }
});
