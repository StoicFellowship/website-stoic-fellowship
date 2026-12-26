// Copy buttons: <button class="copy-btn" data-copy-target="ID"> copies the text of element #ID.
// Used for the titles and event blurbs in the Meeting materials panels, and by plan-meeting.js.
// Event blurbs are copied twice over: with real bold, italics and bullets for editors that accept
// them (Meetup, Luma, Substack), and as clean plain text for boxes that don't.
var CopyText = (function () {
  function escapeHtml(t) {
    return t.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  // Messages use a light markup: **bold**, *italic*, and lines that start with "• ".
  function inline(t) {
    return escapeHtml(t)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/(https?:\/\/[^\s<]*[^\s<.,;)])|(stoicfellowship\.com\/[\w\/#-]+)/g, function (all, url) { return '<a href="' + (url || 'https://' + all) + '">' + all + '</a>'; });
  }
  function toPlain(t) { return t.replace(/\*\*?/g, ''); }
  function toHtml(t) {
    return t.split(/\n\n+/).map(function (block) {
      var lines = block.split('\n');
      var items = lines.filter(function (l) { return l.indexOf('• ') === 0; });
      var rest = lines.filter(function (l) { return l.indexOf('• ') !== 0; });
      return (rest.length ? '<p>' + rest.map(inline).join('<br>') + '</p>' : '') +
        (items.length ? '<ul>' + items.map(function (l) { return '<li>' + inline(l.slice(2)) + '</li>'; }).join('') + '</ul>' : '');
    }).join('');
  }
  // Event blurb: bold opening question and "What we'll do", italic question for the meeting.
  function blurb(text) {
    var lines = text.trim().split('\n');
    lines[0] = '**' + lines[0] + '**';
    return lines.map(function (l) {
      if (/^What we[’']ll do$/.test(l)) return '**' + l + '**';
      return l.replace(/(question: |we ask: )([^?]+\?)/, '$1*$2*');
    }).join('\n');
  }
  function copy(markup) {
    var html = toHtml(markup), plain = toPlain(markup);
    function fallback() {
      var ok = false;
      function put(e) { e.preventDefault(); e.clipboardData.setData('text/plain', plain); e.clipboardData.setData('text/html', html); }
      document.addEventListener('copy', put);
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      document.removeEventListener('copy', put);
      return ok;
    }
    if (navigator.clipboard && navigator.clipboard.write && window.ClipboardItem) {
      return navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' })
      })]).then(function () { return true; }, fallback);
    }
    return Promise.resolve(fallback());
  }
  // Copies, then says so on the button for a moment.
  function fromButton(btn, markup) {
    var label = btn.querySelector('.copy-label') || btn;
    var old = btn.getAttribute('data-label') || label.textContent;
    btn.setAttribute('data-label', old);
    copy(markup).then(function (ok) {
      label.textContent = ok ? 'Copied' : 'Couldn’t copy';
      setTimeout(function () { label.textContent = old; }, 2500);
    });
  }
  return { toHtml: toHtml, toPlain: toPlain, blurb: blurb, fromButton: fromButton };
})();

document.addEventListener('click', function (e) {
  var btn = e.target.closest && e.target.closest('.copy-btn[data-copy-target]');
  if (!btn) return;
  e.preventDefault();
  var src = document.getElementById(btn.getAttribute('data-copy-target'));
  if (!src) return;
  var text = src.getAttribute('data-blurb') || (src.classList.contains('sc-blurb-full') ? CopyText.blurb(src.textContent) : src.innerText.trim());
  CopyText.fromButton(btn, text);
});

// Event blurbs show a two-line teaser. Clicking it, or the button beside "Copy event blurb", shows the whole blurb.
document.querySelectorAll('.sc-blurb-teaser').forEach(function (teaser) {
  var full = teaser.parentNode.querySelector('.sc-blurb-full');
  var copy = teaser.parentNode.querySelector('.copy-btn');
  if (!full || !copy) return;

  // Show the blurb with the formatting it's copied with.
  var markup = CopyText.blurb(full.textContent);
  full.setAttribute('data-blurb', markup);
  full.innerHTML = CopyText.toHtml(markup);
  full.classList.add('sc-formatted');

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'blurb-toggle';
  btn.setAttribute('aria-controls', full.id);
  copy.insertAdjacentElement('afterend', btn);

  function show(open) {
    full.hidden = !open;
    teaser.hidden = open;
    btn.setAttribute('aria-expanded', String(open));
    btn.textContent = open ? 'Show less' : 'Show full blurb';
  }
  function toggle() { show(full.hidden); }
  btn.addEventListener('click', toggle);
  [teaser, full].forEach(function (el) {
    el.classList.add('blurb-clickable');
    // Selecting text shouldn't open or close the blurb.
    el.addEventListener('click', function () { if (!String(window.getSelection())) toggle(); });
  });
  show(false);
});
