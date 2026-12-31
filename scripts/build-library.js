// Builds the library of Stoic texts at /library.
//
// Runs in the Netlify build (see netlify.toml), or by hand to preview:
//   node scripts/build-library.js
//
// Reads  scripts/library/library.json        philosophers ("authors" in the code), works, translations, related passages
//        scripts/library/texts/<work>.json   the texts, one list of numbered sections per translation
// Writes library/                            generated only, never committed (it is in .gitignore)
// On Netlify it also adds the pages to sitemap.xml.
//
// Every page holds all of its translations; the ones not being read carry the
// "hidden" attribute, and assets/js/library.js switches between them. So a page
// can be read, linked to and searched without JavaScript.
//
// Marks used in the texts: *emphasis*, {{1}} = translator's note 1,
// a blank line = new paragraph, a line break = line of verse. An empty section is one
// that is missing from the original; its number is skipped.
//
// "continuous": true in library.json is for works cited by book and section alone, such as
// Cicero's (On Duties 1.15): the sections are numbered through the whole book, and a chapter
// is named after its first one, so "1.15" with three sections is On Duties 1.15–17.

const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const DATA = path.join(__dirname, 'library')
const OUT = path.join(ROOT, 'library')
const SITEMAP = path.join(ROOT, 'sitemap.xml')
const SITEMAP_HOST = 'https://stoicfellowship.com'
const SITE = 'https://stoicfellowship.com'
const VERSION = '13' // bump when library.css or library.js changes (they are cached for hours)

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'))
const { authors, works, related } = readJson('library.json')
for (const id of Object.keys(works)) Object.assign(works[id], { id }, readJson(`texts/${id}.json`))

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const icon = (d, cls) => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`
const ICONS = {
  menu: icon('<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M9.5 4.5v15M5.8 8.5h1M5.8 11.5h1"/>'),
  close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  texts: icon('<rect x="3" y="4.5" width="7.5" height="15" rx="1.5"/><rect x="13.5" y="4.5" width="7.5" height="15" rx="1.5"/>'),
  down: icon('<path d="M5 9l7 7 7-7"/>', 'chev'),
  prev: icon('<path d="M15 5l-7 7 7 7"/>'),
  next: icon('<path d="M9 5l7 7-7 7"/>'),
}
const SOON = 'Coming soon'

// ---------- Works and chapters ----------

const authorOf = (w) => authors.find((a) => a.id === w.author)
// "1.1" lives at discourses/1/1, "5" at enchiridion/5
const chapterPath = (w, id) => `${w.id}/${id.replace('.', '/')}`
const sectionCount = (w, id) => Object.values(w.chapters[id].texts)[0].length
// The number of a chapter's first section: 1, unless the work is numbered straight through
const firstSection = (w, id) => (w.continuous ? Number(id.split('.').pop()) : 1)
// What a chapter is called in lists and headings: "1.1", or "1.15–17" in a work numbered straight through
const label = (w, id) => (w.continuous && sectionCount(w, id) > 1 ? `${id}–${firstSection(w, id) + sectionCount(w, id) - 1}` : id)
// The numbers of a work's books, which may be only some of them (On Ends 3 and 4)
const bookNumbers = (w) => (w.books ? w.books.map((_, i) => i + 1) : w.continuous ? [...new Set(Object.keys(w.chapters).filter((id) => id.includes('.')).map((id) => parseInt(id)))] : [])
const bust = (a, alt = '') => `<img class="bust" src="/images/library/${a.id}.jpg" alt="${esc(alt)}" />`
const plain = (s) => s.replace(/\{\{\d+\}\}|\*/g, '').replace(/\s+/g, ' ').trim()

// Every chapter of a work in reading order. "ready" is false until its text is added.
function chapters(w) {
  const row = (id, title) => ({ id, title, ready: !!w.chapters[id] })
  // A chapter without a title is listed by its opening words (after its heading, if it has one)
  const opening = (id) => plain(w.chapters[id].texts[w.texts[0].id][0].replace(/^\*[^*]+\*\n\n/, '')).split(' ').slice(0, 8).join(' ').replace(/[,;:.]$/, '') + '…'
  if (w.books) return w.books.flatMap((b, i) => titles(b).map((t, j) => ((id) => ({ ...row(id, t || opening(id)), book: i + 1 }))(`${i + 1}.${j + 1}`)))
  const inBook = (id) => (id.includes('.') ? { book: parseInt(id) } : {})
  return Object.keys(w.chapters)
    .sort((a, b) => parseInt(a) - parseInt(b) || (w.continuous ? firstSection(w, a) - firstSection(w, b) : a > b ? 1 : -1)) // 10, 10a, 11
    .map((id) => ({ ...row(id, (w.titles && w.titles[id]) || opening(id)), ...inBook(id) }))
}
// A book is a list of chapter titles, or just the number of chapters if they have none
const titles = (b) => (typeof b === 'number' ? Array(b).fill('') : b)

// The name shown on pages and in menus. Citations use the plain name: "Lives of the Eminent Philosophers 7.1"
const fullName = (w) => w.title || w.name
const listClass = (w) => (w.continuous ? 'chs ranges' : 'chs') // ranges (1.15–17) need a wider first column
function chapterList(w, book, current) {
  return chapterRows(w, current, chapters(w).filter((c) => !book || c.book === book))
}
function chapterRows(w, current, rows) {
  return rows
    .map((c) => {
      const inner = `<b>${c.ready ? label(w, c.id) : c.id}</b><span>${esc(c.title)}</span>`
      return c.ready
        ? `<li><a href="/library/${chapterPath(w, c.id)}"${c.id === current ? ' aria-current="page"' : ''}>${inner}</a></li>`
        : `<li><span class="off" title="${SOON}">${inner}</span></li>`
    })
    .join('')
}

// The chapters of a work with "parts" in library.json, grouped under a heading that opens and closes.
// "from" is the part's first chapter. A part of one chapter is a plain link.
function partList(w, current) {
  const all = chapters(w)
  const starts = w.parts.map((p) => all.findIndex((c) => c.id === p.from))
  const end = (c) => firstSection(w, c.id) + sectionCount(w, c.id) - 1
  return `<div class="parts">${w.parts
    .map((p, i) => {
      const rows = all.slice(starts[i], starts[i + 1])
      const list = `<ol class="${listClass(w)}">${chapterRows(w, current, rows)}</ol>`
      if (rows.length === 1) return list
      const open = rows.some((c) => c.id === current) ? ' open' : ''
      return `<details${open}><summary><b>${p.from}–${end(rows[rows.length - 1])}</b><span>${esc(p.name)}</span></summary>${list}</details>`
    })
    .join('')}</div>`
}

// ---------- Page parts ----------

function menu(author, work, chapterId, book) {
  const faces = authors
    .map((a) => `<a href="/library/${a.id}"${a === author ? ' aria-current="true"' : ''}>${bust(a)}<span>${esc(a.name)}</span></a>`)
    .join('')
  // With many works, only the one being read is spread out; the others are links to their own pages
  const many = author.works.length > 4
  const lists = author.works
    .map((x) => {
      if (!x.work) return `<p class="soon"><b>${esc(x.name)}</b><small>${SOON}</small></p>`
      const w = works[x.work]
      if (many && w !== work) return `<p class="other"><a href="/library/${w.id}">${esc(fullName(w))}</a></p>`
      const nums = bookNumbers(w)
      const on = (work === w && book) || nums[0]
      const body = w.parts ? partList(w, work === w ? chapterId : '')
        : nums.length
        ? `<div class="books">${nums
            .map((n) => `<a href="/library/${w.id}/${n}" data-book="${n}"${n === on ? ' aria-current="true"' : ''}>Book ${n}</a>`)
            .join('')}</div>` +
          nums.map((n) => `<ol class="${listClass(w)}" data-list="${n}"${n === on ? '' : ' hidden'}>${chapterList(w, n, work === w ? chapterId : '')}</ol>`).join('')
        : `<ol class="${listClass(w)}">${chapterList(w, 0, work === w ? chapterId : '')}</ol>`
      return `<details${work === w ? ' open' : ''}><summary>${esc(fullName(w))}</summary>${body}</details>`
    })
    .join('\n      ')
  return `<nav id="lib-menu" aria-label="Library">
      <div class="mtop"><div class="mhead">Library<button type="button" class="ic" id="lib-close" aria-label="Close menu">${ICONS.close}</button></div><div class="who4">${faces}</div></div>
      ${lists}
    </nav>`
}

// The trail sits in the toolbar where there is room, and above the title where there isn't
const trail = (steps) =>
  steps.map(([t, to]) => (to === undefined ? `<span aria-current="page">${esc(t)}</span>` : `<a href="/library${to && '/' + to}">${esc(t)}</a>`)).join(' / ')

const READER_START = `  <script>
    // Before the page is drawn: scripts are on, and the reader's menu is open or shut
    document.documentElement.classList.add('lib-js')
    try { if (JSON.parse(localStorage.getItem('tsf-library')).menu === false) document.documentElement.classList.add('lib-shut') } catch (e) {}
  </script>
`

function layout({ title, description, url, body, about, reading, reader = true }) {
  const aboutTexts = about ? `      <div class="about"><h2>About these texts</h2><ul>${about.map((t) => `<li>${t}</li>`).join('')}</ul></div>\n` : ''
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <title>${esc(title)}</title>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${SITE}/library${url && '/' + url}" />
  <link rel="stylesheet" href="/assets/css/main.css" />
${reader ? `  <link rel="stylesheet" href="/assets/css/library.css?v=${VERSION}" />\n` : ''}  <link rel="icon" type="image/png" href="/favicon-96x96.png" sizes="96x96" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <link rel="shortcut icon" href="/favicon.ico" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
  <link rel="manifest" href="/site.webmanifest" />
${reader ? READER_START : ''}${MATOMO}
</head>
<body class="index">
  <div id="page-wrapper">
    <header-template-child></header-template-child>

${reader ? `    <div class="lib">\n${body}\n${aboutTexts}    </div>` : body}

    <footer-template-child></footer-template-child>

    <script src="/assets/js/headerFooterChild.js"></script>
    <script src="/assets/js/jquery.min.js"></script>
    <script src="/assets/js/jquery.dropotron.min.js"></script>
    <script src="/assets/js/jquery.scrolly.min.js"></script>
    <script src="/assets/js/jquery.scrollex.min.js"></script>
    <script src="/assets/js/browser.min.js"></script>
    <script src="/assets/js/breakpoints.min.js"></script>
    <script src="/assets/js/util.js"></script>
    <script src="/assets/js/main.js"></script>
${reading === undefined ? '' : `    <script src="/assets/js/library.js?v=${VERSION}"></script>\n`}  </div>
</body>
</html>
`
}
// The site's visitor statistics, copied from an existing page so there is one source for it
const MATOMO = (/ *<!-- Matomo -->[\s\S]*?<!-- End Matomo Code -->/.exec(fs.readFileSync(path.join(ROOT, 'resources/books-and-articles.html'), 'utf8')) || [''])[0]

function inner({ author, work, chapterId, book, steps, heading, main, tools = '', nav = '', attrs = '' }) {
  return `      <main class="shell">
    ${menu(author, work, chapterId, book)}
    <button type="button" id="lib-back" tabindex="-1" aria-hidden="true"></button>
    <article id="read"${attrs}>
      <div class="bar"><button type="button" class="ic" id="lib-toggle" aria-controls="lib-menu">${ICONS.menu}</button>${tools}
        <nav class="trail" aria-label="You are here">${trail(steps)}</nav>${nav}</div>
      <div class="body">
        <div class="head">${bust(author, 'Marble bust of ' + author.name)}<div><nav class="trail over" aria-label="You are here">${trail(steps)}</nav><h1>${esc(heading)}</h1></div></div>
${main}
      </div>
    </article>
  </main>`
}

// ---------- Texts ----------

// Notes are lettered a to z, then aa, ab and so on
const letter = (n) => (n > 26 ? letter(Math.floor((n - 1) / 26)) : '') + 'abcdefghijklmnopqrstuvwxyz'[(n - 1) % 26]

// `id` is the translation the text belongs to, so that two translations' notes don't share an address
function inline(s, id) {
  return esc(s)
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\{\{(\d+)\}\}/g, (_, n) => {
      const l = letter(n)
      return `<a class="fn" href="#note-${id}-${l}" aria-label="Translator’s note ${l}">${l}</a>`
    })
}

// One translation: its text, then its own notes (" / " in a note starts a new line).
// `from` is the number of the first section; 0 leaves a text of one section unnumbered
function column(t, secs, notes, first, from) {
  const paras = []
  let p = null
  secs.forEach((s, i) => {
    const no = from && from + i
    if (t.lang === 'grc') p = null // the Greek starts a new line at each section
    s.split('\n\n').forEach((bit, j) => {
      if (j) p = null
      if (!bit.trim()) return
      if (!p) paras.push((p = []))
      const id = first && !j && no ? ` id="${no}"` : ''
      const num = !j && no ? `<button type="button" class="n" aria-label="Section ${no}: link and citation">[${no}]</button>` : ''
      p.push(`<span${id} data-s="${no}">${num}${inline(bit.trim(), t.id)}</span>`)
    })
  })
  const foot = notes
    ? `<div class="extra notes"><h2>${esc(t.short)}’s notes</h2><ol>${notes
        .map((n, i) => `<li id="note-${t.id}-${letter(i + 1)}">${inline(n, t.id).replace(/ \/ /g, '<br />')}</li>`)
        .join('')}</ol></div>`
    : ''
  const cite = t.cite || `trans. ${t.name} (${t.date})`
  return `<div class="col" data-text="${t.id}" data-name="${esc(t.name)}" data-short="${esc(t.short)}" data-cite="${esc(cite)}"${t.lang ? ` lang="${t.lang}"` : ''}${first ? '' : ' hidden'}><p class="who" lang="en">${esc(t.name)}<small>${esc(t.date)}</small></p>${paras
    .map((x) => `<p>${x.join(' ')}</p>`)
    .join('')}${foot}</div>`
}

function chapterPage(w, list, at) {
  const c = list[at]
  const data = w.chapters[c.id]
  const author = authorOf(w)
  const url = chapterPath(w, c.id)
  const texts = w.texts.filter((t) => data.texts[t.id])
  const from = firstSection(w, c.id)
  const no = label(w, c.id)
  const ref = `${w.name} ${no}`
  // "1.1 Of the things…", "Letter 1: On saving time", "Meditations, Book 2", "Enchiridion 5"
  const heading =
    w.books && typeof w.books[0] !== 'number' ? `${c.id} ${c.title}`
    : w.continuous ? (w.titles ? c.title : ref)
    : w.titles && w.titles[c.id] ? `${w.unit} ${c.id}: ${c.title}`
    : w.untitled ? `${w.untitled} ${c.id}`
    : w.unit ? `${w.name}, ${w.unit} ${c.id}`
    : ref

  const picks = texts
    .map(
      (t, i) =>
        `<div><button type="button" data-pick="${t.id}" aria-pressed="${!i}">${esc(t.name)}<small>${esc(t.date)}</small></button><label><input type="checkbox" data-tick="${t.id}"${i ? '' : ' checked'} aria-label="Compare ${esc(t.name)}" />Compare</label></div>`
    )
    .join('')
  const tools = `
        <div class="pick"><button type="button" id="lib-pick" aria-controls="lib-picks" aria-expanded="false" title="Change or compare translations">${ICONS.texts}<span class="lo">${esc(texts[0].name)}</span><span class="sh">${esc(texts[0].short)}</span>${ICONS.down}</button></div>
        <div id="lib-picks" role="group" aria-label="Translations" hidden><p>Choose a text to read, or tick up to three to compare.</p>${picks}</div>`

  const step = (n, cls, word, named) => {
    const x = list[n]
    if (!x || !x.ready) return named ? '<span></span>' : `<span class="ic off" aria-hidden="true">${ICONS[cls]}</span>`
    const t = `${w.name} ${label(w, x.id)}`
    const href = `href="/library/${chapterPath(w, x.id)}" rel="${cls}"`
    // Word joiners keep a range such as 7.166–167 on one line
    const text = t.replace('–', '&#8288;–&#8288;')
    if (named) return `<a class="btn" ${href}>${cls === 'prev' ? '← ' + text : text + ' →'}</a>`
    return `<a class="ic" ${href} title="${t}" aria-label="${word}: ${t}">${ICONS[cls]}</a>`
  }
  const nav = `
        <div class="steps">${step(at - 1, 'prev', 'Previous')}${step(at + 1, 'next', 'Next')}</div>`

  const r = related[url]
  const rel = r
    ? `        <div class="extra rel"><h2>Related passage</h2><a href="/library/${r.to}"><b>${esc(r.name)}</b>${esc(r.quote)}<span>${esc(r.why)}</span></a></div>\n`
    : ''
  const t0 = texts[0]
  const main = `        <p class="by"><span id="lib-by">${esc(t0.credit || `Translated by ${t0.name}, ${t0.date}`)}</span><button type="button" id="lib-whole">Link and citation</button></p>
        <div class="cols">${texts.map((t, i) => column(t, data.texts[t.id], (data.notes || {})[t.id], !i, w.continuous || data.texts[t.id].length > 1 ? from : 0)).join('\n')}</div>
${rel}        <div class="foot">${step(at - 1, 'prev', '', true)}${step(at + 1, 'next', '', true)}</div>
        <div id="lib-pop" role="dialog" aria-labelledby="lib-pt" hidden><div class="ph"><h2 id="lib-pt"></h2><button type="button" id="lib-px">Close</button></div><div class="cp"><b>Link</b><button type="button" data-copy="lib-pu">Copy</button><span id="lib-pu"></span></div><div class="cp"><b>Citation</b><button type="button" data-copy="lib-pc">Copy</button><span id="lib-pc"></span></div></div>`

  const steps = [['Library', ''], [author.name, author.id], [fullName(w), w.id]]
  if (c.book && !w.parts) steps.push([`Book ${c.book}`, `${w.id}/${c.book}`])
  steps.push([no])
  const opening = plain(data.texts[t0.id].join(' '))
  return {
    url,
    html: layout({
      title: `${author.name}, ${heading === ref || !heading.startsWith(w.name) ? ref : heading}${heading.endsWith(c.title) ? ': ' + c.title : ''} | The Stoic Fellowship Library`,
      description: opening.length > 155 ? opening.slice(0, 155).replace(/\s\S*$/, '') + '…' : opening,
      url,
      reading: true,
      about: author.about,
      body: inner({
        author, work: w, chapterId: c.id, book: c.book, steps, heading, main, tools, nav,
        attrs: ` data-work="${w.id}" data-url="${SITE}/library/${url}" data-ref="${esc(ref)}" data-base="${esc(w.continuous ? `${w.name} ${c.book ? c.book + '.' : ''}` : ref + '.')}" data-author="${esc(author.name)}"`,
      }),
    }),
  }
}

// ---------- Pages above the text ----------

const indexPage = (o) => ({
  url: o.url,
  html: layout({ title: o.title, description: o.description, url: o.url, reading: false, about: o.author.about, body: inner(o) }),
})

function workPages(w) {
  const author = authorOf(w)
  const base = [['Library', ''], [author.name, author.id]]
  // A work numbered straight through is measured in sections, which is how it is cited
  const size = (rows) =>
    w.continuous ? `${rows.reduce((sum, c) => sum + sectionCount(w, c.id), 0)} sections` : `${rows.length} ${rows.length === 1 ? 'chapter' : 'chapters'}`
  const books = bookNumbers(w).map((n) => [n, size(chapters(w).filter((c) => c.book === n))])
  const main = w.parts ? partList(w)
    : books.length
    ? `<ul class="works">${books.map(([n, size]) => `<li><a href="/library/${w.id}/${n}">Book ${n}</a><small>${size}</small></li>`).join('')}</ul>`
    : `<ol class="${listClass(w)}">${chapterList(w, 0)}</ol>`
  const pages = [
    indexPage({
      url: w.id, author, work: w, steps: [...base, [fullName(w)]], heading: fullName(w), title: `${fullName(w)} by ${author.name} | The Stoic Fellowship Library`, description: w.intro,
      main: `<div class="idx"><p class="soft">${esc(w.intro)}</p>${main}</div>`,
    }),
  ]
  // A work with parts lists every chapter on its own page, so its book's address shows that same page
  if (w.parts) books.forEach(([n]) => pages.push({ ...pages[0], url: `${w.id}/${n}`, copy: true }))
  else books.forEach(([n, size]) => {
    pages.push(
      indexPage({
        url: `${w.id}/${n}`, author, work: w, book: n, steps: [...base, [w.name, w.id], [`Book ${n}`]], heading: `${w.name}, Book ${n}`,
        title: `${author.name}, ${w.name}, Book ${n} | The Stoic Fellowship Library`, description: `Book ${n} of ${w.name} by ${author.name}: ${size}.`,
        main: `<div class="idx"><p class="soft">${size}</p><ol class="${listClass(w)}">${chapterList(w, n)}</ol></div>`,
      })
    )
  })
  const list = chapters(w)
  list.forEach((c, i) => c.ready && pages.push(chapterPage(w, list, i)))
  return pages
}

const workLine = (x) => {
  const w = works[x.work]
  if (!w) return `<li>${esc(x.name)}<small>${SOON}</small></li>`
  return `<li><a href="/library/${w.id}">${esc(fullName(w))}</a><small>${esc(w.blurb)}</small></li>`
}

// A favorite line. "to" is its place in the library, though the wording may be from a translation we don't have
const quote = ({ quote: q }) =>
  q ? `<blockquote><p>“${esc(q.text)}”</p><cite><a href="/library/${q.to}">${esc(q.name)}</a>, ${esc(q.credit)}</cite></blockquote>` : ''

const authorPage = (a) =>
  indexPage({
    url: a.id, author: a, steps: [['Library', ''], [a.name]], heading: a.name, title: `${a.name} | The Stoic Fellowship Library`, description: a.bio[0],
    main: `<div class="idx"><p class="soft">${esc(a.dates)}</p>${quote(a)}${a.bio.map((t) => `<p>${esc(t)}</p>`).join('')}<h2>Works</h2><ul class="works">${a.works
      .map((x) => workLine(x))
      .join('')}</ul><p class="soft">More about ${esc(a.name)}: <a href="${esc(a.more.url)}">${esc(a.more.name)}</a></p></div>`,
  })

// The front page uses the same pieces as the site's other pages, not the reader's.
// Every philosopher gets the same button, whether or not their texts are ready
const homeCard = (a) => {
  const ready = a.works.filter((x) => works[x.work])
  const list = (xs, name) => xs.map(name).join(', ').replace(/, ([^,]*)$/, ' and $1')
  const text = a.card
    ? list(a.card, (x) => `<a href="/library/${x.to}">${esc(x.name)}</a>`)
    : ready.length
    ? list(ready, (x) => `<a href="/library/${x.work}">${esc(works[x.work].name)}</a>`)
    : `${SOON}: ${list(a.works, (x) => esc(x.name))}`
  return `
        <section class="card">
          <a href="/library/${a.id}" class="icon-link" tabindex="-1" aria-hidden="true">${bust(a)}</a>
          <p class="card-label">${esc(a.dates)}</p>
          <header><h3>${esc(a.name)}</h3></header>
          <p>${text}</p>
          <a href="/library/${a.id}" class="button" aria-label="Life and works of ${esc(a.name)}">Life and Works</a>
        </section>`
}

// Four in a row; five or six go three to a row, with a short last row centered
const rows = authors.length === 5 || authors.length === 6 ? 'cards-center' : 'cards-4'

const homePage = () => ({
  url: '',
  html: layout({
    title: 'Read the Ancient Stoics Online | The Stoic Fellowship Library',
    description: 'Read the ancient Stoics, Cicero and Diogenes Laertius free online, with numbered sections, translations side by side, and a link and citation for every passage.',
    url: '',
    reader: false,
    body: `    <section id="banner"></section>

    <header class="special container page-title">
      <h1>Library</h1>
      <p class="paragraph-center">
        Read the ancient Stoics, and the writers who recorded their ideas, for
        free, with translations side by side and a link and citation for every
        passage. Choose a philosopher to begin.
      </p>
    </header>

    <section class="page-block" aria-label="Philosophers">
      <div class="cards ${rows}">${authors.map(homeCard).join('')}
      </div>
    </section>`,
  }),
})

// ---------- Main ----------

// Two texts of one chapter must have the same number of sections, or comparing them would mislead
function check() {
  for (const w of Object.values(works))
    for (const [id, c] of Object.entries(w.chapters)) {
      const counts = new Set(Object.values(c.texts).map((s) => s.length))
      if (counts.size !== 1) throw new Error(`${w.name} ${id}: the texts have different numbers of sections`)
      for (const [k, notes] of Object.entries(c.notes || {})) {
        const used = (c.texts[k].join(' ').match(/\{\{\d+\}\}/g) || []).join()
        if (used !== notes.map((_, i) => `{{${i + 1}}}`).join()) throw new Error(`${w.name} ${id}: the notes of ${k} don't match their marks`)
      }
    }
}

function updateSitemap(urls) {
  const own = new RegExp(`\\s*<url>\\s*<loc>${SITEMAP_HOST}/library(/[^<]*)?</loc>\\s*</url>`, 'g')
  const xml = fs.readFileSync(SITEMAP, 'utf8').replace(own, '')
  const add = urls.map((u) => `    <url>\n        <loc>${SITEMAP_HOST}${u}</loc>\n    </url>\n`).join('\n')
  fs.writeFileSync(SITEMAP, xml.replace('</urlset>', add + '\n</urlset>'))
}

check()
const pages = [homePage(), ...authors.map(authorPage), ...Object.values(works).flatMap(workPages)]
fs.rmSync(OUT, { recursive: true, force: true })
// A page with pages below it is a folder with an index.html; both answer at the same address
const isParent = (url) => url === '' || pages.some((q) => q.url.startsWith(url + '/'))
const parents = new Set(pages.map((p) => p.url).filter(isParent))
// Links to those pages end in "/" too, so that nobody is sent through a redirect
const addSlashes = (html) => html.replace(/href="\/library(?:\/([^"#]*))?(#[^"]*)?"/g, (link, url = '', hash = '') => (parents.has(url) ? `href="/library/${url && url + '/'}${hash}"` : link))
for (const p of pages) {
  const parent = parents.has(p.url)
  const file = path.join(OUT, parent ? path.join(p.url, 'index.html') : p.url + '.html')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  // Netlify sends a folder's address to the one ending in "/", so name that one as the official address
  p.address = `/library${p.url && '/' + p.url}${parent ? '/' : ''}`
  const html = addSlashes(p.html)
  fs.writeFileSync(file, parent ? html.replace(/(<link rel="canonical" href="[^"]*?)\/?"/, '$1/"') : html)
}
// A second copy of a page is left out: the sitemap lists official addresses only
if (process.env.NETLIFY === 'true') updateSitemap(pages.filter((p) => !p.copy).map((p) => p.address))
console.log(`library: wrote ${pages.length} pages`)
