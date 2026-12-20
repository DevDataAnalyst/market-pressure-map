# What is this App all about and why you should care, I mean just look at it
https://market-pressure-map.vercel.app/
<img width="884" height="966" alt="image" src="https://github.com/user-attachments/assets/16a19a45-dd7d-42d2-8097-7e17ff6bc496" />

Where the last 24 hours of news push Indian markets: tailwind or headwind, how hard, and why. Indian news comes first; foreign news is included only when it reaches Indian markets (oil and gas, US rates and the dollar, trade, metal and food prices, foreign investor flows). Refreshed daily for free.

- **11 Indian sectors:** oil, gas and power; banks and NBFCs; IT services; pharma and healthcare; autos; FMCG and consumer; capital goods and infra; metals, cement and chemicals; agri and fertilisers; real estate; aviation, shipping and logistics. (Ids in the data files: energy, financials, tech, healthcare, autos, consumer, industrials, materials, agrifood, realestate, transport.)
- **7 India market gauges** (stored under `economies`; positive = good for Indian markets): equities (Nifty and Sensex), rupee, bond market (G-Secs), inflation outlook, fiscal and trade balance, foreign investor flows, growth outlook.
- Stories are written without company names.
- **Personalised per visitor, no account:** on first visit the page asks which sectors you follow (up to three) and, optionally, what describes you (investor, exporter, importer, borrower, following the economy). It then leads with your sectors, puts the stories that move them first ("For you", with the rest folded below), pins and highlights them in the sector bars, narrows the exposure grid and signals to them, and suggests matching questions. Choices are saved only in the browser (`localStorage`); "Show everything" switches back to the full view.
- **Role lenses:** the role changes what counts as good or bad. Each role weighs the market gauges that matter to it and reverses some: for an exporter a weaker rupee is a tailwind; for a saver higher bond yields are a tailwind; an importer weighs the rupee and the import bill more; a borrower weighs bond yields and inflation more. The page shows one reading for the user ("For an exporter, today reads a headwind", with the main tailwind and headwind), marks each story "Good for you" or "Bad for you", notes reversed or heavier gauges, and counts stories the lens moves as "For you" even outside the chosen sectors. Readings are averaged per gauge so roles are comparable.
- **Sector pages and feeds:** every sector has a link (`/#sector=banks`, `/#sector=it`, …) that opens its panel: how the sector is exposed, today's net score and 24-hour change, the 7-day trend, the stories driving it and related signals. `/sector/<slug>` is a small share page whose title and description carry today's reading, so links preview well in chat apps, before forwarding to the site. Each sector has an RSS feed at `/feeds/<slug>.xml`, plus `/feeds/all.xml`. Slugs: oil-gas, banks, it, pharma, autos, fmcg, capital-goods, metals, agri, real-estate, transport. Feeds and share pages are regenerated with every scan (`scripts/sector-outputs.mjs`, files under `public/data/feeds/` and `public/data/sector/`, routed by `vercel.json`). Absolute links use `SITE_URL` (default `https://market-pressure-map.vercel.app`); if the site lives elsewhere, set a repository variable `SITE_URL`.

## Front page: read, world map and analysis

- **Market trend (top of the page):** one answer to "which way is the market being pushed?". The seven gauge totals become a trend score from −100 to +100 (`100 × tanh(total ÷ 18)`; a typical day reads ±35–60) with a plain verdict: bullish (+50 or more), leaning bullish (+15), sideways, leaning bearish (−15) or bearish (−50). Next to it: a sentence saying whether good or bad news outweighs the other and the biggest lift or drag, momentum against yesterday and the 7-day average, a 14-day trend line (hover for each day, or open it as a table), the three stories pushing markets up and down hardest, and every sector and gauge as an up/down chip that opens its detail. A note appears when the reading is more than 36 hours old.
- **News pulse:** the latest headlines from [NewsAPI.org](https://newsapi.org/) in four tabs: financial, political, geopolitics and trade deals. Each headline is read with the same event rules as the scan: ▲ good for Indian markets, ▼ bad, • no rule fits (common for political news). Each tab shows how its headlines split between good, neutral and bad. See "NewsAPI headlines" below.
- **Today's read:** four figures (total pressure across the seven gauges with a 14-day strip, how many sectors are under a tailwind, the share of scores from high-confidence stories, and the share from the biggest story) and a short list of what stands out: the biggest driver, the main theme, the biggest moves since yesterday, anything that turned, the longest runs, where abroad the pressure comes from, readings pulled both ways and low-confidence stories that could swing the day.
- **World map:** ten regions and four shipping chokepoints (Strait of Hormuz, Red Sea, Suez Canal, Black Sea). Select a region or a pin to list its stories and signals, the sectors and gauges they move, and how often the place was in the headlines over the last 14 days. Shading is the net gauge score of the day's stories tied to the region, weighted by confidence. Each region has a link such as `#region-gulf`.
  - Stories and signals are placed by the countries and sea routes their text names (keyword lists in `public/index.html`); a story that names no place counts as India. This is text matching, so a story can be placed by a country it only mentions.
  - The map outline is `public/world.json`, drawn once by `scripts/build-world.mjs` (run it again only if the region groupings change; its header says how).
- **Analysis panel:** the biggest 24-hour changes, tailwind and headwind scores by theme, a day-by-day grid of every gauge and sector for the last 14 days, readings that are pulled both ways, and low-confidence stories with large scores. Sector and gauge details also show the 7-day average, the 14-day high and low, and the current run of days.

Everything here is calculated in the browser from `scan.json`, `history.json`, `memory.json` and `osint.json`; the daily job and the data format are unchanged.

## Markets before the open

A panel near the top of the front page (`/#markets`) shows where Indian and global markets closed and what the overnight moves mean for Indian markets. `scripts/markets.mjs` runs in the daily job, needs no key and writes `public/data/markets.json`; an instrument whose sources fail keeps its previous data and is marked "not updated".

- **India:** Nifty 50, Sensex, Nifty Bank, India VIX and the dollar–rupee rate.
- **Global:** S&P 500, Nasdaq Composite, Dow Jones, FTSE 100, DAX, Nikkei 225, Hang Seng, Shanghai Composite, Brent crude, gold, the US 10-year yield and the US dollar index.
- Each shows the latest level, the change over 1 day, 5 trading days and about a month, a 30-day sparkline and the date. Markets still trading at refresh time (Tokyo, Hong Kong) show their live price and are marked "trading".
- **Overnight read:** a reviewed rule of thumb, like the El Niño channels. Each global move counts one point per typical day's move (for example 1% for the S&P 500, 2% for Brent, 7 basis points for the US 10-year yield), up to three, toward the Indian sectors and gauges it reaches: US stocks → equities and foreign flows; the Nasdaq → IT services; Japanese stocks → equities; Hong Kong → metals; Brent → inflation, the rupee, the fiscal balance, transport, FMCG and autos; US yields → foreign flows, bonds and the rupee; the dollar index → the rupee and foreign flows. The net across the market gauges gives the verdict (supportive, mildly supportive, mixed, mildly weighing, weighing). It is shown beside the news scores and isn't added to them.
- **Sources:** Yahoo Finance chart data, with Stooq's daily data as a fallback for the global instruments. Both are free and unofficial and prices can be delayed. GIFT Nifty, the usual early signal for India's open, has no free feed and isn't included.
- **Changing the list:** instruments, their typical moves and their channels are one list (`INSTRUMENTS`) at the top of `scripts/markets.mjs`; the page draws whatever is in `markets.json`.
- **Tests:** `npm test` checks the parsing, the moves, the overnight read and the refresh timing.

## El Niño and global trade tracker

A panel on the front page (`/#enso`) tracks El Niño and La Niña and the trade channels they move. `scripts/enso.mjs` runs in the daily job, needs no key and writes `public/data/enso.json`; a source that fails keeps its previous data.

- **Where the Pacific stands:** NOAA Climate Prediction Center's Relative Oceanic Niño Index (RONI, NOAA's official ENSO index since 2025; the classic ONI is the fallback), weekly Niño 3.4 readings, and the alert status and synopsis from NOAA's monthly ENSO diagnostic discussion. Phase and episodes follow NOAA's rule (five or more overlapping seasons at or beyond ±0.5 °C); strength is weak, moderate, strong (1.5+) or very strong (2.0+).
- **How it reaches Indian markets:** six channels (monsoon and harvests, food export curbs, edible oil imports, RBI caution, power demand, drought-hit trade routes), each with sector and gauge scores on the stories' −3 to +3 scale for a strong El Niño. They are scaled by today's strength, reversed and damped for La Niña, and zero when neutral. These are a reviewed rule of thumb, labelled illustrative on the page, and are not added to the daily scores.
- **Crop prices:** IMF Primary Commodity Prices from FRED (rice, sugar, palm oil, wheat, robusta coffee, cocoa): latest, 12-month change, change since the current El Niño began, and the median change across completed El Niño episodes since 1990.
- **Panama Canal:** daily transits from IMF PortWatch, against a year earlier and the three-year median, with El Niño months shaded.
- **In today's news:** stories, signals and headlines from the existing feeds that mention El Niño, the monsoon, drought or the Panama Canal.

## How it works

The site refreshes once a day for free. There's no API key, no AI credit and nothing to switch on:

1. **GitHub Actions** (`.github/workflows/refresh.yml`, "Daily refresh") refreshes the data so the site is fresh **by 8 AM IST** every day.
   - **Main trigger, a Vercel cron:** `api/cron-refresh.js`, scheduled in `vercel.json` at 01:00 UTC (6:30 AM IST), starts the workflow through GitHub's `workflow_dispatch` API, and such runs start within a minute. On Vercel's Hobby plan the cron can fire any time in that hour, so the refresh lands between about 6:30 and 7:35 AM IST. It needs two Production environment variables in Vercel; see Setup.
   - **Backups, GitHub's own schedule:** 1 AM, 4 AM and 7 AM IST (19:30, 22:30 and 01:30 UTC). GitHub often starts scheduled runs hours late (in December 2026 about six hours late), so these can't be relied on for 8 AM. Each backup refreshes only if nothing has refreshed since 6 AM IST that day (`scripts/refresh-due.mjs`), so a backup that lands early or late never replaces a good morning refresh. Runs started by hand or by a code push always refresh.
   - **Why 6:30 to 7:30 AM IST:** by then India's last close (3:30 PM IST) and the full US session (closes 2:30 AM IST, 1:30 AM in US summer time) are in, Tokyo has opened (5:30 AM IST) and Hong Kong is about to (7 AM IST), and the overnight Indian news is out. Monthly and weekly sources (IMF crop prices, NOAA's El Niño indices) update on their own calendars; the job always takes their latest release.
   - `scripts/markets.mjs` fetches the latest closes for Indian and global markets and writes the overnight read (`public/data/markets.json`); see "Markets before the open" below.
   - `scripts/osint.mjs` collects the open-source intelligence feed (`public/data/osint.json`).
   - `scripts/newsapi.mjs` pulls the latest financial, political, geopolitical and trade-deal headlines from NewsAPI.org (`public/data/news.json`) if the `NEWSAPI_KEY` secret is set; see "NewsAPI headlines" below.
   - `scripts/rule-scan.mjs` reads about fifteen India-focused Google News searches (Indian edition), the NewsAPI headlines (when fresher than 12 hours) and the intelligence feed, matches each headline to an event rule, groups headlines about the same event into stories and scores them. It writes `scan.json` and `history.json`. Example rules are "oil prices rise", "central bank cuts rates", "new tariffs", "attacks on shipping lanes" and "weaker yen". Each rule carries a reviewed set of industry and economy exposures, and confidence grows with the number of separate reports. Single-firm news, explainers and questions are skipped.
   - **Data window: the last 24 hours.** Only headlines and intelligence signals published in the past 24 hours are scored. Earlier days still count through the story memory (`public/data/memory.json`, the last 14 days of stories, written by every scan). Each new story is marked "New in the last 24 hours", "Ongoing" (with how many of the previous 7 days it appeared and since when) or "Turn" (earlier readings pointed the other way). Ongoing stories rank higher, and a story seen on two or more earlier days goes from low to medium confidence. A turn lowers high confidence to medium.
   - The job commits the data.
2. **Vercel** redeploys the static site on every push.

Running it by hand: Actions → Daily refresh → Run workflow. Tick `publish_rule_scan` to replace today's scan with the keyword-rule scan even if the Claude routine wrote it, or `test_rule_scan` to preview the keyword-rule stories in the run summary without committing.

### Optional: Claude routine (richer write-ups)

A Claude Code routine named "Market Pressure Map daily scan" can run at 05:42 UTC (11:12 AM IST; move it earlier, for example to 01:15 UTC, if you want its write-ups in the 8 AM page). It uses your Claude plan's usage, not API credit. It searches the last 24 hours of news, reads the previous 7 days of stories from the story memory (`--list-signals` prints them) to judge whether each development is new, ongoing, escalating or reversing, writes 8–16 stories in its own words and scores them by judgement. It also assesses the top 30 intelligence signals. When it has written a scan in the last 20 hours, the keyword-rule step leaves that scan alone, and history keeps one point per day. To rely on the free rules only, pause the routine in claude.ai under Routines; nothing else changes. The routine writes a draft and runs `node scripts/apply-scan.mjs draft.json`, which checks the draft and writes the site data.

### Optional: paid API mode

`scripts/refresh.mjs` does the same scoring through the Anthropic API from inside GitHub Actions, using RSS feeds. It's off by default. To use it, add a repository secret `ANTHROPIC_API_KEY` (from a key created inside a workspace, with credit on the account) and a repository variable `SCAN_WITH_API` = `true`. You can then pause the Claude routine.

### Draft format for `apply-scan.mjs`

```json
{
  "items": [{ "id": "hormuz", "date": "2026-10-02", "theme": "Energy & geopolitics", "headline": "…", "summary": "…", "rationale": "…",
              "horizon": "weeks", "confidence": "high", "industries": [{ "id": "energy", "score": 2, "why": "…" }],
              "economies": [{ "id": "rupee", "score": -2, "why": "…" }], "sources": ["https://…"] }],
  "signals": [{ "id": "<signal id from --list-signals>", "headline": "…", "risk": "high", "note": "…", "industries": [], "economies": [] }]
}
```

`node scripts/apply-scan.mjs --list-signals` prints the signals to assess and the allowed ids and themes.

## Open-source intelligence feed

`scripts/osint.mjs` runs in the daily job and needs no API key. It collects geopolitical and economic signals from open sources:

- **Media monitoring:** Google News topic searches and GDELT (which watches world news in many languages) for sanctions and trade, conflict, shipping chokepoints and energy supply. GDELT often rate-limits GitHub's servers, so Google News is the main media source.
- **Conflict and humanitarian:** UN News, ReliefWeb and Crisis Group.
- **Hazards:** GDACS disaster alerts (orange and red only) and USGS significant earthquakes.
- **Official:** RBI, SEBI, Federal Reserve, WTO and the US Energy Information Administration.

Signals are kept only when they reach Indian markets: anything about India, oil and gas routes and suppliers (the Gulf, Russia, the Red Sea and Hormuz), India's neighbours, energy, shipping, sanctions and food supply, and US monetary policy.

Each signal is tagged by rules with a category, the places and sectors it exposes, and a severity (watch, elevated or high). Severity rises with intensity words, disaster alert level, earthquake magnitude and how many separate sources report the same thing. Near-duplicate reports are merged. Headlines that name companies are dropped. The keyword-rule scan gives signals that match an event rule a short note and signed scores. When the optional Claude routine runs, it assesses the top 30 signals with a neutral headline, a market-impact risk level, a note and scores, and those assessments take precedence. Assessed signals show as "Assessed". The feed is written to `public/data/osint.json` and is published even when the scoring step doesn't run.

## Drill-down

Select any sector or gauge (in the bars, the headline verdicts, the exposure grid or a signal's chips) to open its details: net score and 24-hour change, a 7-day trend line, where the pressure lands across the other dimension, the stories driving it, related intelligence signals, and a shortcut to ask the desk about it. The industry × economy grid opens the stories linking any pair. Details have shareable links such as `#ind-energy`, `#eco-india` or `#pair-energy-india`.

The page totals the scores, counting high-confidence calls at 1.0, medium at 0.7 and low at 0.4. It also shows the change over the last 24 hours.

### NewsAPI headlines

`scripts/newsapi.mjs` makes five requests per run to NewsAPI.org: Indian business top headlines, plus searches for Indian markets news, Indian politics, geopolitics that reaches India (Gulf, Red Sea, Russia and Ukraine, China, Pakistan, sanctions) and India's trade deals and tariffs, over the last three days. A headline that fits two groups goes to the more specific one (trade deals, then geopolitics, then financial, then political). It keeps up to 24 headlines per group, reads each with the keyword rules and writes `public/data/news.json`.

- **Key:** add the API key as a repository secret named `NEWSAPI_KEY` (Settings → Secrets and variables → Actions). The repository is public, so never put the key in the code. Without the secret, or if every request fails, the step leaves the previous `news.json` alone and the rest of the refresh carries on.
- **Free plan limits:** NewsAPI's free Developer plan allows 100 requests a day (each run uses five). NewsAPI's terms describe it as for development and testing, and its articles can arrive with a delay, so a production site should move to a paid plan.
- **Offline test:** `node scripts/newsapi.mjs responses.json` builds the file from saved NewsAPI responses keyed by query id (`trade`, `geopolitics`, `financial-top`, `financial`, `political`).

## Setup

1. **Daily refresh by 8 AM IST:** the Vercel cron starts it; GitHub's schedule is the backup. To switch the Vercel cron on:
   - In GitHub, create a fine-grained personal access token (Settings → Developer settings → Fine-grained tokens) for this repository only, with the permission **Actions: Read and write** and nothing else.
   - In Vercel → the project → Settings → Environment Variables (Production), add `GITHUB_DISPATCH_TOKEN` (that token) and `CRON_SECRET` (any random string of 16 or more characters), then redeploy.
   - Vercel → the project → Settings → Cron Jobs lists the job and its runs; "Run" there starts a refresh at once. Without the two variables the cron answers with an error and only GitHub's backup schedule runs.
   - To run it by hand, go to Actions → Daily refresh → Run workflow. For the news pulse, add the `NEWSAPI_KEY` repository secret.
2. **Claude routine:** optional (see above). You can pause or resume it in claude.ai under Routines.
3. **Paid API mode and the question box:** optional; see below.

### Question box ("Ask about the markets")

The question box answers live, so it needs Anthropic API credit. It stays hidden unless it's switched on. To switch it on, add these in Vercel → Settings → Environment Variables (Production), then redeploy:

- `ANTHROPIC_API_KEY`: a key created inside a workspace, on an account with credit.
- `ASK_ENABLED` = `true`.

Optional variables: `ASK_MODEL` (default `claude-opus-5-5`) and `ASK_RATE_LIMIT` (questions per visitor per 10 minutes, default 8). The rate limit is best-effort because serverless instances don't share memory. Set a monthly spend limit, since anyone who can open the site can ask questions.

### Cost

The daily refresh runs on GitHub's free Actions minutes and costs nothing. The optional Claude routine counts toward your Claude plan's usage limits. In paid API mode, each scan costs roughly $0.10–0.25 on the default model, and each question-box question about $0.02–0.06.

## Local use

```bash
npm ci
node scripts/osint.mjs                  # intelligence feed, no API key
node scripts/rule-scan.mjs              # free keyword-rule scan, no API key
DRY_RUN=1 npm run refresh               # fetch headlines only, no API call
ANTHROPIC_API_KEY=... npm run refresh   # full scan, writes public/data/
node scripts/markets.mjs --dry-run     # Indian and global market closes, no API key
npm test                                # unit tests
npm run serve                           # view the site locally
```

Scores are a structured judgement about direction and size, not price forecasts or investment advice.
