#!/usr/bin/env node
// Builds the /stoic-groups directory (stoic-groups.html) from the Notion stoa
// database at deploy time, so search engines see real HTML instead of a page
// filled in by JavaScript.
//
// Who is listed: every row whose Status is "Member Stoa" or "New Stoa".
// "Active Stoa" rows are left off on purpose (they are on the /find map only).
//
// How it works: stoic-groups.html in git is a template. The script replaces
// what sits between the <!-- STOAS:...:START --> and <!-- STOAS:...:END -->
// markers with generated HTML. Everything else on the page is edited by hand.
//
// Runs from the Netlify build command (netlify.toml). Needs NOTION_API_KEY and
// NOTION_STOA_DB_ID in the build environment.
//   - On Netlify, a missing key or a Notion error FAILS the build on purpose:
//     Netlify then keeps the last good deploy live instead of publishing an
//     empty directory.
//   - Locally, with no key, it leaves the page as it is and exits quietly.
//
// It also writes one page per stoa to stoic-groups/<slug>.html (served at
// /stoic-groups/<slug>) from scripts/templates/stoa-page.html, and adds those
// pages to sitemap.xml. The stoic-groups/ folder is generated only, never
// committed (it is in .gitignore). A stoa that drops off the list simply has
// no page on the next deploy; _redirects sends its old address to the hub.
//
// Slugs: Notion's optional "Slug" column wins; otherwise the stoa's name.
// Fill in Slug to keep a stoa's address the same if its name changes.
//
// Local preview with made-up data (rewrites stoic-groups.html, the sitemap and
// the stoic-groups/ folder; don't commit the results):
//   node scripts/build-stoic-groups.js --sample scripts/stoic-groups-sample.json

const fs = require('fs')
const path = require('path')
const { languageLabel } = require('../netlify/functions/utils/languages')
const { cleanUrl } = require('../netlify/functions/utils/clean-url')

const ROOT = path.join(__dirname, '..')
const PAGE = path.join(ROOT, 'stoic-groups.html')
const STOA_TEMPLATE = path.join(__dirname, 'templates', 'stoa-page.html')
const STOA_DIR = path.join(ROOT, 'stoic-groups')
const SITEMAP = path.join(ROOT, 'sitemap.xml')
const SITEMAP_HOST = 'https://stoicfellowship.com' // matches the existing sitemap entries
const NEARBY_MAX = 6
const PHOTO_MAX = 8 // per stoa
const PHOTO_MAX_BYTES = 20 * 1024 * 1024
// On Netlify, serve photos through Netlify's Image CDN so large phone photos
// are resized and compressed automatically. Locally, link the files directly.
const USE_IMAGE_CDN = process.env.NETLIFY === 'true'
const SITE = 'https://www.stoicfellowship.com'
const LISTED_STATUSES = ['Member Stoa', 'New Stoa']

// Status icons: maroon star = member stoa (same as the map marker), teal tea
// leaf = new stoa (the map still uses a sprout). Each carries a text label for screen readers,
// so colour is never the only signal.
const STOA_ICONS = {
  member:
    '<svg width="18" height="18" viewBox="160 150 396 378" aria-hidden="true" focusable="false"><polygon fill="#66023c" points="358.3,156.83 407.74,290.27 549.9,296.03 438.31,384.34 476.72,521.35 358.3,442.46 239.81,521.35 278.23,384.34 166.63,296.03 308.8,290.27"/></svg>',
  new:
    '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 19.5C4 11.5 9.5 4.5 20 4c.4 9.8-6.3 16-15.5 15.5z" fill="#247a78"/><path d="M6 18L15.5 8.5" stroke="#fff" stroke-width="1.3" stroke-linecap="round" fill="none"/><path d="M4.6 19.4L2.8 21.2" stroke="#247a78" stroke-width="1.8" stroke-linecap="round"/></svg>',
  // Previous New Stoa symbol (sprout, matches the map marker). To switch
  // back, use this as `new` above and in the key in stoic-groups.html:
  newSprout:
    '<svg width="18" height="18" viewBox="5 5 14 14" aria-hidden="true" focusable="false"><path d="M12 18v-7" stroke="#247a78" stroke-width="1.8" stroke-linecap="round" fill="none"/><path d="M12 13.2c-3.2 0-5-1.8-5-4.6 3.2 0 5 1.8 5 4.6z" fill="#247a78"/><path d="M12 11c0-3 1.9-4.8 5-4.8 0 3-1.9 4.8-5 4.8z" fill="#247a78"/></svg>',
}

const statusIcon = (isNew) => {
  const label = isNew ? 'New stoa' : 'Member stoa'
  return `<span class="stoa-icon" role="img" aria-label="${label}" title="${label}">${STOA_ICONS[isNew ? 'new' : 'member']}</span>`
}

// ---------- Notion ----------

async function queryNotion(apiKey, databaseId) {
  // Required lazily so --sample works without node_modules installed.
  const { fetchWithRetry } = require('../netlify/functions/utils/notion-fetch')
  const results = []
  let cursor
  do {
    const body = {
      filter: { or: LISTED_STATUSES.map((s) => ({ property: 'Status', status: { equals: s } })) },
      page_size: 100,
    }
    if (cursor) body.start_cursor = cursor
    const res = await fetchWithRetry(`https://api.notion.com/v1/databases/${databaseId}/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })
    if (!res.ok) throw new Error(`Notion query failed (${res.status}): ${await res.text()}`)
    const data = await res.json()
    results.push(...data.results)
    cursor = data.has_more ? data.next_cursor : undefined
  } while (cursor)
  return results
}

const plain = (prop) => (prop?.rich_text || prop?.title || []).map((t) => t.plain_text).join('').trim()

// Like plain() but keeps line breaks, for descriptions.
const plainMultiline = (prop) => (prop?.rich_text || []).map((t) => t.plain_text).join('').trim()

// Founding year from a Number, Date, Select or Text column. '' if none.
function readYear(prop) {
  if (!prop) return ''
  if (typeof prop.number === 'number') return String(Math.trunc(prop.number))
  const raw = prop.date?.start || prop.select?.name || plain(prop) || ''
  const m = String(raw).match(/\b(1[89]\d{2}|20\d{2})\b/)
  return m ? m[1] : ''
}

// Only public fields. Facilitator, Email and IP Address are never read here.
function fromNotion(page) {
  const p = page.properties
  return {
    name: plain(p['Name']),
    status: p['Status']?.status?.name || '',
    location: plain(p['Location']),
    format: p['Stoa Type']?.select?.name || '',
    frequency: p['Meeting Frequency']?.select?.name || '',
    language: languageLabel(plain(p['Language'])),
    website: p['Website']?.url || '',
    reach: readReach(p['Reach']),
    regionServed: plain(p['Region Served']),
    slug: plain(p['Slug']),
    lat: p['Latitude']?.number ?? null,
    lng: p['Longitude']?.number ?? null,
    // Shown on the stoa's own page only, not on the hub cards.
    description: plainMultiline(p['Description']),
    founded: readYear(p['Founding Year'] || p['Founded'] || p['Year Founded']),
    // "Group Photo" (Files & media). Notion's own file links expire after an
    // hour, so the build downloads them (see downloadPhotos).
    photoSources: (p['Group Photo']?.files || [])
      .map((f) => ({ url: f.file?.url || f.external?.url || '', name: f.name || '' }))
      .filter((f) => f.url),
    photoCaption: plain(p['Photo Caption']),
  }
}

// "Reach" in Notion: Local / Regional / Global, set by hand by the board.
// Blank, missing, or any other value counts as Local. Works whether the
// column is a select, status, multi-select or text property.
function readReach(prop) {
  const raw =
    prop?.select?.name || prop?.status?.name || prop?.multi_select?.[0]?.name || plain(prop) || ''
  return normalizeReach(raw)
}

function normalizeReach(raw) {
  const v = String(raw || '').trim().toLowerCase()
  if (v === 'global') return 'Global'
  if (v === 'regional') return 'Regional'
  return 'Local'
}

const isWide = (s) => s.reach === 'Regional' || s.reach === 'Global'

// ---------- Helpers ----------

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

// Mapbox place names look like "Philadelphia, Pennsylvania, United States".
// The last part is the country; the rest is shown on the card.
function splitLocation(location) {
  const parts = String(location || '').split(',').map((s) => s.trim()).filter(Boolean)
  if (!parts.length) return { place: '', country: '' }
  if (parts.length === 1) return { place: '', country: parts[0] }
  const country = parts.pop()
  // Drop postcodes Mapbox sometimes includes ("Austin, Texas 78701").
  const place = parts.map((s) => s.replace(/\s+\d[\d-]*$/, '')).join(', ')
  return { place, country }
}

const slugify = (s) =>
  String(s || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

// Give every stoa a unique slug: Notion "Slug" if set, else its name. On a
// clash the later one (by name) gets its city added, then a number.
function assignSlugs(stoas) {
  const used = new Set()
  for (const s of [...stoas].sort((a, b) => (b.slug ? 1 : 0) - (a.slug ? 1 : 0) || byName(a, b))) {
    let slug = slugify(s.slug || s.name) || 'stoa'
    if (used.has(slug)) {
      const city = slugify(splitLocation(s.location).place.split(',')[0])
      if (city && !used.has(`${slug}-${city}`)) slug = `${slug}-${city}`
    }
    let n = 2
    const base = slug
    while (used.has(slug)) slug = `${base}-${n++}`
    used.add(slug)
    s.slug = slug
  }
}

const stoaPath = (s) => `/stoic-groups/${s.slug}`

// "Spanish - (Español)" -> "Spanish", "French (Français)" -> "French"
const shortLanguage = (label) => String(label || '').replace(/\s*-?\s*\(.*\)\s*$/, '').trim()

// Distance in km between two stoas (for "nearby"); Infinity if unknown.
function distanceKm(a, b) {
  if ([a.lat, a.lng, b.lat, b.lng].some((v) => typeof v !== 'number')) return Infinity
  const rad = (d) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })

// ---------- Rendering ----------

function renderCard(s) {
  const isNew = s.status === 'New Stoa'
  const { place, country } = splitLocation(s.location)
  const based = [place, country].filter(Boolean).join(', ')
  let where
  if (isWide(s)) {
    // e.g. "Regional · serves the Nordic countries" or "Global · based in New York, United States"
    where = `${s.reach} · ${s.regionServed ? `serves ${s.regionServed}` : based ? `based in ${based}` : 'open to all'}`
  } else {
    where = based
  }
  const facts = [s.format, s.frequency && s.frequency !== 'Other' ? `Meets ${s.frequency.toLowerCase()}` : '', s.language].filter(Boolean)

  // The whole card opens the stoa's page on our site: main.css stretches the
  // name's link over the card, so the "button" is only a visual cue and screen
  // readers and keyboards get one link per stoa. The link to the stoa's own
  // website is on its page.
  return `
          <article class="stoa-card${isNew ? ' stoa-card-new' : ''}">
            <h3 class="stoa-name">${statusIcon(isNew)}<a href="${stoaPath(s)}">${esc(s.name)}</a></h3>
            ${where ? `<p class="stoa-where">${esc(where)}</p>` : ''}
            ${facts.length ? `<p class="stoa-facts">${facts.map(esc).join(' · ')}</p>` : ''}
            <span class="button small stoa-link" aria-hidden="true">See Details</span>
          </article>`
}

// Regional and Global stoas go first, in their own group. Every other stoa
// (Local, including local stoas that meet online) is listed by country.
function groupStoas(stoas) {
  const wide = stoas.filter(isWide).sort((a, b) => (a.reach === 'Global' ? 0 : 1) - (b.reach === 'Global' ? 0 : 1) || byName(a, b))
  const byCountry = new Map()
  for (const s of stoas) {
    if (isWide(s)) continue
    const country = splitLocation(s.location).country || 'Location not listed'
    if (!byCountry.has(country)) byCountry.set(country, [])
    byCountry.get(country).push(s)
  }
  const groups = [...byCountry.entries()]
    .sort(([a], [b]) => (a === 'Location not listed') - (b === 'Location not listed') || a.localeCompare(b))
    .map(([title, list]) => ({ title, id: slugify(title), stoas: list.sort(byName) }))
  if (wide.length) groups.unshift({ title: 'Regional and Global Stoas', id: 'regional-global', stoas: wide })
  return groups
}

function renderDirectory(stoas) {
  if (!stoas.length) {
    return `
      <p class="paragraph-center">No stoas are listed right now. See the <a href="/find">map on Find a Stoa</a>.</p>`
  }
  const groups = groupStoas(stoas)
  const members = stoas.filter((s) => s.status === 'Member Stoa').length
  const fresh = stoas.length - members
  const countries = groups.filter((g) => g.id !== 'regional-global' && g.title !== 'Location not listed').length
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

  const summary = [plural(members, 'member stoa', 'member stoas'), fresh ? plural(fresh, 'new stoa', 'new stoas') : '']
    .filter(Boolean)
    .join(' and ')

  const jump = groups.map((g) => `<a href="#${g.id}">${esc(g.title)}</a>`).join('\n          ')

  const sections = groups
    .map(
      (g) => `
      <section class="stoa-group" id="${g.id}">
        <h2>${esc(g.title)}</h2>
        <div class="stoa-grid">${g.stoas.map(renderCard).join('')}
        </div>
      </section>`
    )
    .join('\n')

  return `
      <p class="stoa-summary">${summary}${countries ? ` in ${plural(countries, 'country', 'countries')}` : ''}${groups[0].id === 'regional-global' ? ', plus regional and global stoas open to people from many places' : ''}.</p>
      <nav class="stoa-jump" aria-label="Jump to a section">
          ${jump}
      </nav>
${sections}`
}

function renderJsonLd(stoas) {
  const items = [...stoas].sort(byName).map((s, i) => {
    const { place, country } = splitLocation(s.location)
    const org = { '@type': 'Organization', name: s.name, url: `${SITE}${stoaPath(s)}` }
    const url = cleanUrl(s.website)
    if (/^http/.test(url)) org.sameAs = url
    if (isWide(s) && s.regionServed) org.areaServed = s.regionServed
    if (!isWide(s) && (place || country)) {
      org.address = { '@type': 'PostalAddress' }
      if (place) org.address.addressLocality = place.split(',')[0].trim()
      if (country) org.address.addressCountry = country
    }
    return { '@type': 'ListItem', position: i + 1, item: org }
  })
  const data = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Member stoas of The Stoic Fellowship',
    url: `${SITE}/stoic-groups`,
    numberOfItems: items.length,
    itemListElement: items,
  }
  // Escape "<" so a stoa name can never close the script tag.
  return `
  <script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`
}

// ---------- One page per stoa ----------

function whereLine(s) {
  const { place, country } = splitLocation(s.location)
  const based = [place, country].filter(Boolean).join(', ')
  if (isWide(s)) return s.regionServed ? `Serves ${s.regionServed}` : based ? `Based in ${based}` : ''
  return based
}

// A few plain sentences built from the Notion fields. Only the last one (how
// to get in touch) is shown on the page, since the details list already says
// the rest; the full text is used as the search description when a stoa has
// no description of its own. Membership isn't stated: every
// stoa listed here is a member (or a new stoa).
function aboutText(s) {
  const { place } = splitLocation(s.location)
  const city = place || splitLocation(s.location).country
  const lang = shortLanguage(s.language)
  const out = []

  if (isWide(s)) {
    out.push(`${s.name} is a ${s.reach.toLowerCase()} stoa${s.regionServed ? ` serving ${s.regionServed}` : ''}.`)
  }

  const how =
    s.format === 'Online' ? 'online' : s.format === 'Hybrid' ? 'in person and online' : s.format === 'In person' ? 'in person' : ''
  const often = s.frequency && s.frequency !== 'Other' ? s.frequency.toLowerCase() : ''
  const subject = isWide(s) ? 'It' : s.name
  let line = `${subject} meets`
  if (often) line += ` ${often}`
  if (how) line += ` ${how}`
  if (!isWide(s) && city && s.format !== 'Online') line += ` in ${city}`
  if (lang) line += `${how || often ? ',' : ''} in ${lang}`
  if (line !== `${subject} meets`) out.push(line + '.')

  out.push(
    /^mailto:/.test(cleanUrl(s.website))
      ? (() => {
          const email = esc(cleanUrl(s.website).replace(/^mailto:/, '').split('?')[0])
          return `Contact the stoa facilitator at <a href="mailto:${email}">${email}</a> for meeting times and how to join.`
        })()
      : cleanUrl(s.website)
      ? 'Visit the stoa\'s website for meeting times and how to join.'
      : 'To get in touch, use the form on <a href="/find#join-a-stoa-form">Find a Stoa</a> and we\'ll help you connect.'
  )
  return out
}

function nearbyStoas(s, all) {
  const others = all.filter((o) => o !== s)
  if (isWide(s)) return others.filter(isWide).sort(byName).slice(0, NEARBY_MAX)
  const country = splitLocation(s.location).country
  return others
    .filter((o) => !isWide(o) && country && splitLocation(o.location).country === country)
    .sort((a, b) => distanceKm(s, a) - distanceKm(s, b) || byName(a, b))
    .slice(0, NEARBY_MAX)
}

// "https://www.meetup.com/philly-stoics/?ref=x" -> "meetup.com/philly-stoics"
function shortUrl(url) {
  try {
    const u = new URL(url)
    const short = (u.hostname.replace(/^www\./, '') + u.pathname).replace(/\/+$/, '')
    return short.length > 48 ? short.slice(0, 47) + '…' : short
  } catch {
    return url
  }
}

const LINK_ICON =
  '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M10 14a5 5 0 0 0 7.07 0l3.54-3.54a5 5 0 0 0-7.07-7.07l-1.24 1.24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 10a5 5 0 0 0-7.07 0l-3.54 3.54a5 5 0 0 0 7.07 7.07l1.24-1.24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'

const MAIL_ICON =
  '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 6.5L12 13l8.5-6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'

// The Notion "Website" field holds either a web address or, for a stoa with
// no website, an email address (cleanUrl turns that into mailto:).
function websiteRow(url, name) {
  if (/^mailto:/.test(url)) {
    const email = url.replace(/^mailto:/, '').split('?')[0]
    return `<div class="stoa-website"><dt>Email</dt><dd>${MAIL_ICON}<a href="mailto:${esc(email)}" aria-label="Email ${esc(name)}: ${esc(email)}">${esc(email)}</a></dd></div>`
  }
  return `<div class="stoa-website"><dt>Website</dt><dd>${LINK_ICON}<a href="${esc(url)}" target="_blank" rel="noopener" aria-label="${esc(name)} website: ${esc(shortUrl(url))} (opens in a new tab)">${esc(shortUrl(url))}</a></dd></div>`
}

function renderStoaPage(template, s, all) {
  const isNew = s.status === 'New Stoa'
  const { place, country } = splitLocation(s.location)
  const city = (place.split(',')[0] || country || '').trim()
  const kind = isNew ? 'New stoa' : 'Member stoa'
  const url = cleanUrl(s.website)
  const lang = shortLanguage(s.language)

  const title = isWide(s)
    ? `${s.name}: ${s.reach} Stoic Group`
    : `${s.name}: Stoic Group${city ? ` in ${city}` : ''}`
  const plainAbout = (s.description || aboutText(s).join(' ')).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  const metaDescription = plainAbout.length > 160 ? plainAbout.slice(0, 157).replace(/\s+\S*$/, '') + '…' : plainAbout

  const facts = [
    isNew ? ['Status', kind] : null,
    isWide(s) ? ['Reach', s.reach] : null,
    isWide(s) && s.regionServed ? ['Region', s.regionServed.charAt(0).toUpperCase() + s.regionServed.slice(1)] : null,
    [place, country].some(Boolean) ? [isWide(s) ? 'Based in' : 'Location', [place, country].filter(Boolean).join(', ')] : null,
    s.format ? ['Format', s.format] : null,
    s.frequency && s.frequency !== 'Other' ? ['Meets', s.frequency] : null,
    lang ? ['Language', lang] : null,
    s.founded ? ['Founded', s.founded] : null,
    url ? ['Website', url] : null,
  ].filter(Boolean)

  // The stoa's own description, split into paragraphs on blank lines/newlines.
  const descriptionHtml = (s.description || '')
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => `<p>${esc(t)}</p>`)
    .join('\n          ')

  const nearby = nearbyStoas(s, all)
  const theCountry = /^(United |Netherlands$|Philippines$|Czech Republic$|Dominican Republic$)/.test(country) ? `the ${country}` : country
  const nearbyTitle = isWide(s) ? 'Other regional and global stoas' : `Other stoas in ${theCountry}`
  const breadcrumbGroup = isWide(s)
    ? { label: 'Regional and Global Stoas', href: '/stoic-groups#regional-global' }
    : country
      ? { label: country, href: `/stoic-groups#${slugify(country)}` }
      : null

  const content = `
      <nav class="stoa-breadcrumb" aria-label="Breadcrumb">
        <a href="/stoic-groups">Stoic Groups</a>${breadcrumbGroup ? ` <span aria-hidden="true">›</span> <a href="${breadcrumbGroup.href}">${esc(breadcrumbGroup.label)}</a>` : ''}
      </nav>

      <div class="stoa-profile">${renderPhotos(s)}
        ${descriptionHtml ? `<div class="stoa-description">\n          ${descriptionHtml}\n        </div>` : ''}
        <div class="stoa-about">
          <p>${aboutText(s).slice(-1)[0]}</p>
        </div>
        <dl class="stoa-details">
          ${facts.map(([k, v]) => k === 'Website' ? websiteRow(v, s.name) : `<div><dt>${esc(k)}</dt><dd>${k === 'Status' ? statusIcon(isNew).replace(/ role="img"[^>]*>/, ' aria-hidden="true">') : ''}${esc(v)}</dd></div>`).join('\n          ')}
        </dl>
        ${url ? `<p class="stoa-help">Can't reach them? <a href="/find#join-a-stoa-form">Let us know</a> and we'll help you connect.</p>` : ''}
      </div>
${
  nearby.length
    ? `
      <section class="stoa-group stoa-nearby">
        <h2>${esc(nearbyTitle)}</h2>
        <div class="stoa-grid">${nearby.map(renderCard).join('')}
        </div>
      </section>`
    : ''
}`

  const org = { '@type': 'Organization', name: s.name, url: `${SITE}${stoaPath(s)}` }
  if (/^http/.test(url)) org.sameAs = url
  if (isWide(s) && s.regionServed) org.areaServed = s.regionServed
  if (!isWide(s) && (place || country)) {
    org.address = { '@type': 'PostalAddress' }
    if (city) org.address.addressLocality = city
    if (country) org.address.addressCountry = country
  }
  if (s.photos?.length) org.image = s.photos.map((p) => `${SITE}${p.path}`)
  if (!isNew) org.memberOf = { '@type': 'Organization', name: 'The Stoic Fellowship', url: SITE }
  const crumbs = [{ name: 'Stoic Groups', item: `${SITE}/stoic-groups` }]
  if (breadcrumbGroup) crumbs.push({ name: breadcrumbGroup.label, item: `${SITE}${breadcrumbGroup.href}` })
  crumbs.push({ name: s.name, item: `${SITE}${stoaPath(s)}` })
  const ld = [
    { '@context': 'https://schema.org', ...org },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })),
    },
  ]
  const jsonLd = `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`

  const fill = {
    TITLE: esc(`${title} | The Stoic Fellowship`),
    META_DESCRIPTION: esc(metaDescription),
    CANONICAL: `${SITE}${stoaPath(s)}`,
    JSONLD: jsonLd,
    NAME: esc(s.name),
    SUBTITLE: esc(whereLine(s) || kind),
    CONTENT: content,
  }
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (m, key) => (key in fill ? fill[key] : m))
}

// ---------- Group photos ----------

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif' }

function extFor(contentType, nameOrUrl) {
  const t = String(contentType || '').split(';')[0].trim().toLowerCase()
  if (IMAGE_TYPES[t]) return IMAGE_TYPES[t]
  const m = String(nameOrUrl || '').toLowerCase().split('?')[0].match(/\.(jpe?g|png|webp|gif|avif)$/)
  return m ? (m[1] === 'jpeg' ? '.jpg' : `.${m[1]}`) : ''
}

async function getFetch() {
  if (typeof fetch === 'function') return fetch
  return require('node-fetch')
}

// Copies each stoa's Group Photo files into stoic-groups/photos/ and sets
// s.photos = [{ src, alt }]. A photo that can't be fetched is skipped with a
// warning; it never fails the build. Because stoic-groups/ is rebuilt from
// scratch on every deploy, a stoa that is no longer listed loses its photos
// automatically.
async function downloadPhotos(stoas) {
  const dir = path.join(STOA_DIR, 'photos')
  fs.mkdirSync(dir, { recursive: true })
  const doFetch = await getFetch()
  let count = 0
  for (const s of stoas) {
    s.photos = []
    const sources = (s.photoSources || []).slice(0, PHOTO_MAX)
    for (let i = 0; i < sources.length; i++) {
      const src = sources[i]
      try {
        let buf, type
        if (/^https?:\/\//i.test(src.url)) {
          const res = await doFetch(src.url)
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          type = res.headers.get('content-type')
          buf = Buffer.from(await res.arrayBuffer())
        } else {
          // Sample data only: a path relative to the repo root.
          buf = fs.readFileSync(path.join(ROOT, src.url))
        }
        const ext = extFor(type, src.name || src.url)
        if (!ext) throw new Error('not an image file')
        if (buf.length > PHOTO_MAX_BYTES) throw new Error('larger than 20 MB')
        const file = `${s.slug}-${i + 1}${ext}`
        fs.writeFileSync(path.join(dir, file), buf)
        const n = sources.length > 1 ? ` (photo ${i + 1} of ${sources.length})` : ''
        s.photos.push({ path: `/stoic-groups/photos/${file}`, alt: (s.photoCaption || `${s.name} group photo`) + n })
        count++
      } catch (err) {
        console.warn(`stoic-groups: skipped photo ${i + 1} for ${s.name}: ${err.message}`)
      }
    }
  }
  return count
}

const photoUrl = (p, w) => (USE_IMAGE_CDN ? `/.netlify/images?url=${encodeURIComponent(p)}&w=${w}&q=80` : p)

function photoImg(photo, eager) {
  return `<img src="${esc(photoUrl(photo.path, 1200))}" srcset="${esc(photoUrl(photo.path, 700))} 700w, ${esc(photoUrl(photo.path, 1200))} 1200w, ${esc(photoUrl(photo.path, 1800))} 1800w" sizes="(max-width: 840px) 100vw, 780px" alt="${esc(photo.alt)}"${eager ? '' : ' loading="lazy"'} decoding="async" />`
}

// One photo: a plain figure. Several: a swipeable carousel (CSS scroll-snap,
// works without JavaScript) with previous/next buttons and a counter. No
// autoplay.
function renderPhotos(s) {
  const photos = s.photos || []
  if (!photos.length) return ''
  const caption = s.photoCaption ? `\n          <figcaption>${esc(s.photoCaption)}</figcaption>` : ''
  if (photos.length === 1) {
    return `
        <figure class="stoa-photo">
          ${photoImg(photos[0], true)}${caption}
        </figure>`
  }
  const slides = photos
    .map(
      (p, i) => `
            <li class="stoa-slide" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${photos.length}">
              ${photoImg(p, i === 0)}
            </li>`
    )
    .join('')
  return `
        <figure class="stoa-photo stoa-carousel" role="region" aria-roledescription="carousel" aria-label="Photos of ${esc(s.name)}">
          <ul class="stoa-slides" tabindex="0">${slides}
          </ul>
          <div class="stoa-carousel-controls">
            <button type="button" class="stoa-prev" aria-label="Previous photo">&#8249;</button>
            <span class="stoa-count" aria-live="polite">1 / ${photos.length}</span>
            <button type="button" class="stoa-next" aria-label="Next photo">&#8250;</button>
          </div>${caption}
        </figure>
        <script>
          (function () {
            var c = document.currentScript.previousElementSibling
            var list = c.querySelector('.stoa-slides')
            var count = c.querySelector('.stoa-count')
            var n = list.children.length
            function current() { return Math.round(list.scrollLeft / list.clientWidth) }
            function go(i) { list.scrollTo({ left: ((i + n) % n) * list.clientWidth, behavior: 'smooth' }) }
            c.querySelector('.stoa-prev').addEventListener('click', function () { go(current() - 1) })
            c.querySelector('.stoa-next').addEventListener('click', function () { go(current() + 1) })
            list.addEventListener('keydown', function (e) {
              if (e.key === 'ArrowLeft') { e.preventDefault(); go(current() - 1) }
              if (e.key === 'ArrowRight') { e.preventDefault(); go(current() + 1) }
            })
            list.addEventListener('scroll', function () { count.textContent = (current() + 1) + ' / ' + n }, { passive: true })
          })()
        </script>`
}

async function writeStoaPages(stoas) {
  const template = fs.readFileSync(STOA_TEMPLATE, 'utf8')
  fs.rmSync(STOA_DIR, { recursive: true, force: true })
  fs.mkdirSync(STOA_DIR, { recursive: true })
  const photoCount = await downloadPhotos(stoas)
  if (photoCount) console.log(`stoic-groups: copied ${photoCount} group photos`)
  for (const s of stoas) {
    fs.writeFileSync(path.join(STOA_DIR, `${s.slug}.html`), renderStoaPage(template, s, stoas))
  }
}

function updateSitemap(stoas) {
  const start = '<!-- STOAS:SITEMAP:START -->'
  const end = '<!-- STOAS:SITEMAP:END -->'
  let xml = fs.readFileSync(SITEMAP, 'utf8')
  const entries = [...stoas]
    .sort(byName)
    .map((s) => `    <url>\n        <loc>${SITEMAP_HOST}${stoaPath(s)}</loc>\n    </url>`)
    .join('\n\n')
  const block = `${start}\n${entries}\n    ${end}`
  if (xml.includes(start) && xml.includes(end)) {
    xml = xml.slice(0, xml.indexOf(start)) + block + xml.slice(xml.indexOf(end) + end.length)
  } else {
    xml = xml.replace('</urlset>', `    ${block}\n\n</urlset>`)
  }
  fs.writeFileSync(SITEMAP, xml)
}

function replaceBetween(html, name, content) {
  const start = `<!-- STOAS:${name}:START -->`
  const end = `<!-- STOAS:${name}:END -->`
  const i = html.indexOf(start)
  const j = html.indexOf(end)
  if (i < 0 || j < i) throw new Error(`stoic-groups.html is missing the ${start} / ${end} markers`)
  return html.slice(0, i + start.length) + content + '\n  ' + html.slice(j)
}

// ---------- Main ----------

async function main() {
  const sampleIdx = process.argv.indexOf('--sample')
  let stoas

  if (sampleIdx > -1) {
    const file = process.argv[sampleIdx + 1]
    stoas = JSON.parse(fs.readFileSync(file, 'utf8')).map((s) => ({
      ...s,
      language: languageLabel(s.language || ''),
      reach: normalizeReach(s.reach),
    }))
    console.log(`stoic-groups: using sample data from ${file}`)
  } else {
    const { NOTION_API_KEY, NOTION_STOA_DB_ID, NETLIFY } = process.env
    if (!NOTION_API_KEY || !NOTION_STOA_DB_ID) {
      if (NETLIFY === 'true') {
        throw new Error('NOTION_API_KEY / NOTION_STOA_DB_ID are not available to the build. In Netlify, give them the "Builds" scope.')
      }
      console.log('stoic-groups: no Notion credentials here, leaving stoic-groups.html unchanged.')
      return
    }
    const pages = await queryNotion(NOTION_API_KEY, NOTION_STOA_DB_ID)
    stoas = pages.map(fromNotion)
  }

  stoas = stoas.filter((s) => s.name && LISTED_STATUSES.includes(s.status))
  assignSlugs(stoas)

  let html = fs.readFileSync(PAGE, 'utf8')
  html = replaceBetween(html, 'DIRECTORY', renderDirectory(stoas))
  html = replaceBetween(html, 'JSONLD', renderJsonLd(stoas))
  fs.writeFileSync(PAGE, html)
  await writeStoaPages(stoas)
  updateSitemap(stoas)
  console.log(`stoic-groups: wrote ${stoas.length} stoas to stoic-groups.html, ${stoas.length} stoa pages, and the sitemap`)
}

main().catch((err) => {
  console.error('stoic-groups build failed:', err.message)
  process.exit(1)
})
