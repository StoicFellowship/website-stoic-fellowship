/* "Plan this meeting" on the meeting guide cards.
   Swaps a card for a dated to-do list: post the event, send the reminder, hold the meeting, send the recap.
   Everything comes from the card itself (title, blurb, question, practice, files), so a new card needs only
   its usual "Meeting materials" panel and data-primer="short-name" (the /primer/ link in _redirects).
   Book club cards have no primer, expanded guide or table card, so their steps leave those out and
   the event post links to the passage to read aloud, if the card has one.
   Without JS, the card keeps the Meeting materials panel. Load after copy-text.js. */
(function () {
  var STORE = 'tsf-plan';
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { saved = {}; }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch (e) { /* private window */ } }

  function parse(s) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m && +m[1] > 1999 ? new Date(+m[1], m[2] - 1, +m[3]) : null; }
  function add(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function shortDate(d) { return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function longDate(d) { return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }); }
  function clock(v) { var p = v.split(':'), h = +p[0]; return (h % 12 || 12) + (p[1] === '00' ? '' : ':' + p[1]) + (h < 12 ? ' a.m.' : ' p.m.'); }
  function tidy(el) { return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function clean(s) { return s.replace(/\*/g, ''); }

  document.querySelectorAll('.session-card').forEach(function (card, i) {
    var panel = card.querySelector('.sc-mat');
    var full = card.querySelector('.sc-blurb-full');
    var eventTitle = card.querySelector('[id^="title-"]');
    var primer = card.getAttribute('data-primer');
    if (!panel || !full || !eventTitle) return;
    if (!primer && panel.querySelector('a[href$="-primer.html"]')) return; // data-primer is missing

    var name = primer ? card.getAttribute('data-title') || tidy(card.querySelector('.sc-title')) : tidy(eventTitle);
    var question = clean(tidy(card.querySelector('.sc-question')));
    var practice = card.querySelector('.sc-practice p:last-child');
    var practiceName = tidy(practice.querySelector('strong')).replace(/:$/, ''); // an "idea to try" has no name
    var practiceText = clean(tidy(practice).slice(practiceName ? practiceName.length + 1 : 0).trim());
    var passage = primer ? null : Array.from(card.querySelectorAll('.sc-reading a')).find(function (a) { return a.previousSibling && /Read aloud: *$/.test(a.previousSibling.textContent); });
    var note = tidy(card.querySelector('.sc-before p:last-child')).split('question above. ')[1] || '';
    if (/^Newcomers need no/.test(note)) note = '';
    var key = primer || full.id.replace(/^blurb-/, '');
    var id = 'plan-' + i;

    function file(end, icon, label, download) {
      var a = panel.querySelector('a[href$="' + end + '"]');
      return a ? '<a href="' + a.getAttribute('href') + '"' + (download ? ' download' : ' target="_blank"') + '><i class="fa ' + icon + '" aria-hidden="true"></i> ' + label + '</a>' : '';
    }
    function step(k, when, title, body, cls) {
      return '<li' + (cls ? ' class="' + cls + '"' : '') + '><div class="pm-when"><b data-when="' + k + '"></b><span>' + when + '</span></div><div><h4>' + title + '</h4>' + body + '</div></li>';
    }
    function msg(k) { return '<div class="pm-msg" id="' + id + '-' + k + '" data-msg="' + k + '"></div>'; }
    function copyBtn(k, label) { return '<button type="button" class="copy-btn" data-copy="' + k + '">' + label + '</button>'; }

    var open = document.createElement('button');
    open.type = 'button';
    open.className = 'pm-open';
    open.innerHTML = '<i class="fa fa-calendar" aria-hidden="true"></i> Plan this meeting';
    panel.parentNode.insertBefore(open, panel);
    panel.hidden = true;
    card.querySelectorAll('.sc-materials > span').forEach(function (s) { if (/^After: send a short recap/.test(s.textContent)) s.hidden = true; });

    var plan = null, view = null, markup = {};

    function build() {
      view = document.createElement('div');
      view.className = 'pm-view';
      view.innerHTML =
        '<div><button type="button" class="pm-back"><i class="fa fa-arrow-left" aria-hidden="true"></i> Back to the guide</button></div>' +
        '<h3 class="sc-title" tabindex="-1">Plan This Meeting</h3><p class="sc-question"></p>' +
        '<div class="pm-fields">' +
        '<label for="' + id + '-d">Meeting date<input type="date" id="' + id + '-d"></label>' +
        '<label for="' + id + '-t">Time<input type="time" id="' + id + '-t"></label>' +
        '<label for="' + id + '-p">Place<input type="text" id="' + id + '-p" autocomplete="off"></label>' +
        '<label for="' + id + '-w">Post the event<select id="' + id + '-w"><option value="7">1 week before</option><option value="14">2 weeks before</option><option value="21">3 weeks before</option></select></label></div>' +
        '<ol class="pm-steps">' +
        step('post', '', 'Post the event' + (primer ? ' and the primer' : ''),
          '<p class="pm-hint">Put the event where people RSVP, such as Meetup or Luma' + (primer ? ', and the primer on your home page, such as Substack.' : ', and on your home page, such as Substack.') + '</p><p class="pm-hint pm-note"></p>' +
          msg('title') + msg('post') +
          '<div class="pm-row">' + copyBtn('title', 'Copy title') + copyBtn('post', 'Copy event post') +
          '<button type="button" class="pm-more" aria-expanded="false" aria-controls="' + id + '-post">Show all</button>' +
          file('-primer.html', 'fa-file-text-o', 'Meeting Primer for members') + '</div>') +
        step('rem', 'No later than the day before', 'Prepare and send the reminder',
          '<div class="pm-row">' + file('-xguide.html', 'fa-book', 'Read the expanded guide') + file('-guide.pdf', 'fa-print', 'Booklet (PDF)') +
          file('-guide.docx', 'fa-file-word-o', 'Booklet (Word)', true) + file('-card.pdf', 'fa-qrcode', 'Table card (PDF)') + '</div>' +
          '<p class="pm-hint">Print the booklet double-sided, flipping on the short edge, then fold.</p>' +
          '<p class="pm-hint">Send the reminder where people RSVP. On Meetup, use the event chat or Contact Members. Luma reminds guests for you.</p>' +
          msg('rem') + '<div class="pm-row">' + copyBtn('rem', 'Copy reminder') + '</div>') +
        step('day', '', 'Hold the meeting', '<p>Bring the booklet' + (primer ? ' and the table card' : '') + '. Note the best question someone asks, for your recap.</p>', 'pm-day') +
        step('recap', 'Within three days', 'Send the recap',
          '<p class="pm-hint">Post it on your home page' + (primer ? ', beside the primer' : '') + '.</p>' + msg('recap') + '<div class="pm-row">' + copyBtn('recap', 'Copy recap') + '</div>') +
        '</ol><div class="pm-end"><button type="button" class="pm-cal"><i class="fa fa-calendar-plus-o" aria-hidden="true"></i> Add these dates to my calendar</button>' +
        file('-all.zip', 'fa-file-archive-o', 'Download all, with a worksheet (.zip)', true) + '</div>';
      card.appendChild(view);
      view.querySelector('.sc-question').textContent = name;
      var n = view.querySelector('.pm-note');
      n.textContent = note; n.hidden = !note;
      view.querySelector('[data-msg="post"]').classList.add('pm-long');
      card.querySelectorAll('.pm-end a, .pm-row a').forEach(function (a) { a.className = 'sc-pdf'; });

      field('d').value = (saved.dates || {})[key] || '';
      field('t').value = saved.time || '';
      field('p').value = saved.place || '';
      field('w').value = saved.lead || '14';
      view.addEventListener('input', function () {
        saved.dates = saved.dates || {};
        if (field('d').value) saved.dates[key] = field('d').value; else delete saved.dates[key];
        saved.time = field('t').value; saved.place = field('p').value; saved.lead = field('w').value;
        save(); draw();
      });
      // On The First Year, the arrow keys turn the cards. Keep them for the fields here.
      view.addEventListener('keydown', function (e) { if (/^Arrow/.test(e.key)) e.stopPropagation(); });
      view.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        if (b.classList.contains('pm-back')) toggle(false);
        else if (b.classList.contains('pm-cal')) calendar();
        else if (b.hasAttribute('data-copy')) window.CopyText.fromButton(b, markup[b.getAttribute('data-copy')]);
        else if (b.classList.contains('pm-more')) {
          var o = view.querySelector('[data-msg="post"]').classList.toggle('pm-openmsg');
          b.textContent = o ? 'Show less' : 'Show all';
          b.setAttribute('aria-expanded', String(o));
        }
      });
    }
    function field(k) { return document.getElementById(id + '-' + k); }
    function put(k, text) {
      markup[k] = text.replace(/\.\*\*\./g, '.**');
      view.querySelector('[data-msg="' + k + '"]').innerHTML = window.CopyText.toHtml(markup[k]);
    }

    function draw() {
      var day = parse(field('d').value), lead = +field('w').value, today = add(new Date(), 0);
      plan = day ? { post: add(day, -lead), rem: add(day, -1), day: day, recap: add(day, 3) } : null;
      var labels = {
        post: 'At least ' + { 7: 'one week', 14: 'two weeks', 21: 'three weeks' }[lead] + ' before',
        rem: 'No later than the day before', recap: 'Within three days',
        day: field('t').value ? clock(field('t').value) : ''
      };
      view.querySelectorAll('[data-when]').forEach(function (b) {
        var k = b.getAttribute('data-when'), d = plan && plan[k], late = d && d < today && day >= today;
        b.textContent = !d ? (k === 'day' ? 'Meeting day' : labels[k]) : late ? 'Today' : (k === 'day' ? '' : 'By ') + shortDate(d);
        b.nextElementSibling.textContent = !d && k !== 'day' ? '' : late ? 'As soon as you can' : labels[k];
      });
      var when = day ? longDate(day) : '[day, date]', time = field('t').value ? clock(field('t').value) : '[time]', place = clean(field('p').value.trim()) || '[place]';
      put('title', clean(tidy(eventTitle)));
      put('post', (full.getAttribute('data-blurb') || window.CopyText.blurb(full.textContent)) + '\n\n**' + when + ' · ' + time + ' · ' + place + '**' +
        (primer ? '\n\nRead ahead if you like: stoicfellowship.com/primer/' + primer : passage ? '\n\nThe passage we’ll read aloud: ' + clean(tidy(passage)) + ', ' + passage.href : ''));
      put('rem', 'We meet **' + when + ', at ' + time + '**. Place: ' + place + '. We’ll be asking: *' + question + '* Newcomers are welcome, so bring a friend.');
      put('recap', 'Thank you to everyone who came to talk about this question: *' + question + '*\n\n**Where the discussion went:** [one or two sentences]\n**A question that stayed with us:** [the best question someone asked]\n\n**' + (practiceName ? 'The practice, ' + practiceName : 'An idea to try') + ':** ' + practiceText + '\n\n**Next time:** [topic], on [date].');
      view.querySelector('.pm-cal').hidden = !plan;
    }

    function toggle(on) {
      if (on) { if (!view) build(); draw(); }
      card.classList.toggle('pm-on', on);
      card.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
      (on ? view.querySelector('.sc-title') : open).focus({ preventScroll: true });
    }
    open.addEventListener('click', function () { toggle(true); });

    // One all-day entry per step, and the meeting itself, in a calendar file
    function calendar() {
      if (!plan) return;
      var today = add(new Date(), 0), P = window.CopyText.toPlain;
      function ymd(d) { return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); }
      function esc(s) { return s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, '\\$&'); }
      function fold(line) {
        var out = '', bytes = 0;
        Array.from(line).forEach(function (c) {
          var n = new TextEncoder().encode(c).length;
          if (bytes + n > 73) { out += '\r\n '; bytes = 1; }
          out += c; bytes += n;
        });
        return out;
      }
      var stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
      var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The Stoic Fellowship//Plan This Meeting//EN'];
      function entry(k, summary, body) {
        var d = plan[k], time = k === 'day' && field('t').value;
        if (d < today && plan.day >= today) d = today;
        lines.push('BEGIN:VEVENT', 'UID:' + key + '-' + k + '-' + ymd(plan.day) + '@stoicfellowship.com', 'DTSTAMP:' + stamp);
        if (time) lines.push('DTSTART:' + ymd(d) + 'T' + time.replace(':', '') + '00', 'DURATION:PT90M');
        else lines.push('DTSTART;VALUE=DATE:' + ymd(d), 'DTEND;VALUE=DATE:' + ymd(add(d, 1)));
        lines.push('SUMMARY:' + esc(summary));
        if (k === 'day' && field('p').value.trim()) lines.push('LOCATION:' + esc(field('p').value.trim()));
        if (body) lines.push('DESCRIPTION:' + esc(P(body)));
        lines.push('END:VEVENT');
      }
      entry('post', 'Post the event' + (primer ? ' and the primer' : '') + ': ' + name, markup.title + '\n\n' + markup.post);
      entry('rem', 'Prepare and send the reminder: ' + name, markup.rem);
      entry('day', name);
      entry('recap', 'Send the recap: ' + name, markup.recap);
      lines.push('END:VCALENDAR');
      var url = URL.createObjectURL(new Blob([lines.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar' }));
      var a = document.createElement('a');
      a.href = url; a.download = key + '-dates.ics';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    }
  });
})();
