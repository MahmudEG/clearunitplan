# Clear Unit Plan

Storage move-out calculator for **clearunitplan.com**, operated by Mahmud Elgoueri.

## Local use

Use Node.js 22 or newer. There are no npm dependencies.

```sh
npm test
npm run build
```

Serve `dist` with a static HTTP server to preview. The main calculator compares car trips and a rental truck. To include a later move, turn on that option and enter its eventual moving cost. The next unpaid billing date and notice period determine estimated extra rent. A confirmed additional-rent override replaces that estimate for an individual plan. The method page documents limitations.

## Scheduled work

- `Check planner` runs on pushes, pull requests, manual requests and daily at 06:17 UTC. It tests calculations and the build, then saves a preview artifact.
- `Review operator sources` runs Mondays at 06:27 UTC and on manual requests. It produces an Actions summary and downloadable report. Missing wording and blocked requests fail the job for owner review. It never changes published factual claims automatically.
- `Publish GitHub Pages preview` runs on updates to main and on manual requests. It checks the site before publishing. Enable GitHub Actions as the Pages source and configure the custom domain before using it.

GitHub may delay scheduled jobs. Scheduled workflows in inactive public repositories can be disabled by GitHub. Review Actions availability regularly.

## Launch status and remaining work

The site is live at [clearunitplan.com](https://clearunitplan.com/) and deploys to GitHub Pages on every update to main. It includes the calculator, guides, resources and a blog. No ads are active and no referral links are switched on.

Read [LAUNCH.md](LAUNCH.md) for domain and publishing steps. The source and generated site can also deploy to Cloudflare Pages using build command `npm run build` and output directory `dist`.

## Advertising and measurement

Before adding AdSense, verify the selected host permits the intended business, complete site approval, obtain the real publisher ID and configure the required consent/privacy disclosures. GitHub Pages limits running an online business and permits some monetization. Its terms do not explicitly approve this particular business model. Use the current deployment as a prototype until production hosting is resolved.

Google Analytics 4 and Tag Manager load only after a visitor allows analytics in the footer settings. Events record calculator starts, completed comparisons and result prints, never costs, dates or results. `site/ads.txt` declares the AdSense publisher, but no ad code is on the site. Turning ads on must also update the privacy page and consent settings. Use Search Console for search discovery. Connecting automated search and earnings reports requires separately authorized account access.

## Weekly owner routine

Review any failed check and the weekly source report. Check the three worked examples against current source notes. Gather usability feedback from five US storage renters and make the result easier to understand. Once Search Console is connected, prioritize actual queries and completed decisions. Publish a new example only when it answers a different useful question. Track hours and expenses in your forecast workbook.

## Budget

The owner reported a domain purchase of 180 LYD, approximately USD 20. Track the actual USD equivalent separately. Remaining pilot allowance is approximately USD 30. Hosting, Actions within included usage and this dependency-free implementation have no planned subscription charges.
