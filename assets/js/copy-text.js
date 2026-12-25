// Copy buttons: <button class="copy-btn" data-copy-target="ID"> copies the text of element #ID.
// Used for the titles and event blurbs in the Meeting materials panels.
document.addEventListener('click', function (e) {
  var btn = e.target.closest && e.target.closest('.copy-btn');
  if (!btn) return;
  e.preventDefault();
  var src = document.getElementById(btn.getAttribute('data-copy-target'));
  if (!src) return;
  // A full blurb (.sc-blurb-full) has its line breaks in textContent, whether it's showing or not.
  var text = (src.classList.contains('sc-blurb-full') ? src.textContent : src.innerText).trim();
  var label = btn.querySelector('.copy-label') || btn;
  var old = label.textContent;
  function done(ok) { label.textContent = ok ? 'Copied' : 'Select and copy'; setTimeout(function () { label.textContent = old; }, 2500); }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
  } else {
    try { var r = document.createRange(); r.selectNodeContents(src); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); done(document.execCommand('copy')); } catch (err) { done(false); }
  }
});

// Event blurbs show a two-line teaser. Clicking it, or the button beside "Copy event blurb", shows the whole blurb.
document.querySelectorAll('.sc-blurb-teaser').forEach(function (teaser) {
  var full = teaser.parentNode.querySelector('.sc-blurb-full');
  var copy = teaser.parentNode.querySelector('.copy-btn');
  if (!full || !copy) return;

  // Bold the opening question, as in the teaser. This doesn't change the copied text.
  var text = full.textContent, end = text.indexOf('\n');
  if (end > 0) {
    var hook = document.createElement('strong');
    hook.textContent = text.slice(0, end);
    full.textContent = text.slice(end);
    full.insertBefore(hook, full.firstChild);
  }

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
