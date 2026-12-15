// Strava -> health_runs. Deployed as the "strava" Edge Function with verify_jwt off: POSTs check the
// user's session token here, and the GET is Strava's redirect back, matched by a one-time state.
//
// POST { action }            (Authorization: Bearer <user session token>)
//   status                   -> { app, connected, athlete, last_sync_at, last_result }
//   setup  { client_id, client_secret }   your Strava API app, from strava.com/settings/api
//   start                    -> { url }  open it to sign in to Strava; Strava sends you back to the GET below
//   sync   { force? }        pulls new runs (at most once every 10 minutes unless force)
//   disconnect               revokes access at Strava and forgets the tokens; your runs stay
// GET ?code&state&scope      Strava's redirect: stores the tokens, pulls the last 180 days, sends you to Progress.
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SECRET = (() => { try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default; } catch { return undefined; } })()
  ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SB_URL, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });

const APP_PAGE = "https://alirghase.github.io/Health/lab.html";
const CALLBACK = `${SB_URL.replace(/^http:/, "https:")}/functions/v1/strava`;
const ORIGINS = ["https://alirghase.github.io", "http://127.0.0.1:8765", "http://localhost:8765"];
const STRAVA = "https://www.strava.com";
const RUN_TYPES = new Set(["Run", "TrailRun", "VirtualRun"]);
const DAY = 86400;

const cors = (req: Request) => {
  const o = req.headers.get("Origin") ?? "";
  return { "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0], "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, GET, OPTIONS" };
};
const must = <T>({ data, error }: { data: T; error: unknown }): T => { if (error) throw error; return data; };
const now = () => Math.floor(Date.now() / 1000);

class Fail extends Error { constructor(msg: string, public status = 400) { super(msg); } }

async function strava(path: string, init: RequestInit = {}) {
  const r = await fetch(path.startsWith("http") ? path : `${STRAVA}/api/v3${path}`, init);
  if (r.status === 429) throw new Fail("Strava is busy (rate limit). Try again in 15 minutes.", 429);
  if (r.status === 401) throw new Fail("Strava said no: connect Strava again.", 401);
  if (!r.ok) throw new Fail(`Strava error ${r.status}`, 502);
  return r.json();
}
const form = (o: Record<string, string>) => ({ method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o) });

async function appOf(uid: string) {
  return must(await admin.from("strava_app").select("*").eq("owner", uid).maybeSingle()) as
    { owner: string; client_id: string; client_secret: string; oauth_state: string | null; oauth_state_at: string | null } | null;
}
async function linkOf(uid: string) {
  return must(await admin.from("strava_links").select("*").eq("user_id", uid).maybeSingle()) as
    { user_id: string; athlete_id: number; athlete_name: string | null; access_token: string; refresh_token: string; expires_at: number;
      scope: string | null; last_sync_at: string | null; last_result: Record<string, unknown> | null } | null;
}
async function status(uid: string) {
  const [app, link] = await Promise.all([appOf(uid), linkOf(uid)]);
  return { app: !!app, connected: !!link, athlete: link?.athlete_name ?? null, last_sync_at: link?.last_sync_at ?? null, last_result: link?.last_result ?? null };
}

// A fresh access token (Strava's last 6 hours; a refresh can also replace the refresh token).
async function token(uid: string) {
  const [app, link] = await Promise.all([appOf(uid), linkOf(uid)]);
  if (!app || !link) throw new Fail("Strava isn't connected.");
  if (link.expires_at > now() + 300) return link.access_token;
  const t = await strava(`${STRAVA}/api/v3/oauth/token`, form({ client_id: app.client_id, client_secret: app.client_secret,
    grant_type: "refresh_token", refresh_token: link.refresh_token }));
  must(await admin.from("strava_links").update({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at }).eq("user_id", uid));
  return t.access_token as string;
}

// Strava activity -> a health_runs row, or null if it isn't a run the table would accept.
// Time is moving time (what Strava shows as Time). best_5k_s is Strava's own fastest 5 km inside the run.
function toRow(uid: string, a: Record<string, any>, best5k: number | null) {
  if (!RUN_TYPES.has(a.sport_type ?? a.type)) return null;
  const km = Math.round(Number(a.distance) / 10) / 100, s = Math.round(Number(a.moving_time));
  const started = String(a.start_date_local ?? "").replace(/Z$/, "").slice(0, 19);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(started)) return null;
  if (!(km >= 0.2 && km <= 100) || !(s >= 60 && s <= 36000) || s / km < 150 || s / km > 1200) return null;
  const b = best5k != null && best5k >= 600 && best5k <= 7200 ? Math.round(best5k) : null;
  return { user_id: uid, started_at: started, distance_km: km, duration_s: s, source: "strava", strava_id: Number(a.id),
    name: a.name ? String(a.name).slice(0, 120) : null, best_5k_s: b, synced_at: new Date().toISOString() };
}

async function sync(uid: string, opts: { force?: boolean; days?: number } = {}) {
  const link = await linkOf(uid);
  if (!link) return { ...(await status(uid)), added: 0 };
  if (!opts.force && link.last_sync_at && Date.now() - Date.parse(link.last_sync_at) < 10 * 60e3) return { ...(await status(uid)), added: 0, skipped: true };
  const access = await token(uid);
  const auth = { headers: { Authorization: `Bearer ${access}` } };
  // From 3 days before the last sync (so edits and late uploads come through), or 180 days on the first.
  const after = link.last_sync_at && !opts.days ? Math.floor(Date.parse(link.last_sync_at) / 1000) - 3 * DAY : now() - (opts.days ?? 180) * DAY;
  const acts: Record<string, any>[] = [];
  for (let page = 1; page <= 5; page++) {
    const batch = await strava(`/athlete/activities?after=${after}&per_page=100&page=${page}`, auth);
    acts.push(...batch);
    if (batch.length < 100) break;
  }
  const runs = acts.filter(a => RUN_TYPES.has(a.sport_type ?? a.type));
  // Strava's best 5 km lives in the full activity, so fetch that once per 5 km+ run we don't have it for (at most 25 a sync).
  const have = new Map((must(await admin.from("health_runs").select("strava_id,best_5k_s").eq("user_id", uid).eq("source", "strava")) as any[])
    .map(r => [Number(r.strava_id), r.best_5k_s]));
  let detail = 0;
  const rows = [];
  for (const a of runs) {
    if (!toRow(uid, a, null)) continue;   // not a run the table takes (GPS glitch, walk): no detail call either
    let best: number | null = have.get(Number(a.id)) ?? null;
    if (best == null && Number(a.distance) >= 4950 && detail < 25) {
      detail++;
      try { const full = await strava(`/activities/${a.id}`, auth); best = (full.best_efforts ?? []).find((e: any) => /^5k$/i.test(e.name))?.elapsed_time ?? null; }
      catch (e) { if (e instanceof Fail && e.status === 429) break; }
    }
    const row = toRow(uid, a, best);
    if (row) rows.push(row);
  }
  if (rows.length) must(await admin.from("health_runs").upsert(rows, { onConflict: "user_id,started_at" }));
  const result = { runs: rows.length, checked: acts.length };
  must(await admin.from("strava_links").update({ last_sync_at: new Date().toISOString(), last_result: result }).eq("user_id", uid));
  return { ...(await status(uid)), added: rows.length };
}

async function callback(url: URL) {
  const back = (q: string) => new Response(null, { status: 302, headers: { Location: `${APP_PAGE}?strava=${q}` } });
  const state = url.searchParams.get("state") ?? "", code = url.searchParams.get("code") ?? "";
  if (!/^[0-9a-f]{32,}$/.test(state)) return back("error");
  const app = must(await admin.from("strava_app").select("*").eq("oauth_state", state).maybeSingle()) as any;
  if (!app || Date.now() - Date.parse(app.oauth_state_at) > 30 * 60e3) return back("expired");
  must(await admin.from("strava_app").update({ oauth_state: null, oauth_state_at: null }).eq("owner", app.owner));   // one use only
  if (url.searchParams.get("error") || !code) return back("cancelled");
  const scope = url.searchParams.get("scope") ?? "";
  if (!/activity:read/.test(scope)) return back("noscope");
  const t = await strava(`${STRAVA}/api/v3/oauth/token`, form({ client_id: app.client_id, client_secret: app.client_secret, code, grant_type: "authorization_code" }));
  must(await admin.from("strava_links").upsert({ user_id: app.owner, athlete_id: t.athlete?.id ?? null,
    athlete_name: [t.athlete?.firstname, t.athlete?.lastname].filter(Boolean).join(" ") || null,
    access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at, scope,
    connected_at: new Date().toISOString(), last_sync_at: null, last_result: null }, { onConflict: "user_id" }));
  try { await sync(app.owner, { force: true }); } catch { /* the tokens are saved; Progress syncs on open */ }
  return back("connected");
}

async function handle(req: Request) {
  const url = new URL(req.url);
  if (req.method === "GET") return callback(url);
  if (req.method !== "POST") throw new Fail("POST only", 405);
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: u, error } = jwt ? await admin.auth.getUser(jwt) : { data: null, error: true };
  if (error || !u?.user) throw new Fail("Sign in first", 401);
  const uid = u.user.id;
  const body = await req.json().catch(() => ({}));
  switch (body.action) {
    case "status": return status(uid);
    case "setup": {
      let id = String(body.client_id ?? "").replace(/\s+/g, ""), secret = String(body.client_secret ?? "").replace(/\s+/g, "").toLowerCase();
      if (/^[0-9a-f]{40}$/i.test(id) && /^\d{1,12}$/.test(secret)) [id, secret] = [secret, id.toLowerCase()];   // boxes swapped
      // Shape only, never the values, so a rejected paste can be diagnosed from the logs.
      const shape = { idLen: id.length, idDigits: /^\d+$/.test(id), secretLen: secret.length, secretHex: /^[0-9a-f]+$/.test(secret) };
      if (!/^\d{1,12}$/.test(id)) { console.log("setup rejected", shape); throw new Fail(`Client ID should be just a number (like 123456); that box has ${id.length} characters.`); }
      if (!/^[0-9a-f]{20,80}$/.test(secret)) { console.log("setup rejected", shape); throw new Fail(`Client Secret should be 40 letters and numbers; that box has ${secret.length}. Tap "show" next to it on strava.com/settings/api and copy all of it.`); }
      must(await admin.from("strava_app").upsert({ owner: uid, client_id: id, client_secret: secret, set_at: new Date().toISOString() }, { onConflict: "owner" }));
      return status(uid);
    }
    case "start": {
      const app = await appOf(uid);
      if (!app) throw new Fail("Add your Strava app first.");
      const state = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, "0")).join("");
      must(await admin.from("strava_app").update({ oauth_state: state, oauth_state_at: new Date().toISOString() }).eq("owner", uid));
      const q = new URLSearchParams({ client_id: app.client_id, redirect_uri: CALLBACK, response_type: "code", approval_prompt: "auto", scope: "activity:read_all", state });
      return { url: `${STRAVA}/oauth/mobile/authorize?${q}` };
    }
    case "sync": return sync(uid, { force: !!body.force });
    case "disconnect": {
      const [app, link] = await Promise.all([appOf(uid), linkOf(uid)]);
      if (app && link) {
        try { await fetch(`${STRAVA}/oauth/deauthorize`, form({ access_token: await token(uid) })); } catch { /* forget it here anyway */ }
      }
      must(await admin.from("strava_links").delete().eq("user_id", uid));
      return status(uid);
    }
    default: throw new Fail("Unknown action");
  }
}

Deno.serve(async req => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  try {
    const out = await handle(req);
    return out instanceof Response ? out : new Response(JSON.stringify(out), { headers: { ...h, "Content-Type": "application/json" } });
  } catch (e) {
    const status = e instanceof Fail ? e.status : 500;
    if (!(e instanceof Fail)) console.error(e);
    return new Response(JSON.stringify({ error: e instanceof Fail ? e.message : "Something went wrong. Try again." }), { status, headers: { ...h, "Content-Type": "application/json" } });
  }
});
