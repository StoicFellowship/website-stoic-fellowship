/* Keyword search on /meeting-guides. Each guide is matched on its title,
   question, reading, topic group, and data-keywords attribute. Without JS the
   search box stays hidden and every guide is listed. */
;(function () {
  var box = document.querySelector('.guide-search')
  var input = document.getElementById('guide-search')
  if (!box || !input) return
  var status = box.querySelector('.guide-search-status')
  var jump = document.querySelector('.guide-jump')
  var groups = Array.prototype.slice.call(document.querySelectorAll('.guide-group'))
  var SKIP = ['a', 'about', 'an', 'and', 'for', 'how', 'in', 'my', 'of', 'on', 'or', 'the', 'to', 'with']

  function words(text) {
    return text.toLowerCase().replace(/[\u2018\u2019']/g, '').split(/[^a-z0-9]+/).filter(Boolean)
  }

  function textOf(el, selector) {
    var found = el.querySelector(selector)
    return found ? found.textContent : ''
  }

  var guides = []
  groups.forEach(function (group) {
    var groupTitle = textOf(group, '.num-step-title')
    group.querySelectorAll('.guide-tile').forEach(function (tile) {
      guides.push({
        tile: tile,
        words: words([
          textOf(tile, '.gt-title'),
          textOf(tile, '.gt-q'),
          textOf(tile, '.sc-reading strong'),
          groupTitle,
          tile.getAttribute('data-keywords') || '',
        ].join(' ')),
      })
    })
  })

  // "friends" finds "friendship", and "worrying" finds "worry"
  function matches(word, token) {
    return word.indexOf(token) === 0 || (word.length >= 4 && token.indexOf(word) === 0)
  }

  // One letter added, dropped, or changed
  function nearlyMatches(word, token) {
    if (token.length < 4 || Math.abs(word.length - token.length) > 1) return false
    var i = 0
    while (i < word.length && word[i] === token[i]) i++
    var a = word.slice(i)
    var b = token.slice(i)
    return a.slice(1) === b.slice(1) || a.slice(1) === b || a === b.slice(1)
  }

  function find(tokens, test) {
    return guides.filter(function (guide) {
      return tokens.every(function (token) {
        return guide.words.some(function (word) { return test(word, token) })
      })
    })
  }

  function search() {
    var all = words(input.value)
    var tokens = all.filter(function (w) { return SKIP.indexOf(w) === -1 })
    var searching = tokens.length > 0
    var found = searching ? find(tokens, matches) : guides
    if (searching && !found.length) found = find(tokens, nearlyMatches) // allow for a typo

    guides.forEach(function (guide) { guide.tile.hidden = found.indexOf(guide) === -1 })
    groups.forEach(function (group) { group.hidden = !group.querySelector('.guide-tile:not([hidden])') })
    if (jump) jump.hidden = searching

    if (!searching) status.textContent = ''
    else if (!found.length) status.textContent = 'No guides match. Try a simpler word, or clear the search to browse them all.'
    else status.textContent = found.length === 1 ? '1 guide matches.' : found.length + ' guides match.'
  }

  // A link to one guide or topic group should always reach it
  function clearForHash() {
    if (!input.value || !location.hash) return
    input.value = ''
    search()
    var target = document.getElementById(location.hash.slice(1))
    if (target) target.scrollIntoView({ block: 'start' })
  }

  box.hidden = false
  input.addEventListener('input', search)
  window.addEventListener('hashchange', clearForHash)
  search()
})()
