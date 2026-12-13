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
// Local preview with made-up data (writes the page; don't commit the result):
//   node scripts/build-stoic-groups.js --sample scripts/stoic-groups-sample.json

const fs = require('fs')
const path = require('path')
const { languageLabel } = require('../netlify/functions/utils/languages')

const ROOT = path.join(__dirname, '..')
const PAGE = path.join(ROOT, 'stoic-groups.html')
const SITE = 'https://www.stoicfellowship.com'
const LISTED_STATUSES = ['Member Stoa', 'New Stoa']

// Corner flap icons, the same symbols as the map markers (star = member,
// sprout = new). White, drawn on the flap's colour. The flap carries a text
// label for screen readers, so colour is never the only signal.
const FLAP_ICONS = {
  member:
    '<svg viewBox="160 150 396 378" aria-hidden="true" focusable="false"><polygon fill="#fff" points="358.3,156.83 407.74,290.27 549.9,296.03 438.31,384.34 476.72,521.35 358.3,442.46 239.81,521.35 278.23,384.34 166.63,296.03 308.8,290.27"/></svg>',
  new:
    '<svg viewBox="5 5 14 14" aria-hidden="true" focusable="false"><path d="M12 18v-7" stroke="#fff" stroke-width="1.8" stroke-linecap="round" fill="none"/><path d="M12 13.2c-3.2 0-5-1.8-5-4.6 3.2 0 5 1.8 5 4.6z" fill="#fff"/><path d="M12 11c0-3 1.9-4.8 5-4.8 0 3-1.9 4.8-5 4.8z" fill="#fff"/></svg>',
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

// Notion's url property accepts any text (see CLAUDE.md), so clean it up and
// drop anything that still isn't a real http(s) address.
function cleanUrl(raw) {
  let s = String(raw || '').trim()
  if (!s) return ''
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, '')
  try {
    const u = new URL(s)
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return ''
    return u.href
  } catch {
    return ''
  }
}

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
  const facts = [s.format, s.frequency ? `Meets ${s.frequency.toLowerCase()}` : '', s.language].filter(Boolean)
  const url = cleanUrl(s.website)

  return `
          <article class="stoa-card${isNew ? ' stoa-card-new' : ''}">
            <span class="stoa-flap ${isNew ? 'stoa-flap-new' : 'stoa-flap-member'}" role="img" aria-label="${isNew ? 'New stoa' : 'Member stoa'}" title="${isNew ? 'New stoa' : 'Member stoa'}">${FLAP_ICONS[isNew ? 'new' : 'member']}</span>
            <h3 class="stoa-name">${esc(s.name)}</h3>
            ${where ? `<p class="stoa-where">${esc(where)}</p>` : ''}
            ${facts.length ? `<p class="stoa-facts">${facts.map(esc).join(' · ')}</p>` : ''}
            ${url ? `<a class="button small stoa-link" href="${esc(url)}" target="_blank" rel="noopener" aria-label="Visit ${esc(s.name)} (opens in a new tab)">Visit Stoa</a>` : ''}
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
    const org = { '@type': 'Organization', name: s.name }
    const url = cleanUrl(s.website)
    if (url) org.url = url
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

  let html = fs.readFileSync(PAGE, 'utf8')
  html = replaceBetween(html, 'DIRECTORY', renderDirectory(stoas))
  html = replaceBetween(html, 'JSONLD', renderJsonLd(stoas))
  fs.writeFileSync(PAGE, html)
  console.log(`stoic-groups: wrote ${stoas.length} stoas to stoic-groups.html`)
}

main().catch((err) => {
  console.error('stoic-groups build failed:', err.message)
  process.exit(1)
})
