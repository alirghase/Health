/* plan.js — your body-weight plan (start weight, milestone, final goal) lives in your private profile,
   not in this public repo. Row level security keeps protein_profile.plan readable only by you.
   Shape: { startKg, milestoneKg, finalKg, floorKg }. Cached on the phone so the app still works without signal. */
(function (root) {
  const KEY = "health.plan.v1";
  async function load(sb, user) {
    let plan = null;
    try { plan = JSON.parse(localStorage.getItem(KEY) || "null"); } catch {}
    if (sb && !user) { forget(); return null; }   // signed out: nobody's plan
    if (user && sb) {
      try {
        const { data, error } = await sb.from("protein_profile").select("plan").maybeSingle();
        if (!error) {
          plan = data && data.plan && typeof data.plan === "object" ? data.plan : null;
          try { plan ? localStorage.setItem(KEY, JSON.stringify(plan)) : localStorage.removeItem(KEY); } catch {}
        }
      } catch {}   // offline: keep the cached plan
    }
    root.Score.setPlan(plan);
    return plan;
  }
  // Called on sign-out so the next person on this device doesn't inherit your numbers.
  function forget() { try { localStorage.removeItem(KEY); } catch {} root.Score.setPlan(null); }
  root.HealthPlan = { load, forget };
})(typeof window !== "undefined" ? window : globalThis);
