// Notion's url property accepts any text (see CLAUDE.md), so a stoa's website
// can be saved as "www.example.org". Used as-is in a link, the browser treats
// that as a page on our own site. Add the missing https:// and drop anything
// that still isn't a real http(s) address. Email links (mailto:, or a bare
// address) are kept, since some stoas have no website. Shared by the map
// (get-map-data.js) and the directory (scripts/build-stoic-groups.js).
function cleanUrl(raw) {
  let s = String(raw || '').trim()
  if (!s) return ''
  const email = s.replace(/^mailto:/i, '')
  if (/^[^\s@/:?]+@[^\s@/:?]+\.[^\s@/:?]+(\?\S*)?$/.test(email)) return 'mailto:' + email
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, '')
  try {
    const u = new URL(s)
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) return ''
    return u.href
  } catch {
    return ''
  }
}

module.exports = { cleanUrl }
