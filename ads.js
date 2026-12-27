// One small advert above the footer, away from every button. Off until "on" is true in app/config.json,
// which must wait for Google AdSense to approve this site and for its consent message (UK and EU) to be on.
(function () {
  fetch('/app/config.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (c) {
    var a = c.ads, foot = document.querySelector('footer');
    if (!a || !a.on || !a.siteSlot || !foot) return;
    var box = document.createElement('aside'), ins = document.createElement('ins'), s = document.createElement('script');
    box.className = 'ad'; box.setAttribute('aria-label', 'Advertisement');
    ins.className = 'adsbygoogle'; ins.style.cssText = 'display:inline-block;width:320px;height:100px';
    ins.dataset.adClient = a.client; ins.dataset.adSlot = a.siteSlot;
    box.appendChild(ins); foot.parentNode.insertBefore(box, foot);
    s.async = true; s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(a.client);
    document.head.appendChild(s);
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  }).catch(function () {});
})();
