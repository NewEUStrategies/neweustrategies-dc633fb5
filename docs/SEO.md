# SEO / GEO / AEO module

How the search-, answer-engine- and AI-visibility layer is organized, what it
serves and where to extend it. Everything below shipped together with the
WordPress-migration hardening (per-entity SEO fields, redirect manager, feeds,
news sitemap, OG cards, llms.txt).

Editorial counterpart: [`ZERO_CLICK.md`](./ZERO_CLICK.md) - how posts have to be
SHAPED (definition paragraph, question headings, FAQ block, takeaways) for the
machine layer described here to have anything worth quoting. Scoring of a text (SEO, AEO,
GEO, readability, trust) and the Search Console reports: [`CONTENT_ANALYSIS.md`](./CONTENT_ANALYSIS.md).

## Architecture

Pure, unit-tested builders live in `src/lib/seo/` and are consumed by three
thin layers that never re-implement logic:

- **routes** (`src/routes/*.ts[x]`) - server handlers and `head()` functions;
- **server glue** (`src/lib/server/*.server.ts`) - Supabase reads with a
  60-second per-isolate cache and graceful degradation (crawler surfaces must
  degrade, never 500);
- **admin UI** (`src/components/admin/seo/`, `/admin/redirects`,
  `/admin/settings/seo`) - the same resolution chain editors preview is the one
  crawlers receive.

| Module (`src/lib/seo/`)               | Responsibility                                                                                                        |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `meta.ts`                             | `<head>` meta/links, hreflang, article JSON-LD (+ speakable, abstract, publisher logo), feed discovery links          |
| `fields.ts`                           | Per-entity SEO override resolution (title/description/canonical/robots/og image chain)                                |
| `jsonld.ts`                           | Organization (NewsMediaOrganization), WebSite + SearchAction, localized BreadcrumbList                                |
| `structuredDataAudit.ts`              | Search Console rules for JSON-LD (BreadcrumbList `item`/positions, doubled origins) - unit, e2e and live check        |
| `redirects.ts`                        | Path normalization, exact/query/wildcard matching, chain resolution, CSV import/export                                |
| `rss.ts`, `newsSitemap.ts`, `llms.ts` | RSS 2.0, Google News sitemap and llms.txt document builders                                                           |
| `sitemapIndex.ts`, `sitemapXml.ts`    | `<sitemapindex>` + shard naming/limits; `<urlset>` rendering, hreflang cluster, deterministic URL expansion           |
| `machineSurfaces.ts`                  | Single registry of machine-readable surfaces (sitemaps, feeds, llms.txt) - consumed by llms.txt + contract test       |
| `robots.ts`                           | robots.txt body builder (crawl policy, per-agent groups, sitemap declarations) + response headers                     |
| `serp.ts`                             | Pixel-width SERP metrics (Google truncates by px, not chars) for the admin preview                                    |
| `zeroClick.ts`                        | Zero-click content rules + pure analyzer (lead length, question headings, FAQ block, takeaways) - see `ZERO_CLICK.md` |
| `contentAnalysis/`                    | Content scoring engine: norms, 50 checks, PL/EN copy - see `CONTENT_ANALYSIS.md`                                      |
| `contentScores.ts`                    | Stored scores joined with Google traffic: work queues and backlog of `/admin/seo/results`                             |
| `contentMeasurements.ts`              | Reads and writes of scores, change log and reading outcomes (degrades when the migration is not deployed)             |
| `serpText.ts`                         | The title and description Google gets for one language - shared by the SEO panel and the analysis                     |
| `ogCard.ts` + `ogCardCanvas.ts`       | 1200x630 OG-card layout (pure) + browser canvas renderer/uploader                                                     |
| `settings.ts`                         | Site-wide SEO settings schema (site_settings key `"seo"`) + AI-crawler policy                                         |

## Public surfaces

| URL                            | Notes                                                                                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/sitemap.xml`                 | `<sitemapindex>`: lists the section shards + news sitemap. NOT a `<urlset>`                                                                                                     |
| `/sitemaps/<section>.xml`      | One `<urlset>` per section (`core`, `pages`, `posts`, `taxonomy`, `podcasts`, `programs`, `stories`, `tracker`, `events`, `qa`, `experts`); overflow shards are `-2`, `-3`, ... |
| `/sitemap-index.xml`           | 301 alias of `/sitemap.xml` (conventional name used by audit tools)                                                                                                             |
| `/sitemap`, `/en/sitemap`      | HTML site map: page tree (`buildPageTree`), categories, latest posts                                                                                                            |
| `/news-sitemap.xml`            | Google News: last 48h, per-language entries; on a day without articles the newest article stays as an anchor; 404 (and absent from the index) when there is no article at all   |
| `/rss.xml`, `/en/rss.xml`      | Language-addressed feeds (excerpt-only - paywall-safe); `/feed` 301s for WP readers                                                                                             |
| `/category/<slug>/rss.xml` etc | Per-taxonomy feeds (category / tag / program), same contract as `/rss.xml`                                                                                                      |
| `/podcast/rss.xml`             | Network podcast feed (RSS 2.0 + iTunes); `/podcasts/<show>/rss.xml` per program                                                                                                 |
| `/tracker/rss.xml`             | EU policy tracker dossiers, ordered by `updated_at` (stage movement is the news)                                                                                                |
| `/live/rss.xml`                | Live-coverage entries (one item per update, anchored to the post)                                                                                                               |
| `/llms.txt`                    | Site guide for AI assistants (GEO / zero-click citations)                                                                                                                       |
| `/robots.txt`                  | Per-host crawl policy: sitemap index + news sitemap, admin-managed AI-crawler groups, `X-Robots-Tag`. Never a static file - see below                                           |

### Sitemap sharding

The sitemap protocol caps a single file at 50 000 URLs / 50 MB, and every
document is published in TWO language variants, so a single-file sitemap hits the
wall at ~25 000 documents - silently, by truncation. `/sitemap.xml` is therefore
an index over per-section shards (`SITEMAP_URLS_PER_SHARD = 25 000`).

Two invariants make sharding safe:

- **Deterministic ordering.** `expandSitemapUrls` sorts by `loc`. The DB queries
  have no `ORDER BY`, so without the sort a shard boundary would move between
  requests and URLs would fall out of the map (or appear in two shards).
- **Index and shard agree.** Both call the same expansion function, so the index
  never advertises a shard that renders empty. An out-of-range shard answers 404
  rather than an empty `<urlset>` (an empty file reads as a publishing failure in
  Search Console).

Since 2026-10-10 the same rules cover every file the index lists:

- **No empty `<urlset>`, ever.** `sitemap.xsd` requires at least one `<url>`;
  Search Console reports an empty file as "Missing XML tag: url (line 3)". The
  news sitemap plan (`planNewsSitemap`) is `fresh` (48h window), `anchor` (window
  empty → the newest article, all its language versions) or `empty` (no article
  → 404). The index computes the same plan (`loadNewsSitemapEntries`) and lists
  `/news-sitemap.xml` only when it has an entry, with `<lastmod>` = newest
  publication.
- **Failure is not emptiness.** Every section read runs under
  `SITEMAP_SECTION_BUDGET_MS`; a shard whose read throws or times out answers
  `503` + `Retry-After` + `no-store` (`sitemapUnavailableResponse`), never 404.
  `core` reads no database at all, so it always answers.
- **`X-Robots-Tag: noindex`** on the index, shards and news sitemap.
- **Validated like Search Console.** `lib/seo/sitemapValidation.ts` checks
  well-formedness, root/namespace, required tags (with GSC-style parent/tag/line),
  URL host, W3C dates, limits and Google News tags. The SEO cockpit
  (`TechnicalFoundationCard`, "Sitemap files") runs it live on the index and on
  every listed file; a contract test runs it on the output of every generator.

### robots.txt is a route, and `public/` must never shadow it

`/robots.txt` is generated per request (`src/routes/robots[.]txt.ts` →
`src/lib/server/robotsRequest.server.ts` → `src/lib/seo/robots.ts`). One host
classification (`classifyCrawlHost` in `src/lib/http/host.ts`) drives both the
crawl policy and the origin the sitemaps are announced on, so canonicalization
and indexing can never disagree:

| Host class | Example                       | robots.txt                                       | `X-Robots-Tag`      |
| ---------- | ----------------------------- | ------------------------------------------------ | ------------------- |
| `brand`    | `neweuropeanstrategies.com`   | `Allow: /` + sitemaps on the canonical origin    | `all`               |
| `tenant`   | a domain in `tenants.domain`  | `Allow: /` + sitemaps on **that host's** origin  | `all`               |
| `alias`    | `*.pages.dev`, legacy domains | `Disallow: /` (they 301 to the canonical origin) | `noindex, nofollow` |
| `editor`   | `localhost`, editor previews  | `Disallow: /`                                    | `noindex, nofollow` |
| `unknown`  | an unclaimed domain           | `Disallow: /` (fail-closed)                      | `noindex, nofollow` |

**www → apex.** `www.neweuropeanstrategies.com` serves the same tenant but is
not the canonical origin: `wwwCanonicalHostMiddleware` (`src/start.ts`, right
under the security headers) answers every GET/HEAD on it with ONE permanent
`301` to `https://neweuropeanstrategies.com` + the same path and query
(`wwwCanonicalRedirectLocation` in `lib/http/host.ts`). Until 2026-10-11 the
alias was redirected by the hosting layer with a temporary `302` (and the bare
`/` could first answer the language `302`), which keeps both hosts in the
index. If a `302` is still observed after a deploy, the redirect is configured
in front of the worker (domain settings of the hosting provider / CDN redirect
rule) and has to be switched to `301` or removed there.

Only an exact `tenants.domain` match (or its www/apex alias) counts as `tenant` -
the default-tenant fallback of `resolveCrawlerTenantForHost` must never open
indexing on a foreign domain. When the tenant directory is unreachable the
answer is still fail-closed but marked **volatile** and served `no-store`, so a
minute-long database outage cannot freeze `Disallow: /` in a CDN or in Google.

Declarations are only made for surfaces that actually answer: the news sitemap
appears when the editors enabled it, and no sitemap is announced at all when the
sitemap routes would fail closed for this host (a robots.txt pointing a crawler
at a 404 is a ready-made Search Console error).

**Deployment invariant.** The Cloudflare deploy binds `.output/public/` as
`assets`, and the Asset Worker answers _before_ our worker. A `robots.txt`
committed to `public/` therefore disabled this whole route in production while
every test stayed green (the dev server has no asset layer in front of the
router) - the audit of 2026-08-06 found production serving static `Allow: /` to
every host, hosting aliases included. Two barriers now prevent a recurrence:

1. `bun run check:public-assets` (blocking CI step, logic in
   `src/lib/ci/publicAssetShadowing.ts`) fails if any file in `public/` resolves
   to a URL served by a route - including `.html` files, which the asset layer
   also serves at their extensionless path;
2. `assets.run_worker_first` in `vite.config.ts` lists every path from
   `MACHINE_SURFACES`, so the worker wins for machine-readable surfaces even if
   a static file reappears in the bundle.

The `RobotsTxtPreview` molecule on `/admin/settings/seo` renders the file with
the same builder the route uses and links to the live URL, so a divergence
between the two is visible to editors in two clicks.

### Feed autodiscovery

Every feed is reachable via `<link rel="alternate" type="application/rss+xml">`
on the page it belongs to (`feedAlternateLink` in `meta.ts`) - the site feeds on
every page, the podcast feed on `/podcasts`, `/podcasts/<show>` and
`/podcast/<slug>`, the taxonomy feeds on their archives, the tracker feed on
`/tracker`, the live feed on `/live`. Autodiscovery is the only way a reader,
Apple Podcasts or an aggregator finds a channel without knowing our URL
convention.

**Podcast artwork is always square.** `<itunes:image>` (channel and items)
goes through `podcastFeedArtworkUrl` (`lib/podcast/artwork.ts`): media-library
images are served as a 1400x1400 `cover` crop in the original format
(`format=origin`, forwarded by `/media/$`), external URLs pass unchanged. The
feeds no longer fall back to `og-default.jpg` (a 1024x640 banner): no
configured artwork → the first episode cover → no tag, and the readiness card
blocks submission. The admin artwork fields (`PodcastArtworkField`) measure the
image and block non-square or out-of-range artwork with the same rule
(`lib/podcast/artworkRules.ts`).

Podcast items carry a **language-neutral `<guid isPermaLink="false">`** (the
un-prefixed episode URL). The PL and EN channels are two feeds of the same show;
a localized guid gave the same episode two identities, so an aggregator that
ingested both showed a duplicated catalogue.

### Breadcrumbs (BreadcrumbList)

Every breadcrumb graph comes from `breadcrumbListJsonLd` (`jsonld.ts`); a
contract test (`structuredDataAudit.test.ts`) fails on a hand-built
`"@type": "BreadcrumbList"` anywhere else and on routes re-attaching their own
`@id`. The builder guarantees what Search Console checks:

- **every `ListItem` carries an absolute `item`**, the last one too. Google's
  docs allow omitting it on the last crumb, but Search Console still reported
  "Missing field item (in itemListElement)" (category/tag archives in
  2026-09, all `/organization/*` profiles in 2026-10). `selfPath` (the current
  page; a path or the full SSR request URL) is therefore a **required**
  argument; query and fragment are dropped;
- an intermediate crumb without `href` is skipped and positions are renumbered
  (one item-less position invalidates the whole trail);
- the graph has `@id` = `<page URL>#breadcrumbs` - `CollectionPage.breadcrumb`
  references `breadcrumbs["@id"]` instead of concatenating `origin + url`
  (in SSR `url` is absolute, which produced `https://host/https://host/blog`);
- fewer than two items (Home only) yields `null` - nothing is emitted.

**Live check.** `bun run check:structured-data-live` (or
`node scripts/seo/check-structured-data.ts --base <origin>`) crawls the
sitemap index plus breadcrumb templates linked from content (e.g. `/author/*`,
not in the sitemap) and runs every JSON-LD block through
`structuredDataIssues`. Exit 1 lists each URL and graph path that Search
Console would reject, and every URL that could not be audited (timeout,
non-200, 200 without HTML) - an unaudited page never counts as clean. `.github/workflows/structured-data.yml` runs it daily
against production and on demand.

## Per-entity SEO fields

`posts` and `pages` carry `seo_title_pl/en`, `seo_description_pl/en`,
`seo_canonical_url`, `seo_noindex`, `seo_og_image_url`,
`og_image_generated_url` (migration `20260702130000_seo_toolkit.sql`). Rules:

- overrides never fall back across languages (a PL snippet must not surface an
  EN-only override); derived values (title/excerpt) keep their cross-language
  fallback;
- the site-name suffix applies to DERIVED titles only - explicit SEO titles
  render verbatim (Yoast semantics);
- a canonical override suppresses the hreflang cluster (a page pointing its
  canonical elsewhere must not claim language alternates);
- `seo_noindex` also removes the URL from sitemap, news sitemap, RSS and
  llms.txt;
- og:image chain: manual override → cover → generated card → site default.

The editor panel (`SeoPanel`) is embedded in both editors' details step with a
live Google preview, pixel meters and the OG-card generator (canvas-rendered in
the admin browser, uploaded to the `media` bucket - zero server runtime
dependencies, deliberately not a server endpoint because the deploy target is a
Cloudflare worker without native image rasterization).

The fields apply to EVERY content engine (builder / blocks / richtext /
markdown) - they live on the `posts`/`pages` rows, and the universal resolver's
head() consumes them regardless of how the body renders. The static homepage
(a builder page selected in reading settings) resolves its own SEO fields in
`src/routes/index.tsx` head(); pages additionally feed their excerpts (the
pages editor's "meta description" field) into the emitted description.

**Editor fields (2026-10-11).** Limits live in ONE module, `lib/seo/limits.ts`
(SEO title 160, meta description 320, excerpt 1000 characters) and are read by
the panel counters, the validator, the overview tile and the page excerpt
field. What Google shows is governed by the pixel budget in `serp.ts`, so:

- derived descriptions (`metaDescription`) are fitted to ~960 px at a word
  boundary with an ellipsis instead of a hard `slice(0, 160)` that produced a
  "will be truncated" warning on almost every post;
- validation separates the editor's own text (`source: "override"`, the hard
  character cap blocks saving) from derived text (`source: "derived"`, only a
  warning with a hint to type a shorter override);
- the post editor computes issues in `usePostEditorForm` from the form itself,
  not from the mounted SEO tab, so the overview chip and the save gate are
  always current;
- every SEO field says whether Google gets the editor's text or the automatic
  one ("Własny" / "Automatyczny"), carries a one-line hint, whitespace-only
  input is stored as `null`; canonical/noindex sit in a collapsed "Advanced"
  section and an incomplete canonical URL is flagged inline and never sent to
  the server (it used to break autosave of the whole form);
- the page editor's former "Opis strony · meta description" field is the
  excerpt ("Zajawka") - one meta-description field per language, in the panel;
- the SERP/URL preview of a page is its parent path + the CURRENT slug.

**Content overview** - `/admin/seo` lists every post and page (tenant-scoped)
with per-language description sources, social-image source, overrides, noindex
and a transparent 0-100 completeness score (pure rules in
`src/lib/seo/contentStatus.ts`); the summary tiles double as filters. The title
points go to titles that fit a Google result (PL and EN), not to the mere
presence of an override (which silently drops the brand suffix). The
"Duplicate description" tile (`findDuplicateDescriptions`) lists items whose
effective description - override, otherwise the same-language excerpt - is
identical to another item's: the signature of an excerpt copied from another
article.

## Redirect manager

`redirects` table → matched by `redirectMiddleware` in `src/start.ts` (runs
before routing on GET/HEAD, 30s rule cache per isolate, fire-and-forget hit
counter). Matching semantics (see `src/lib/seo/redirects.ts`):

1. exact `path?query` (WP shortlinks like `/?p=123`),
2. exact `path` (case/trailing-slash-insensitive),
3. longest-prefix wildcard (`/old/*` → `/new/*`),
4. chains are pre-resolved (one visible hop), loops refuse to redirect,
5. `/en/...` retries the language-stripped path and re-prefixes the target,
6. 410 serves a cacheable "gone" page; `/admin`, `/api`, `/_` are never
   redirect sources.

Redirects are created automatically by: publishing-slug/parent changes
(`content.functions.ts`, wildcard for whole page subtrees), the WordPress
importer (original `wp.URL` → new canonical path) and the 404 monitor's
one-click action. Manual CRUD + CSV import/export live in `/admin/redirects`.
Document 404s are recorded (rate-limited, asset probes filtered) into
`seo_404_hits` and surfaced there.

## Site-wide settings

`site_settings` key `"seo"` (`/admin/settings/seo`): title suffix, RSS on/off +
item count, news sitemap + publication name, llms.txt toggle, AI-crawler policy
(search vs training crawlers), Organization `sameAs`, publisher logo,
`twitter:site`. Parsed everywhere through `parseSeoSettings` (partial blobs
merge over defaults; corrupted rows fall back to defaults).

The AI-crawler policy reaches crawlers as separate per-agent groups in
robots.txt (`aiCrawlerGroups` → `buildRobotsTxt`): blocking AI bots never
touches the `User-agent: *` group, because a crawler obeys only the most
specific group that matches its name. Until 2026-08-06 that function had no
caller at all - the toggles were editable and completely inert.
