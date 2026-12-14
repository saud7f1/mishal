// خادم الخطة الأسبوعية — Netlify Functions + Netlify Blobs
import { getStore } from "@netlify/blobs";
import { createHmac, createHash, timingSafeEqual, randomBytes } from "node:crypto";
import DATA from "./data.json";

export const config = { path: "/api/*" };

// كل حصة: "فصل_يوم_حصة" -> اسم المعلم
const SLOT = {};
for (const [c, days] of Object.entries(DATA.cls))
  days.forEach((row, d) => row.forEach((x, p) => { if (x) SLOT[`${c}_${d}_${p}`] = x[1]; }));

const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX = { title: 300, obj: 3000, hw: 600 };

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

const store = () => getStore({ name: "weekly-plan", consistency: "strong" });

// ---------- الدخول ----------
const hashPass = (u, p, salt) => createHash("sha256").update(`${salt}|${u}|${p}`).digest("hex");

async function getSecret(st) {
  if (process.env.TOKEN_SECRET) return process.env.TOKEN_SECRET;
  let s = await st.get("secret");
  if (!s) { s = randomBytes(32).toString("hex"); await st.set("secret", s); }
  return s;
}
async function getCreds(st) {
  const saved = await st.get("auth", { type: "json" });
  if (saved) return saved;
  const u = process.env.ADMIN_USER || "admin";
  const p = process.env.ADMIN_PASS || "Mishal1448";
  return { u, salt: "init", h: hashPass(u, p, "init"), v: 0 };
}
function sign(secret, payload) {
  const b = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return b + "." + createHmac("sha256", secret).update(b).digest("base64url");
}
async function verify(req, st) {
  const a = req.headers.get("authorization") || "";
  const t = a.startsWith("Bearer ") ? a.slice(7) : "";
  const [b, sig] = t.split(".");
  if (!b || !sig) return false;
  const secret = await getSecret(st);
  const good = createHmac("sha256", secret).update(b).digest("base64url");
  if (good.length !== sig.length || !timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return false;
  try {
    const p = JSON.parse(Buffer.from(b, "base64url").toString());
    const creds = await getCreds(st);
    return p.exp > Date.now() && p.v === (creds.v || 0);
  } catch { return false; }
}
const tokenFor = async (st, v) => sign(await getSecret(st), { exp: Date.now() + 30 * 864e5, v });

// حد بسيط لمحاولات الدخول الخاطئة
const fails = new Map();
function limited(ip) {
  const now = Date.now(), f = (fails.get(ip) || []).filter(t => now - t < 60000);
  fails.set(ip, f);
  return f.length >= 8;
}

// ---------- البيانات ----------
async function readWeek(st, w) {
  const { blobs } = await st.list({ prefix: `w/${w}/` });
  const parts = await Promise.all(blobs.map(b => st.get(b.key, { type: "json" })));
  return Object.assign({}, ...parts.filter(Boolean));
}
const prevWeek = w => { const d = new Date(w + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 7); return d.toISOString().slice(0, 10); };
const clip = (v, n) => String(v ?? "").slice(0, n);

export default async (req, context) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\//, "");
  const st = store();
  let body = {};
  if (req.method === "POST") { try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); } }

  try {
    // تحميل أسبوع كامل
    if (route === "week" && req.method === "GET") {
      const w = url.searchParams.get("w") || "";
      if (!WEEK_RE.test(w)) return json({ error: "bad week" }, 400);
      const [e, p, meta, settings] = await Promise.all([
        readWeek(st, w), readWeek(st, prevWeek(w)),
        st.get(`meta/${w}`, { type: "json" }), st.get("settings", { type: "json" }),
      ]);
      return json({ e, p, meta: meta || {}, settings: settings || null });
    }

    // حفظ حصة (المعلم)
    if (route === "save" && req.method === "POST") {
      const { w, k } = body;
      if (!WEEK_RE.test(w || "") || !SLOT[k]) return json({ error: "bad slot" }, 400);
      const teacher = SLOT[k];
      const [c, d, p] = k.split("_");
      const key = `w/${w}/${DATA.code[teacher]}`;
      const cur = (await st.get(key, { type: "json" })) || {};
      cur[k] = {
        title: clip(body.title, MAX.title), obj: clip(body.obj, MAX.obj), hw: clip(body.hw, MAX.hw),
        t: teacher, s: DATA.cls[c][+d][+p][0], c, d: +d, p: +p, at: Date.now(),
      };
      await st.setJSON(key, cur);
      return json({ ok: true });
    }

    // حفظ عدة حصص مرة واحدة (التطبيق على فصول ثانية) — قراءة ملف كل معلم مرة وكتابته مرة
    if (route === "save-many" && req.method === "POST") {
      const { w, items } = body;
      if (!WEEK_RE.test(w || "") || !Array.isArray(items) || !items.length || items.length > 60)
        return json({ error: "bad request" }, 400);
      if (items.some(it => !SLOT[it?.k])) return json({ error: "bad slot" }, 400);
      const byTeacher = {};
      for (const it of items) (byTeacher[SLOT[it.k]] ??= []).push(it);
      for (const [teacher, list] of Object.entries(byTeacher)) {
        const key = `w/${w}/${DATA.code[teacher]}`;
        const cur = (await st.get(key, { type: "json" })) || {};
        for (const it of list) {
          const [c, d, p] = it.k.split("_");
          cur[it.k] = {
            title: clip(it.title, MAX.title), obj: clip(it.obj, MAX.obj), hw: clip(it.hw, MAX.hw),
            t: teacher, s: DATA.cls[c][+d][+p][0], c, d: +d, p: +p, at: Date.now(),
          };
        }
        await st.setJSON(key, cur);
      }
      return json({ ok: true, saved: items.length });
    }

    // دخول المسؤول
    if (route === "login" && req.method === "POST") {
      const ip = context.ip || req.headers.get("x-nf-client-connection-ip") || "x";
      if (limited(ip)) return json({ error: "too many" }, 429);
      const creds = await getCreds(st);
      const ok = String(body.u || "").trim() === creds.u && hashPass(creds.u, String(body.p || ""), creds.salt) === creds.h;
      if (!ok) { fails.get(ip).push(Date.now()); return json({ error: "wrong" }, 401); }
      return json({ token: await tokenFor(st, creds.v || 0) });
    }

    // كل ما تحت admin/ يحتاج دخول المسؤول
    if (route.startsWith("admin/")) {
      if (!(await verify(req, st))) return json({ error: "unauthorized" }, 401);
      if (route === "admin/check") return json({ ok: true });
      if (route === "admin/meta" && req.method === "POST") {
        if (!WEEK_RE.test(body.w || "")) return json({ error: "bad week" }, 400);
        await st.setJSON(`meta/${body.w}`, { name: clip(body.name, 100) });
        return json({ ok: true });
      }
      if (route === "admin/settings" && req.method === "POST") {
        await st.setJSON("settings", { term: clip(body.term, 200), region: clip(body.region, 100) });
        return json({ ok: true });
      }
      if (route === "admin/password" && req.method === "POST") {
        const u = String(body.u || "").trim(), p = String(body.p || "");
        if (!u || p.length < 8) return json({ error: "weak" }, 400);
        const old = await getCreds(st);
        const salt = randomBytes(16).toString("hex");
        const v = (old.v || 0) + 1; // يلغي الجلسات القديمة
        await st.setJSON("auth", { u, salt, h: hashPass(u, p, salt), v });
        return json({ token: await tokenFor(st, v) });
      }
    }
    return json({ error: "not found" }, 404);
  } catch (err) {
    console.error(err);
    return json({ error: "server error" }, 500);
  }
};
