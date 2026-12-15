// Run: deno run -A supabase/functions/strava/test.ts
// Drives the strava function end to end against a fake Supabase (tables in memory) and a fake Strava.
const UID = "11111111-1111-1111-1111-111111111111";
Deno.env.set("SUPABASE_URL", "https://proj.supabase.co");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service");
const db: Record<string, any[]> = { strava_app: [], strava_links: [], health_runs: [] };
const keys: Record<string, string[]> = { strava_app: ["owner"], strava_links: ["user_id"], health_runs: ["user_id", "started_at"] };
const strava: { calls: string[]; tokenN: number } = { calls: [], tokenN: 0 };
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 19) + "Z";
const ACTS = [
  { id: 1, type: "Run", sport_type: "Run", name: "Morning Run", distance: 5020, moving_time: 1534, start_date_local: daysAgo(1) },
  { id: 2, type: "Ride", sport_type: "Ride", name: "Ride", distance: 20000, moving_time: 3600, start_date_local: daysAgo(2) },
  { id: 3, type: "Run", sport_type: "Run", name: "Long", distance: 10000, moving_time: 3300, start_date_local: daysAgo(3) },
  { id: 4, type: "Run", sport_type: "Run", name: "GPS glitch", distance: 5000, moving_time: 300, start_date_local: daysAgo(4) },
  { id: 5, type: "Run", sport_type: "TrailRun", name: "Trail", distance: 3000, moving_time: 1200, start_date_local: daysAgo(5) },
];
const match = (row: any, q: URLSearchParams) => [...q].every(([k, v]) => ["select", "on_conflict", "order", "limit"].includes(k) || (v.startsWith("eq.") ? String(row[k]) === v.slice(3) : true));
const J = (b: unknown, s = 200) => new Response(b === undefined ? null : JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
  const req = new Request(input, init), u = new URL(req.url), body = req.method === "GET" || req.method === "HEAD" ? "" : await req.text();
  if (u.host === "proj.supabase.co") {
    if (u.pathname === "/auth/v1/user") return req.headers.get("Authorization") === "Bearer good" ? J({ id: UID, aud: "authenticated" }) : J({ msg: "bad jwt" }, 401);
    const t = u.pathname.replace("/rest/v1/", ""), rows = db[t], single = (req.headers.get("Accept") ?? "").includes("vnd.pgrst.object");
    if (req.method === "GET") { const r = rows.filter(x => match(x, u.searchParams)); return J(single ? (r[0] ?? null) : r); }
    if (req.method === "POST") {
      for (const v of [].concat(JSON.parse(body))) {
        const k = (u.searchParams.get("on_conflict") ?? keys[t].join(",")).split(",");
        const i = rows.findIndex(x => k.every(c => String(x[c]) === String((v as any)[c])));
        if (i >= 0) rows[i] = { ...rows[i], ...(v as any) }; else rows.push(v);
      }
      return J(undefined, 201);
    }
    if (req.method === "PATCH") { const v = JSON.parse(body); rows.forEach((x, i) => { if (match(x, u.searchParams)) rows[i] = { ...x, ...v }; }); return J(undefined, 204); }
    if (req.method === "DELETE") { db[t] = rows.filter(x => !match(x, u.searchParams)); return J(undefined, 204); }
  }
  if (u.host === "www.strava.com") {
    strava.calls.push(`${req.method} ${u.pathname}`);
    if (u.pathname === "/api/v3/oauth/token") {
      const p = new URLSearchParams(body); strava.tokenN++;
      if (p.get("grant_type") === "authorization_code" && p.get("code") !== "C0DE") return J({}, 400);
      return J({ access_token: `at${strava.tokenN}`, refresh_token: `rt${strava.tokenN}`, expires_at: Math.floor(Date.now() / 1000) + 21600, athlete: { id: 9, firstname: "A", lastname: "R" } });
    }
    if (!(req.headers.get("Authorization") ?? "").startsWith("Bearer at")) return J({}, 401);
    if (u.pathname === "/api/v3/athlete/activities") return J(u.searchParams.get("page") === "1" ? ACTS : []);
    const m = u.pathname.match(/^\/api\/v3\/activities\/(\d+)$/);
    if (m) return J({ best_efforts: m[1] === "3" ? [{ name: "1k", elapsed_time: 300 }, { name: "5k", elapsed_time: 1610 }] : [{ name: "5k", elapsed_time: 1530 }] });
    if (u.pathname === "/oauth/deauthorize") return J({});
  }
  throw new Error("unexpected fetch " + req.url);
}) as typeof fetch;

let handler!: (r: Request) => Promise<Response>;
(Deno as any).serve = (h: any) => { handler = h; return {}; };
await import("./index.ts");
const call = async (action: string, extra = {}, auth = "good") => {
  const r = await handler(new Request("https://proj.supabase.co/functions/v1/strava", { method: "POST", headers: { Authorization: `Bearer ${auth}`, Origin: "https://alirghase.github.io" }, body: JSON.stringify({ action, ...extra }) }));
  return { status: r.status, body: await r.json(), cors: r.headers.get("Access-Control-Allow-Origin") };
};
const ok = (c: unknown, m: string) => { if (!c) { console.error("FAIL", m); Deno.exit(1); } console.log("ok -", m); };

ok((await call("status", {}, "bad")).status === 401, "no session: 401");
let r = await call("status"); ok(r.body.app === false && r.body.connected === false && r.cors === "https://alirghase.github.io", "status before setup");
ok((await call("setup", { client_id: "abc", client_secret: "x" })).status === 400, "bad client id refused");
r = await call("setup", { client_id: " 123456 ", client_secret: "ABCDEF0123456789abcdef0123456789abcdef01" }); ok(r.body.app === true && db.strava_app[0].client_id === "123456", "setup saved");
r = await call("start"); const au = new URL(r.body.url), state = au.searchParams.get("state")!;
ok(au.pathname === "/oauth/mobile/authorize" && au.searchParams.get("redirect_uri") === "https://proj.supabase.co/functions/v1/strava" && au.searchParams.get("scope") === "activity:read_all" && state.length === 48, "start gives a Strava sign-in link");
const cb = async (q: string) => { const x = await handler(new Request(`https://proj.supabase.co/functions/v1/strava?${q}`)); return x.headers.get("Location"); };
ok((await cb(`state=${"0".repeat(48)}&code=C0DE&scope=read,activity:read_all`))!.endsWith("strava=expired"), "wrong state refused");
ok((await cb(`state=${state}&code=C0DE&scope=read,activity:read_all`))!.endsWith("strava=connected"), "callback connects");
ok((await cb(`state=${state}&code=C0DE&scope=read,activity:read_all`))!.endsWith("strava=expired"), "state can't be reused");
ok(db.strava_links[0].refresh_token === "rt1" && db.strava_links[0].athlete_name === "A R", "tokens stored");
const runs = db.health_runs.sort((a, b) => b.started_at.localeCompare(a.started_at));
ok(runs.length === 3, `3 runs kept (ride, GPS glitch dropped): ${runs.map(x => x.name)}`);
ok(runs[0].distance_km === 5.02 && runs[0].duration_s === 1534 && runs[0].best_5k_s === 1530 && runs[0].source === "strava" && !runs[0].started_at.endsWith("Z"), "run row shape");
ok(runs[1].best_5k_s === 1610 && runs[2].best_5k_s === null, "best 5 km from the full activity, only for 5 km+ runs");
r = await call("sync"); ok(r.body.skipped === true, "sync within 10 minutes is skipped");
const before = strava.calls.filter(c => /activities\/\d/.test(c)).length;
r = await call("sync", { force: true }); ok(r.body.added === 3 && db.health_runs.length === 3, "forced re-sync updates, no duplicates");
ok(strava.calls.filter(c => /activities\/\d/.test(c)).length === before, "no repeat detail calls for runs that already have a best 5 km");
db.strava_links[0].expires_at = 0; db.strava_links[0].last_sync_at = null;
r = await call("sync"); ok(db.strava_links[0].refresh_token !== "rt1", "expired token refreshed");
r = await call("disconnect"); ok(r.body.connected === false && db.strava_links.length === 0 && db.health_runs.length === 3, "disconnect forgets tokens, keeps runs");
console.log("PASS strava function");
