;(function ($) {
  var $window = $(window),
    $body = $('body'),
    $header = $('#header'),
    $banner = $('#banner')

  // Breakpoints.
  breakpoints({
    wide: ['1281px', '1680px'],
    normal: ['981px', '1280px'],
    narrow: ['841px', '980px'],
    narrower: ['737px', '840px'],
    mobile: [null, '736px'],
  })

  // Play initial animations on page load.
  $window.on('load', function () {
    window.setTimeout(function () {
      $body.removeClass('is-preload')
    }, 100)
  })

  // Scrolly.
  $('.scrolly').scrolly({
    speed: 1500,
    offset: function () {
      return $header.height() + 40
    },
  })

  // Dropdowns.
  $('#nav > ul').dropotron({
    mode: 'fade',
    noOpenerFade: true,
    expandMode: browser.mobile ? 'click' : 'hover',
    hideDelay: 800,
    baseZIndex: 100000,
    offsetY: 1000,
  })

  // Nav Panel.

  // Button.
  $(
    '<div id="navButton">' +
      '<a href="#navPanel" class="toggle" aria-label="Toggle menu">' +
      '</a>' +
      '</div>'
  ).appendTo($body)

  // Panel.
  $(
    '<div id="navPanel">' +
      '<nav>' +
      '<a href="/" class="link depth-0">Home</a>' +
      $('#nav').navList() +
      '</nav>' +
      '</div>'
  )
    .appendTo($body)
    .panel({
      delay: 500,
      hideOnClick: true,
      hideOnSwipe: true,
      resetScroll: true,
      resetForms: true,
      side: 'right',
      target: $body,
      visibleClass: 'navPanel-visible',
    })

  // Fix: Remove navPanel transitions on WP<10 (poor/buggy performance).
  if (browser.os == 'wp' && browser.osVersion < 10)
    $('#navButton, #navPanel, #page-wrapper').css('transition', 'none')

  // In narrow cards, keep the last two words together so none is left alone
  // on the last line (CSS text-wrap can't always manage it there).
  $('.page-title > p, .section-title + p, .card p, .step-card-text, .field-definitions li').each(function () {
    const text = this.lastChild
    if (text && text.nodeType === Node.TEXT_NODE)
      text.data = text.data.trimEnd().replace(/(\S+\s+\S+)\s+(\S+)$/, '$1\u00a0$2')
  })

  // Header.
  if (!browser.mobile && $header.hasClass('alt') && $banner.length > 0) {
    $window.on('load', function () {
      $banner.scrollex({
        bottom: $header.outerHeight(),
        terminate: function () {
          $header.removeClass('alt')
        },
        enter: function () {
          $header.addClass('alt reveal')
        },
        leave: function () {
          $header.removeClass('alt')
        },
      })
    })
  }
})(jQuery)
