# TSF Website — Claude Notes

## Project Overview

Static HTML/CSS/JS site for The Stoic Fellowship. No build step — edit files directly and they deploy as-is (two exceptions, both generated at build time: the `/stoic-groups` directory, from Notion, and the `/library` of Stoic texts; see below). Published from the repo root via Netlify.

## Deployment

- Hosted on **Netlify**, published from repo root (see `netlify.toml`)
- Routing is controlled by **`_redirects`** — check there first if a URL isn't resolving
- Netlify Functions live in `netlify/functions/` and are bundled with esbuild
- The official address is **`https://stoicfellowship.com`**, without `www`. Use it in canonical tags, the sitemap and copied links. Every new page needs a `<link rel="canonical">`. The www-to-root redirect belongs in Cloudflare, not `_redirects`
- Response headers are set in **`_headers`** (currently only the framing policy for `/embed/*`)

### Embeddable map

`embed/map.html` is a standalone, chrome-free version of the Stoa map for `<iframe>` embedding in third-party pages (currently the Mighty Networks community at `social.stoicfellowship.com`). Because it's served from our own origin, `assets/js/map.js` keeps calling `/.netlify/functions/*` same-origin — no CORS config and no credentials leave the site.

- It reuses `assets/js/map.js` unchanged; the Mapbox popup/marker CSS is duplicated inline so the embed doesn't pull in all of `main.css`. **If you change the "Mapbox Styling" section of `assets/css/main.css`, mirror it there.**
- Framing is restricted by `frame-ancestors` in `_headers`. To allow a new host, add its origin there. Don't add `X-Frame-Options` — its `ALLOW-FROM` directive is dead and some browsers treat it as `DENY`.
- Height is controlled by the embedding page's `<iframe>`, not by us — the page fills 100% of whatever frame it's given. **Mighty Networks strips the `style` height**, so the working snippet uses the `height` attribute:
  ```html
  <iframe src="https://stoicfellowship.com/embed/map"
          width="100%" height="420" style="border:0; display:block;"
          loading="lazy" title="Map of Stoic communities"></iframe>
  ```
- Initial framing comes from `DEFAULT_VIEW` in `assets/js/map.js`, overridable by `window.TSF_MAP_VIEW` (the embed sets a wider view for its short frame) and then by `?zoom=` / `?center=lng,lat` on the URL. The query params let the embed be re-framed from the iframe `src` without a deploy.
- **Bump the `?v=` on the `map.js` script tag in `embed/map.html` whenever you change `map.js`.** HTML is served `max-age=0` but JS is served `max-age=14400` (4h), so otherwise the fresh page runs a stale script — which looks exactly like "the deploy didn't work."

### Stoic Groups directory (`/stoic-groups`)

The Netlify build command runs `scripts/build-stoic-groups.js`, which queries the Notion stoa DB for **Status = Member Stoa or New Stoa** (Active Stoas are left off on purpose) and:
- fills in `stoic-groups.html` between its `<!-- STOAS:...:START/END -->` markers (cards grouped by country; Notion `Reach` = Regional/Global go in a group at the top; blank Reach = Local);
- writes one page per stoa to `stoic-groups/<slug>.html` from `scripts/templates/stoa-page.html` (served at `/stoic-groups/<slug>`; folder is generated only and gitignored). Slug = Notion `Slug` column if set, else the stoa's name;
- adds those pages to `sitemap.xml`.
- Then `scripts/` is deleted from the build output so it isn't published.
- Needs `NOTION_API_KEY` and `NOTION_STOA_DB_ID` available to **Builds** in Netlify. A Notion error fails the build on purpose, so the last good deploy stays live.
- Notion changes show up on the next deploy. `netlify/functions/nightly-rebuild.js` (scheduled `@daily` in `netlify.toml`) triggers one via the `BUILD_HOOK_URL` env var.
- `stoic-groups.html` and `scripts/templates/stoa-page.html` load `main.css?v=<date>`: bump that date when you change their styles, or browsers may show the new page with a cached old stylesheet. Inline icons also carry width/height so a stale stylesheet can't blow them up.
- `_redirects` sends `/stoic-groups/:slug` for stoas no longer listed to the hub (not forced, so existing pages win). Keep `:slug`, not `*`: a `*` also matches the hub itself, so Netlify skips the rule as a loop and serves a 404.
- Only public fields are read (never Facilitator, Email, IP). `Description` and `Founding Year` show on the stoa pages only, not on the hub cards.
- Group photos: Notion `Group Photo` (Files & media, up to 8) are downloaded during the build into `stoic-groups/photos/` (Notion file links expire after an hour) and served through Netlify's Image CDN (`/.netlify/images`) for resizing. One photo = a figure; several = a scroll-snap carousel. Optional `Photo Caption` text column = alt text + caption. A photo that fails to download is skipped, never fails the build. Photos vanish automatically when a stoa leaves the list, since the folder is rebuilt each deploy.
- Local preview with made-up data: `node scripts/build-stoic-groups.js --sample scripts/stoic-groups-sample.json` (rewrites `stoic-groups.html` and `sitemap.xml`; don't commit those results).

### Library of Stoic texts (`/library`)

Copyright-free translations with numbered sections, side-by-side comparison, and a link and citation for every section. Also generated at build time: `scripts/build-library.js` writes the whole `library/` folder (gitignored) and, on Netlify, adds its pages to `sitemap.xml`.
- Preview locally: `node scripts/build-library.js` (no credentials needed).
- **To change words or add texts, edit `scripts/library/`, never `library/`.** `library.json` = philosophers (`authors`), bios, works, translations (first in the list is the one shown by default), related passages, "About these texts", and an optional `quote` shown on the philosopher's page. `texts/<work>.json` = the texts, one list of sections per translation. A chapter listed in `books` but missing from `chapters` shows as "Coming soon". `books` holds chapter titles, or just the number of chapters where they have none; `titles` does the same for works without books (letters, lectures). `title` is a longer name for pages and menus ("Lives of the Eminent Philosophers (Book 7)"), while `name` stays in citations. `parts` groups a work's chapters under headings that open and close, each starting at chapter `from`.
- `"continuous": true` in `library.json` marks works cited by book and section alone (Cicero, Diogenes Laertius). Their sections run through the whole book, and a chapter's id is the number of its first section: chapter `1.15` with three sections is On Duties 1.15–17, at `/library/on-duties/1/15`. Only some books need be present (Lives has Book 7 alone).
- All translations of a chapter must have the same number of sections (the Greek or Latin numbering); the build fails if they don't. An empty section (`""`) is a number missing from the original. The Meditations are one page per book, with the chapters as sections. Musonius has no standard section numbers (see "About these texts" on his page).
- Addresses: `/library/<author>`, `/library/<work>`, `/library/discourses/<book>/<chapter>#<section>`, `/library/enchiridion/<chapter>#<section>` (the other works follow the same two patterns). **These get cited: never change them without a 301.**
- The front page (`/library`) is an ordinary page: `page-title`, then a card per philosopher, with no `library.css`. Every card has the same "Life and Works" button to the philosopher's page; works without text are listed as "Coming soon". Four philosophers sit four to a row; with five or six, the cards and the reader's menu both switch to three to a row. Cicero and Diogenes Laertius weren't Stoics; only the works and books about Stoic ideas are included (Mike's choice). Call them philosophers, not authors, on the page (Epictetus didn't write his books down); `authors` in the code and data is only an internal name. Every page below it is the reader, with its own layout.
- Page styles are in `assets/css/library.css` (scoped to `.lib`), behavior in `assets/js/library.js`. Bump `VERSION` in the build script when either changes (cached 4h).
- Texts come from Wikisource (proofread pages; Farquharson's 1944 Meditations is also from there: no US copyright registration or renewal found), stoics.com (Basore's 1928–1935 Loeb translation of Seneca's essays, corrected against scans of volumes 1 and 3; US copyright not renewed), Standard Ebooks (Stewart's older one), Project Gutenberg (Yonge's 1877 Tusculan Disputations and On the Nature of the Gods with his notes), Perseus (Greek and Latin, Miller's On Duties and Hicks's Diogenes, CC BY-SA 4.0: keep the credit), LacusCurtius (Rackham's On Ends, second edition 1931, and On the Nature of the Gods, corrected against scans), Loeb scans (Rackham's Stoic Paradoxes and On Fate; King's 1927 Tusculan Disputations; US copyright of the 1931, 1933 and 1942 volumes not renewed), the 1807 Carter scan (her Discourses are Wikisource's 1759 text with the 1807 changes put in), and Lutz's 1947 Musonius (US copyright not renewed; use only the 1947 text, not Yale's 2020 edition). Don't call a translation "newest"; newer copyrighted ones exist. Arabic numerals only.

## Forms & Backend

Forms are handled by Netlify serverless functions (`netlify/functions/`). They submit data to **Notion** databases via the Notion API. Env vars required:
- `NOTION_API_KEY`
- Per-form database IDs (e.g. `NOTION_CONTACT_DB_ID`)

The map uses **Mapbox** — the token is served via `netlify/functions/get-mapbox-token.js` rather than hardcoded in the frontend.

### Notion write notes

- All `submit-*` functions write to Notion as the **primary (and only) store**. The Supabase mirror was removed (2026-07-26); Supabase env-var cleanup in Netlify and the historical data export are being handled separately by the maintainer.
- Notion queries go through `fetchWithRetry` (`netlify/functions/utils/notion-fetch.js`), which retries 429/529 with `Retry-After` backoff.
- **Notion's `url` property accepts arbitrary text** — it does NOT reject malformed URIs (bare domains, free text). Confirmed against live data. So don't assume a bad URL value is what's failing a submission.

### Stoa registration form (`/register`)

- Page is `register.html` (renamed from `membership.html` 2026-09-28; `_redirects` 301s `/membership` → `/register`). Front end: `assets/js/stoa-handler.js` → `netlify/functions/submit-stoa.js` → Notion stoa DB (`NOTION_STOA_DB_ID`).
- Visitors choose **Map Listing Only** or **Member Stoa**. Member stoas must open the Terms popup (content fetched live from the `id="terms-content"` section of `/terms-and-conditions`; keep that id) and tick agreement before Submit enables; the function also rejects a Member Stoa submission without `terms_accepted: true`.
- Notion properties written for this: `Registration Type` (select), `Terms Accepted` (checkbox), `Terms Accepted At` (date). **Every property the function writes must exist in the Notion DB, or Notion rejects the whole submission** — add columns in Notion before deploying code that writes new ones.
- `Registration Type` does not set `Status`; the board still sets `Status` (Member Stoa / New Stoa / Active Stoa) by hand, and that's what the map reads. New Stoa (added 2026-12-13) is for a stoa that has registered but isn't a member yet; the map shows it with a teal ring and a pulsing halo, and moving it on to Member Stoa (usually after a few meetings and a co-facilitator) is the board's judgment, not a rule.
- `stoa-handler.js` is loaded with a `?v=` query — bump it when changing the script (JS is cached 4h).

### Open issue: volunteer form submission failures

Some volunteer applications were reported failing / not appearing in Notion (all roles post through the same `apply.html` → `submit-volunteer.js`, so this is value-dependent, not role-specific). Root cause is **not yet identified** — an early URL-validation theory was ruled out (see note above). Investigation deferred until the volunteer pages are unhidden. Fastest diagnostic: the `Notion error: …` line in the Netlify function logs for a failed `submit-volunteer` invocation gives Notion's exact validation message.

## File & Folder Structure (reorganized 2026-11-20)

**`/assets/` is website machinery only** — CSS, JS, fonts, JSON, Sass, volunteer `roles/`. Nothing a visitor downloads goes here.

**`/images/`** — images displayed on pages, by subject (board, authors, icons, logo, stoas, badges…).

**`/resources/`** — everything a visitor reads or takes away:

```
resources/
├── books-and-articles.html  practice.html  facilitators.html  organizations.html   (Resources menu pages)
├── stoicism-101.html  stoicism-101.mp3                              (newcomer summary + audio)
├── 24-stoic-spiritual-exercises.pdf
├── on-stoic-living/   on-stoic-living.pdf, on-stoic-living.epub   (the full book; stable names, no year or "proof" in them, so links never change when a new export replaces the file)
└── kit/                                  ← Stoa Facilitator Kit
    ├── handouts/    stoicism-101.pdf, co-facilitator-role-card.pdf  (things a facilitator prints and gives someone)
    ├── templates/   flyer-template-letter.pptx, flyer-template-A4.pptx
    └── guides/
        ├── <slug>/                       one folder per standalone guide
        └── on-stoic-living/NN-<slug>/    the OSL series, NN = 01–12
```

**Guide file naming** — every file repeats the guide's folder name (downloads lose their folder), plus a fixed suffix:

| Suffix | Document |
|---|---|
| `-guide.pdf` | facilitator meeting guide (the current one-page PDFs live here until replaced; OSL guides are a folded booklet: print double-sided, flip on the short edge) |
| `-guide.docx` | editable Word version of the meeting guide (OSL guides) |
| `-xguide.html` | prep / expanded guide, as a web page (OSL and The First Year); `-xguide.pdf` is its print copy |
| `-primer.html` | member read-ahead, as a web page with a Copy text button (every guide except book clubs); `-primer.pdf` is its print copy |
| `-card.pdf` | table card (QR code → primer) |

e.g. `guides/anger/anger-primer.pdf`, `guides/on-stoic-living/01-when-your-mind-jumps-to-conclusions/01-when-your-mind-jumps-to-conclusions-guide.pdf`.

Rules:
- Only true series get a subfolder and number prefixes (OSL, and a book's chapter guides). Standalone guides keep plain names; plan order (First Year, Topics) lives on the page, not in file names.
- No month names in file names. No bundle PDFs for now; each guide folder outside the book clubs has one `-all.zip` of its print files (guide PDF + Word, xguide, primer, card) plus a README. Rebuild the zip whenever one of those files changes.
- Lowercase, hyphens, no spaces in new file names.
- **Primer URLs are permanent** — table-card QR codes point at them (through the short links below). Never rename a published file without a 301 in `_redirects`.
- **Table-card QR codes use short links**, e.g. `/primer/osl-01`, defined in `_redirects` as 301s to the primer page (OSL: `/primer/osl-NN` → `-primer.html`). These are printed and permanent too: never change or remove one.
- **Outside readings can use short links** (`/reading/<slug>`, 302s in `_redirects`), so a printed QR code survives a moved article: change the address in `_redirects`, not the guide.

**Facilitator pages (reorganized 2026-12-24)** — each page has one job:
- **Menus** are in `assets/js/headerFooter.js` and its twin `headerFooterChild.js`: change both. `/resources` (`resources/index.html`) is the landing page for the Resources menu, with one card for each menu item in the same order: Facilitator Resources first (our main audience), then Stoicism 101, Library, Books & Articles (`/resources/books-and-articles`), Exercises & Courses (`/resources/practice`). Stoic Organizations is under About but keeps its address. The podcast is about running a stoa, so it's on Facilitator Resources, not in the menu.
- The front page has three doors: Find, Start and Run a Stoa. Registering is not a door and not in the menu (Mike, 2026-12-25: people who only want a listing aren't the audience). `/register` is linked from `/run`, `/start` (top and step 3), `/get-the-word-out`, and under the map key on `/find`.
- `/run` is how to lead a meeting. It points to Meeting Guides and Facilitator Resources.
- `/resources/facilitators` has four cards (Meeting Guides, Roundtable, Podcast, Interviews) and a short list of how-to and event guides.
- `/meeting-guides` is the hub for what to run: `/first-year` (The First Year, new stoas), `/on-stoic-living` (established stoas), `#choose` (Meeting Topics: every guide by topic, with keyword search, on the same page) and `/book-clubs`.
- Meeting Topics search (`assets/js/guide-search.js`) matches a guide's title, question, reading, group, and the `data-keywords` on its tile. Give every new guide tile everyday keywords.
- A topic card links to matching book club meetings in a small `.sc-books` line (a book icon and short titles) beside “After: send a short recap…”. The full title and chapter go in each link’s `title` and `aria-label`. When a topic comes up in a book club but has no guide here, write one with its own short reading; don’t copy the chapter guide.
- `/book-clubs` has a page per book (`/book-clubs/<book>`) with a reading schedule. Chapter guides are in `resources/kit/guides/<book>-book/NN-<slug>/` (*What Is Stoicism?*, *Breakfast with Seneca*, *How to Be a Stoic*, and *Stoicism For Dummies*, where one guide can cover several chapters). When a chapter guide is added, change its row in the schedule from the related guide to the chapter guide.
- **Plan this meeting** (2026-12-25): on `/meeting-guides`, `/first-year`, `/on-stoic-living` and the book club pages, `assets/js/plan-meeting.js` swaps a card for a dated to-do list (post two weeks before, reminder by the day before, recap within three days) with messages to copy and a calendar file. It reads everything from the card, so a new card needs its usual Meeting materials panel plus `data-primer="<short name>"` on the `<article>` (the `/primer/` link in `_redirects`). Without JS the Meeting materials panel shows instead. Book club cards need no `data-primer`: with no primer, expanded guide or table card, their steps are shorter, and they have no zip or worksheet. Mike chose simplicity: no week-before message and no mid-month check-in.
- `assets/js/copy-text.js` copies blurbs with real bold, italics and bullets, plus plain text. Bump the `?v=` on it, `plan-meeting.js` and `main.css` in the pages that use them when you change one.
- Each meeting's zip has a matching Word worksheet, made by `worksheet.py` in the Facilitator Kit (`1 - Meeting Guides/On Stoic Living Pilot/_build-months`). Keep its wording the same as `plan-meeting.js`. After editing a card's blurb, question or practice, rerun it with `--site`.
- Topic Ideas (`/topics`) is retired; its meeting formats are on `/run#formats`.
- The First Year and On Stoic Living guide cards are copies of the cards on `/meeting-guides`. Change a guide's card in both places.
- `/first-year#year-two` stays as a pointer, and `/first-year#tsp-…` links forward to `/on-stoic-living#tsp-…`.

**Card icons are links.** On any card with an icon and a button, wrap the icon in `<a class="icon-link" tabindex="-1" aria-hidden="true">` with the same `href` (and `target`) as the button.

**`/service`** (`service.html`, graphics in `images/service/`) is the history of the Month of Service, which is on hold until someone leads it. **Keep this address:** John Sellars's *Stoicism Is Not What You Think* links to it in print. Don't name a stoa in its stories until that stoa agrees, and use only confirmed counts. The page it replaced is in `/archive/service/`.

**`/archive/`** — retired pages and files; `noindex` via `_headers`, disallowed in `robots.txt`. Retired URLs 301 to the closest live page.

**Not published:** `CLAUDE.md`, `README.md`, `future.md` are stripped by the Netlify build command (see `netlify.toml`).

## Fonts and Text Sizes

Two fonts, chosen by Mike in 2026-12, self-hosted in `assets/fonts/`: **Lora** for headings of 24px and up, **Public Sans** for everything else (body, menu, buttons, labels, card titles). **Color:** Lora headings are maroon (`--color-heading`, #66023c); headings and card titles in Public Sans stay dark, because bold maroon at that size means a link. The home page headline over the photo is white. Dosis is only for the THE STOIC FELLOWSHIP wordmark and tagline in the header. Don't add other fonts.

Sizes come from the seven `--text-*` variables at the top of `assets/css/main.css` (13, 15, 17, 20, 24, 32, 44px). Use those and `--font-heading` / `--font-body` instead of new values. **Body text is one size, 17px (`--text-body`), on every page**: page intros, steps, bullets, card text, pink notes, templates and tables. 20px is for small headings, card titles and a true subtitle (`.page-subtitle`: one short italic line under the title, such as a book's author; never an opening paragraph), 15px for facts (place, schedule), filters and buttons, 13px for small capitals, captions and hints. Exceptions: the home page hero and the `/library` reader. Only small capitals get letter-spacing. `embed/map.html` keeps its own copy of the map popup sizes.

## Page Layout: Cards, Widths and Line Breaks

One look for every page. Use these pieces instead of new ones; the variables are at the top of `assets/css/main.css`.

**Order of a page:** `page-title` header with its centered intro, then sections. Each section after the first starts with `<header class="special container no-lines section-title"><h2>` and, if it needs one, a one or two sentence `<p class="paragraph-center">` right after it.

**White means one thing: an item to open, or a form.** Never put a white box around a group of cards or around text; those sit on the page background inside `<section class="page-block">`. All cards share one style (white, 4px maroon top edge, 12px corners, 20px gaps):

- `cards cards-2/3/4` with `<section class="card">`: icon, title, a sentence or two, a button.
- `step-cards` (plus `-two`, `-three`, `-five`, `-six`) with `<a class="step-card">`: short links without an icon; the whole card is the link.
- `guide-tile`, `stoa-card`, `author-card`, `team-card`, `resources-band` (a single wide item).
- `roadmap-next`: the tinted "what next" note at the end of a page.

**Widths**, all centered:

- `--width-content` (1200px, 960px on small laptops): everything unless listed below. Numbered steps (`num-step`) fill it with three columns: number, title, text. The markup is `num-step-num`, `num-step-head`, `num-step-body`.
- `--width-intro` (920px): centered intros, in lines of equal length.
- `--width-panel` (850px): **every form**: `wrapper style3 container special panel`. Labels are on the left, close to their own field.
- `--width-text` (680px): pages that are only text (`text-page`, `paragraph-center`, primers).

**Buttons** come in two sizes, set once in the "Button" block of `main.css`: `.button` (44px high, 15px text) and `.button small` (36px high, 13px text). The space around the words looks equal on every side, and a button is only as wide as its words, on phones too. Filled maroon with white text is the main action; `small` and `alt` are outlined maroon, for a lesser action or one repeated many times on a page. The one exception is "Choose Your Path" on the home page photo: see-through with a white border. Don't give a page its own button colors, padding, height or width.

**Line breaks:** headings and centered text use `text-wrap: balance`, other text `text-wrap: pretty`, and `main.js` ties together the last two words in cards, so no word is left alone on a last line. Don't fix line breaks with `<br>`. A book's title is in italics inside a sentence but not when it is the title of a page or card. The home page headline is the only text that grows with the window.

## Key Files

- `assets/js/headerFooter.js` / `headerFooterChild.js` — injects the shared nav and footer into every page
- `assets/json/team.json` — team member data loaded dynamically
- `assets/json/volunteer-opportunities.json` — volunteer role data

## Spanish Pages

The only live Spanish page is `/es/recursos-estoicos.html` (linked from `/resources/books-and-articles`). If updating that page, check the Spanish one too. The other Spanish pages were retired to `/archive/es/` in 2026-12 and redirect to their English counterparts.

---

## Temporarily Hidden: Volunteer Pages

The volunteer section has been hidden (not deleted) as of 2026-05-16. All code is intact and can be restored by reverting these changes:

1. **`_redirects`** — remove the three redirect lines at the top of the file:
   ```
   /volunteer  /  302
   /volunteer/apply  /  302
   /volunteer/role  /  302
   ```

2. **`assets/js/headerFooter.js`** and **`assets/js/headerFooterChild.js`** — uncomment the "Volunteer" nav item in each file.

3. **`team.html`** — uncomment the "Have skills you want to contribute?" paragraph block (around line 62) and the two "Join the Team" button blocks (lines ~58 and ~74).

4. **`service/index.html`** — uncomment the "Sign up to volunteer with us" section (around line 249).

5. **`netlify.toml`** — remove the `command = "rm -f volunteer.html volunteer/apply.html volunteer/role.html"` line from the `[build]` section. This command strips the volunteer pages from the deploy artifact so they aren't reachable directly (the `_redirects` rules only cover the extensionless pretty paths). The files remain in git; they're only deleted from each build's output.

The volunteer pages themselves (`volunteer.html`, `volunteer/apply.html`, `volunteer/role.html`) and all supporting files (`assets/js/load-volunteers.js`, `netlify/functions/submit-volunteer.js`, etc.) were not modified.

## Links to ancient readings

Mike verified the reading links in the *On Stoic Living* weekly lessons (`../Stoic Living 2027/Week *.md`). For any link to an ancient passage on the site, in a web card, or in a meeting guide:

1. **If an On Stoic Living lesson already links that passage, copy its URL exactly** (fragments and text highlights included). Don't rebuild or shorten it.
2. **Otherwise follow the lessons' link rules** (`Stoic Living 2027/Admin/Curriculum Design Notes.md`): The Stoic Library for Seneca's *Letters* and Musonius; otherwise StoicSource with a section link (e.g. `stoicsource.com/epictetus/enchiridion/5/`). Not classics.mit.edu or Wikisource for meeting readings. Tell Mike which links are new and unverified.
3. Name the work and section, not the translator.
