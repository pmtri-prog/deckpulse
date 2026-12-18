/* DeckPulse Engagement Tracker — first-party, zero-dependency, privacy-friendly.
 * Usage: <script src="/t.js" data-slug="proposal-nexa" defer></script>
 * Team opt-out: visit any page with ?me=1 (re-enable with ?me=0) or toggle in Dashboard.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (location.protocol === 'file:' || navigator.webdriver) return;

  var OPT_OUT_KEY = 'dp_notrack';
  var VID_KEY = 'dp_vid';
  var ENDPOINT = '/api/t';

  var params;
  try {
    params = new URLSearchParams(location.search);
  } catch (_) {
    return;
  }

  // Never pollute engagement analytics when rendered inside the Review Studio iframe.
  if (params.get('review') === '1') return;

  function showToast(msg) {
    try {
      var el = document.createElement('div');
      el.textContent = msg;
      el.setAttribute(
        'style',
        'position:fixed;bottom:16px;right:16px;z-index:99999;background:#0f172a;color:#fff;' +
          'padding:10px 14px;border-radius:10px;font:500 13px/1.4 system-ui,sans-serif;' +
          'box-shadow:0 6px 20px rgba(0,0,0,.25);'
      );
      document.body.appendChild(el);
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 2800);
    } catch (_) {}
  }

  var meFlag = params.get('me') || params.get('notrack');
  if (meFlag === '1' || meFlag === 'true') {
    try {
      localStorage.setItem(OPT_OUT_KEY, '1');
    } catch (_) {}
    if (document.body) showToast('DeckPulse: Đã tắt đếm lượt xem trên trình duyệt này');
    else document.addEventListener('DOMContentLoaded', function () { showToast('DeckPulse: Đã tắt đếm lượt xem trên trình duyệt này'); });
    return;
  }
  if (meFlag === '0' || meFlag === 'false' || params.get('track') === '1') {
    try {
      localStorage.removeItem(OPT_OUT_KEY);
    } catch (_) {}
  }

  try {
    if (localStorage.getItem(OPT_OUT_KEY) === '1') return;
  } catch (_) {}

  function randId(len) {
    var chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    var out = '';
    if (window.crypto && crypto.getRandomValues) {
      var buf = new Uint8Array(len);
      crypto.getRandomValues(buf);
      for (var i = 0; i < len; i++) out += chars[buf[i] % chars.length];
      return out;
    }
    for (var j = 0; j < len; j++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function getVid() {
    try {
      var existing = localStorage.getItem(VID_KEY);
      if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
      var created = randId(16);
      localStorage.setItem(VID_KEY, created);
      return created;
    } catch (_) {
      return undefined;
    }
  }

  function resolveSlug() {
    var s = document.currentScript || document.querySelector('script[src*="/t.js"][data-slug]');
    var attr = s && s.getAttribute('data-slug');
    if (attr && /^[a-z0-9-]{1,80}$/i.test(attr.trim())) return attr.trim().toLowerCase();
    var p = location.pathname
      .replace(/^\/p\//i, '')
      .replace(/^\/+/, '')
      .replace(/\.html$/i, '')
      .replace(/[^a-z0-9-]/gi, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase();
    return p ? p.slice(0, 80) : 'index';
  }

  function detectDevice() {
    var ua = navigator.userAgent || '';
    if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet';
    if (/Mobi|Android|iPhone|iPod|Zalo/i.test(ua) || window.innerWidth < 768) return 'mobile';
    return 'desktop';
  }

  function detectReferrer() {
    var ua = navigator.userAgent || '';
    if (/Zalo/i.test(ua)) return 'zalo';
    if (/FBAN|FBAV|Messenger/i.test(ua)) return 'facebook';
    var ref = document.referrer || '';
    if (!ref) return 'direct';
    try {
      var host = new URL(ref).hostname.replace(/^www\./, '').toLowerCase();
      if (host === location.hostname.replace(/^www\./, '').toLowerCase()) return 'internal';
      return host.slice(0, 120);
    } catch (_) {
      return 'direct';
    }
  }

  var slug = resolveSlug();
  var sid = randId(20);
  var vid = getVid();
  var linkCode = (params.get('k') || '').trim().slice(0, 32) || undefined;
  var refTag = (params.get('r') || params.get('to') || params.get('utm_content') || '').trim().slice(0, 80) || undefined;
  var device = detectDevice();
  var referrer = detectReferrer();

  var activeSec = 0;
  var maxScrollPct = 0;
  var maxSection = '';
  var interactions = 0;
  var ctaClicks = 0;
  var milestones = {};
  var lastActivityAt = Date.now();
  var dirty = true;
  var lastSentSignature = '';

  function addMilestone(tag) {
    if (!tag || milestones[tag]) return;
    milestones[tag] = true;
    dirty = true;
  }

  function cleanText(s) {
    return (s || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  }

  function measureScroll() {
    var doc = document.documentElement;
    var body = document.body;
    if (!doc || !body) return;
    var scrollTop = window.pageYOffset || doc.scrollTop || body.scrollTop || 0;
    var viewH = window.innerHeight || doc.clientHeight || 0;
    var docH = Math.max(doc.scrollHeight || 0, body.scrollHeight || 0, viewH);
    var pct = docH > 0 ? Math.min(100, Math.max(0, Math.round(((scrollTop + viewH) / docH) * 100))) : 0;
    if (pct > maxScrollPct) {
      maxScrollPct = pct;
      dirty = true;
      if (pct >= 50) addMilestone('scroll_50');
      if (pct >= 80) addMilestone('scroll_80');
    }

    var sections = document.querySelectorAll('section, article, [data-track-section], [data-section]');
    var cutoff = viewH * 0.65;
    for (var i = 0; i < sections.length; i++) {
      var rect = sections[i].getBoundingClientRect();
      if (rect.top <= cutoff && rect.bottom > 40) {
        var h = sections[i].querySelector('h1, h2, h3');
        var label = cleanText(
          sections[i].getAttribute('data-track-section') ||
            sections[i].getAttribute('data-section') ||
            (h && h.textContent) ||
            sections[i].id ||
            ''
        );
        if (label) maxSection = label;
      }
    }
  }

  function markActive() {
    lastActivityAt = Date.now();
  }

  function buildPayload() {
    var ms = Object.keys(milestones).slice(0, 20);
    return {
      sid: sid,
      slug: slug,
      vid: vid,
      k: linkCode,
      r: refTag,
      device: device,
      ref: referrer,
      activeSec: activeSec,
      scrollPct: maxScrollPct,
      section: maxSection || undefined,
      interactions: interactions,
      ctaClicks: ctaClicks,
      milestones: ms,
    };
  }

  function send(force) {
    var p = buildPayload();
    var sig = [p.activeSec, p.scrollPct, p.section || '', p.interactions, p.ctaClicks, p.milestones.join(',')].join('|');
    if (!force && (!dirty || sig === lastSentSignature)) return;
    dirty = false;
    lastSentSignature = sig;

    var json = JSON.stringify(p);
    try {
      if (navigator.sendBeacon) {
        // text/plain avoids CORS preflights in mobile webviews (Zalo/iOS); server parses JSON from raw text.
        if (navigator.sendBeacon(ENDPOINT, json)) return;
      }
    } catch (_) {}

    try {
      fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: json,
        keepalive: true,
        credentials: 'omit',
      }).catch(function () {});
    } catch (_) {}
  }

  // Count active reading seconds only when tab is visible and user interacted within last 45s.
  setInterval(function () {
    if (document.visibilityState === 'visible' && Date.now() - lastActivityAt < 45000) {
      activeSec += 1;
      dirty = true;
    }
  }, 1000);

  // Flush every 12s when state changed.
  setInterval(function () {
    measureScroll();
    send(false);
  }, 12000);

  var scrollTimer = null;
  window.addEventListener(
    'scroll',
    function () {
      markActive();
      if (scrollTimer) return;
      scrollTimer = setTimeout(function () {
        scrollTimer = null;
        measureScroll();
      }, 250);
    },
    { passive: true }
  );

  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, markActive, { passive: true });
  });

  document.addEventListener(
    'click',
    function (e) {
      markActive();
      var el = e.target && e.target.closest ? e.target.closest('a, button, [role="button"], input, select') : null;
      if (!el) return;

      var href = (el.getAttribute('href') || '').trim();
      var txt = cleanText(el.textContent || el.getAttribute('aria-label') || '').toLowerCase();
      var idCls = ((el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '')).toLowerCase();

      var isCta =
        /^tel:|^mailto:/i.test(href) ||
        /zalo\.me|calendly|cal\.com/i.test(href) ||
        /liên hệ|gọi ngay|đặt lịch|nhận báo giá|chat zalo|nhắn zalo|chốt phương án|book a call|contact/.test(txt);

      if (isCta) {
        ctaClicks = Math.min(50, ctaClicks + 1);
        addMilestone('cta_click');
        dirty = true;
        send(true);
        return;
      }

      if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button' || /tab|tier|pkg|step|print|pdf/.test(idCls)) {
        interactions = Math.min(500, interactions + 1);
        addMilestone('interact');
        if (/tier|pkg|goi|gói|package|plan/.test(idCls + ' ' + txt)) addMilestone('select_tier');
        if (/print|pdf|tải báo giá|in báo giá|xuất pdf/.test(idCls + ' ' + txt)) addMilestone('print_pdf');
        dirty = true;
      }
    },
    true
  );

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      measureScroll();
      send(true);
    }
  });
  window.addEventListener('pagehide', function () {
    measureScroll();
    send(true);
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      setTimeout(function () {
        measureScroll();
        send(true);
      }, 300);
    });
  } else {
    setTimeout(function () {
      measureScroll();
      send(true);
    }, 300);
  }
})();
