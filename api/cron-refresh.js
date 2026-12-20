// Starts the "Daily refresh" GitHub Actions workflow. Vercel Cron calls this once a day (vercel.json,
// "crons") so the site is fresh by 8 AM IST. GitHub's own schedule often starts runs hours late, but a
// workflow started this way (workflow_dispatch) begins within a minute.
//
// Needs two Production environment variables in Vercel:
// - CRON_SECRET: any random string of 16+ characters. Vercel sends it with every cron call, so nobody
//   else can start the refresh through this address.
// - GITHUB_DISPATCH_TOKEN: a fine-grained GitHub token for this repository only, with "Actions: Read and
//   write" permission.
// Optional: GITHUB_REPO (default DevDataAnalyst/market-pressure-map), GITHUB_REF (default main).
export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ ok: false });
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return res.status(500).json({ ok: false, error: "GITHUB_DISPATCH_TOKEN is not set" });
  const repo = process.env.GITHUB_REPO || "DevDataAnalyst/market-pressure-map";
  const ref = process.env.GITHUB_REF || "main";
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/refresh.yml/dispatches`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "market-pressure-map-cron",
        "content-type": "application/json",
      },
      body: JSON.stringify({ ref }),
      signal: AbortSignal.timeout(8000),
    });
    if (r.status !== 204 && r.status !== 200) {
      console.error(`GitHub answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
      return res.status(502).json({ ok: false, status: r.status });
    }
    console.log(`Started the daily refresh on ${repo}@${ref}.`);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error(`Could not reach GitHub: ${e.message}`);
    return res.status(502).json({ ok: false });
  }
}
