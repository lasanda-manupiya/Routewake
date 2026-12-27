// On an iPhone or iPad, Google Play is no use: send the "get the app" buttons to the web version instead.
// When the App Store version is out, change LINK to its address and TEXT to match.
(function () {
  if (!/iPhone|iPad|iPod/.test(navigator.userAgent) && !(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return;
  var LINK = '/app/', TEXT = {
    en: 'Use it on your iPhone', de: 'Auf dem iPhone nutzen', nl: 'Gebruik op je iPhone', nb: 'Bruk på iPhone', cs: 'Použít na iPhonu', ms: 'Guna pada iPhone'
  };
  var SHORT = { en: 'On iPhone', de: 'Auf dem iPhone', nl: 'Op je iPhone', nb: 'På iPhone', cs: 'Na iPhonu', ms: 'Pada iPhone' };
  var lang = document.documentElement.lang.slice(0, 2), text = TEXT[lang] || TEXT.en;
  document.querySelectorAll('a.btn[href*="play.google.com"]').forEach(function (a) { a.href = LINK; a.textContent = a.closest('.site') ? SHORT[lang] || SHORT.en : text; });
  document.querySelectorAll('.hero .btn.ghost[href="app/"]').forEach(function (a) { a.remove(); });
})();
