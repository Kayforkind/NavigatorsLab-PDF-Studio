/* NavigatorsLab — Free Member Pass registration widget & hardened 60-second gate.
 *
 * Shared across navigatorslab.com/tools/* and navigatorslab.com/pdf-studio/*
 * (same origin as navigatorslab.com/, sharing localStorage 'nl-member-v1' and
 * 'nl-first-seen-v1' across the entire root domain).
 *
 * Security & privacy invariants (verified by scripts/security.cjs):
 * - External 'self' script only (satisfies CSP script-src 'self').
 * - Zero network requests on initial page load (geo prefill fetched lazily on
 *   modal open or inline form focus, same-origin /tools/subscribe only).
 * - Zero cookies ever set; localStorage/sessionStorage untouched for crawlers
 *   and automated headless test runners (navigator.webdriver) unless explicitly
 *   invoked with ?signup=1 or ?gate_ms=.
 * - All file processing inside every tool stays 100% local in the browser tab.
 */
(function () {
  'use strict';

  var UNLOCK_KEY = 'nl-member-v1';
  var FIRST_SEEN_KEY = 'nl-first-seen-v1';
  var DEFAULT_GATE_MS = 60000;
  var BOT_RE =
    /headlesschrome|googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot|exasearchbot|claudebot|gptbot|oai-searchbot|perplexitybot|epochal|reflectionbot|ahrefsbot|semrushbot|facebookexternalhit|twitterbot|slackbot|discordbot|whatsapp|linkedinbot|applebot|navhome-verify/i;

  var host = (location.hostname || '').toLowerCase();
  var isLiveHost = host === 'navigatorslab.com' || host === 'www.navigatorslab.com';
  var params = new URLSearchParams(location.search || '');
  var forceSignup = params.get('signup') === '1';
  var rawGateMs = params.get('gate_ms');
  var hasGateOverride = rawGateMs !== null && rawGateMs.trim() !== '' && !isNaN(Number(rawGateMs));
  var gateAfterMs = hasGateOverride
    ? Math.max(1000, Math.min(DEFAULT_GATE_MS, Math.round(Number(rawGateMs))))
    : DEFAULT_GATE_MS;
  var isBotOrWebdriver =
    (Boolean(navigator.webdriver) || BOT_RE.test(navigator.userAgent || '')) &&
    !forceSignup &&
    !hasGateOverride;

  var pathname = (location.pathname || '').toLowerCase();
  var isPdfStudio = pathname.indexOf('/pdf-studio') === 0;
  var isExemptPage = /(?:^|\/)(status|agents)(?:\.html)?$/.test(pathname);
  var apiUrl =
    isLiveHost || isPdfStudio || pathname.indexOf('/tools') === 0
      ? '/tools/subscribe'
      : './subscribe';
  var sourcePrefix = isPdfStudio ? 'navigatorslab-pdf-studio' : 'navigatorslab-tools';

  var memoryFirstSeen = null;
  var geoFetched = false;
  var modalBg = null;
  var modalClose = null;
  var modalTitle = null;
  var modalSub = null;
  var modalKicker = null;
  var navBtn = null;
  var inlineWrap = null;
  var locked = false;

  function isUnlocked() {
    try {
      return localStorage.getItem(UNLOCK_KEY) === '1';
    } catch {
      return false;
    }
  }

  function readOrInitFirstSeen() {
    var now = Date.now();
    try {
      var raw = localStorage.getItem(FIRST_SEEN_KEY);
      if (raw) {
        var parsed = parseInt(raw, 10);
        if (!isNaN(parsed) && parsed > 1700000000000 && parsed <= now + 60000) {
          memoryFirstSeen = parsed;
          return parsed;
        }
      }
      localStorage.setItem(FIRST_SEEN_KEY, String(now));
    } catch {
      // fallback to memory timestamp
    }
    if (memoryFirstSeen === null) memoryFirstSeen = now;
    return memoryFirstSeen;
  }

  function injectStyles() {
    if (document.getElementById('nl-signup-css')) return;
    var st = document.createElement('style');
    st.id = 'nl-signup-css';
    st.textContent =
      '.nl-pass-btn{display:inline-flex;align-items:center;gap:6px;padding:7px 13px;border-radius:999px;' +
      'border:1px solid rgba(94,234,212,.45);background:rgba(94,234,212,.12);color:#5eead4;font-size:13px;' +
      'font-weight:700;font-family:inherit;cursor:pointer;white-space:nowrap;transition:background .18s,border-color .18s,transform .15s}' +
      '.nl-pass-btn:hover{background:rgba(94,234,212,.22);border-color:#5eead4;transform:translateY(-1px)}' +
      '.nl-pass-btn.is-member{border-color:rgba(110,231,183,.4);background:rgba(110,231,183,.1);color:#6ee7b7;cursor:default;transform:none}' +
      '.nl-inline-wrap{max-width:1180px;margin:0 auto;padding:0 28px 34px}' +
      '.nl-inline-card{border:1px solid rgba(94,234,212,.34);border-radius:22px;padding:28px 30px;' +
      'background:linear-gradient(145deg,rgba(14,22,38,.94),rgba(8,12,22,.98));box-shadow:0 22px 56px rgba(0,0,0,.45)}' +
      '.nl-kicker{display:inline-block;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;' +
      'letter-spacing:.18em;text-transform:uppercase;color:#5eead4;margin-bottom:6px}' +
      '.nl-inline-card h2{font-size:clamp(22px,3vw,30px);line-height:1.15;margin:0 0 8px;color:#eef2fa}' +
      '.nl-inline-card .nl-desc{margin:0 0 18px;color:#9aa4bd;font-size:15.5px;max-width:48rem}' +
      '.nl-in-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:12px;align-items:end}' +
      '@media(max-width:860px){.nl-in-grid{grid-template-columns:1fr}}' +
      '.nl-f label{display:block;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;' +
      'letter-spacing:.12em;text-transform:uppercase;color:#9aa4bd;margin-bottom:5px}' +
      '.nl-f input{width:100%;padding:10px 12px;border-radius:10px;border:1px solid rgba(148,163,184,.24);' +
      'background:#060a14;color:#eef2fa;font-size:14px;font-family:inherit;box-sizing:border-box}' +
      '.nl-f input:focus{outline:none;border-color:#5eead4;box-shadow:0 0 0 2px rgba(94,234,212,.22)}' +
      '.nl-go-btn{padding:11px 20px;border-radius:10px;border:0;background:linear-gradient(100deg,#5eead4,#a78bfa);' +
      'color:#051118;font-weight:800;font-size:14px;font-family:inherit;cursor:pointer;white-space:nowrap}' +
      '.nl-go-btn:hover{filter:brightness(1.07)}.nl-go-btn:disabled{opacity:.6;cursor:wait}' +
      '.nl-consent{margin-top:12px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;font-size:12.5px;color:#9aa4bd}' +
      '.nl-consent label{display:inline-flex;align-items:center;gap:8px;cursor:pointer;color:#cbd5e1}' +
      '.nl-consent input[type=checkbox]{accent-color:#5eead4;width:15px;height:15px}' +
      '.nl-msg{margin-top:10px;font-size:13px;font-weight:600;min-height:18px}' +
      '.nl-msg.ok{color:#6ee7b7}.nl-msg.err{color:#fca5a5}' +
      '.nl-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none}' +
      '.nl-m-bg{position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;padding:20px;' +
      'background:rgba(4,7,14,.90);backdrop-filter:blur(10px)}' +
      '.nl-m-bg.open{display:flex}' +
      '.nl-m-box{position:relative;width:100%;max-width:480px;max-height:92vh;overflow-y:auto;border-radius:20px;border:1px solid rgba(94,234,212,.45);' +
      'background:linear-gradient(160deg,#0f172a,#080d18);padding:28px 26px 24px;box-shadow:0 28px 80px rgba(0,0,0,.78);' +
      'color:#eef2fa;font-family:ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif;box-sizing:border-box}' +
      '.nl-m-close{position:absolute;top:14px;right:14px;width:32px;height:32px;padding:0;display:inline-flex;' +
      'align-items:center;justify-content:center;border-radius:999px;' +
      'border:1px solid rgba(148,163,184,.25);background:rgba(148,163,184,.08);color:#9aa4bd;font-size:18px;line-height:1;cursor:pointer}' +
      '.nl-m-close:hover{color:#eef2fa;border-color:#5eead4}' +
      '.nl-m-box h3{margin:6px 0 8px;font-size:22px;line-height:1.2;color:#eef2fa}' +
      '.nl-m-sub{margin:0 0 18px;font-size:14.5px;color:#9aa4bd;line-height:1.5}' +
      '.nl-m-stack{display:flex;flex-direction:column;gap:12px}' +
      '.nl-m-foot{margin-top:14px;padding-top:12px;border-top:1px solid rgba(148,163,184,.18);font-size:11.5px;color:#9aa4bd;line-height:1.5}';
    document.head.appendChild(st);
  }

  function fetchGeoLazy() {
    if (geoFetched || (!isLiveHost && !forceSignup && !hasGateOverride)) return;
    geoFetched = true;
    fetch(apiUrl, { method: 'GET', cache: 'no-store' })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (d) {
        if (!d || !d.suggestedLocation) return;
        ['nlToolInLoc', 'nlToolModLoc'].forEach(function (id) {
          var inp = document.getElementById(id);
          if (inp && !inp.value.trim()) inp.value = d.suggestedLocation;
        });
      })
      .catch(function () {});
  }

  function markUnlocked() {
    locked = false;
    try {
      localStorage.setItem(UNLOCK_KEY, '1');
    } catch {}
    if (navBtn) {
      navBtn.textContent = '✓ Member';
      navBtn.classList.add('is-member');
    }
    if (inlineWrap) inlineWrap.style.display = 'none';
    if (modalBg) {
      modalBg.classList.remove('open');
      modalBg.setAttribute('data-gate-mode', 'closed');
    }
    document.body.style.overflow = '';
  }

  function applyLockState(isLocked) {
    if (!modalBg) return;
    modalBg.setAttribute('data-gate-mode', isLocked ? 'required' : 'voluntary');
    if (modalClose) {
      modalClose.style.display = isLocked ? 'none' : '';
    }
    if (modalKicker) {
      modalKicker.textContent = isLocked
        ? '✦ FREE SUBSCRIPTION REQUIRED'
        : '✦ NAVIGATORSLAB FREE MEMBER PASS';
    }
    if (modalTitle) {
      modalTitle.textContent = isLocked
        ? 'Subscribe free to keep using NavigatorsLab'
        : 'Keep using all NavigatorsLab tools free';
    }
    if (modalSub) {
      modalSub.textContent = isLocked
        ? 'Your 1-minute preview has ended. Enter your name, email, and location once to unlock permanent, uninterrupted access across navigatorslab.com.'
        : 'Register once with your name, email, and location to unlock uninterrupted access across navigatorslab.com and get new local-first tool releases.';
    }
  }

  function openModal(isLocked) {
    ensureModal();
    if (!modalBg) return;
    if (!modalBg.isConnected) document.body.appendChild(modalBg);
    if (isLocked) locked = true;
    applyLockState(locked);
    modalBg.classList.add('open');
    document.body.style.overflow = 'hidden';
    fetchGeoLazy();
  }

  function closeModalIfAllowed() {
    if (locked && !isUnlocked()) return;
    if (!modalBg) return;
    modalBg.classList.remove('open');
    modalBg.setAttribute('data-gate-mode', 'closed');
    document.body.style.overflow = '';
  }

  function wireForm(form, msgEl, sourceName) {
    if (!form) return;
    form.addEventListener('focusin', fetchGeoLazy, { once: true });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var btn = form.querySelector('button[type="submit"]');
      var name = ((form.elements.name && form.elements.name.value) || '').trim();
      var email = ((form.elements.email && form.elements.email.value) || '').trim();
      var loc = ((form.elements.location && form.elements.location.value) || '').trim();
      var hp = ((form.elements.company_fax && form.elements.company_fax.value) || '').trim();
      var consent = form.elements.marketingConsent ? Boolean(form.elements.marketingConsent.checked) : true;
      if (msgEl) {
        msgEl.className = 'nl-msg';
        msgEl.textContent = '';
      }
      if (name.length < 2) {
        if (msgEl) {
          msgEl.className = 'nl-msg err';
          msgEl.textContent = 'Please enter your name (at least 2 characters).';
        }
        return;
      }
      if (!email || email.indexOf('@') < 1) {
        if (msgEl) {
          msgEl.className = 'nl-msg err';
          msgEl.textContent = 'Please enter a valid email address.';
        }
        return;
      }
      if (loc.length < 2) {
        if (msgEl) {
          msgEl.className = 'nl-msg err';
          msgEl.textContent = 'Please enter your city or country.';
        }
        return;
      }
      if (btn) btn.disabled = true;
      fetch(apiUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: name,
          email: email,
          location: loc,
          marketingConsent: consent,
          company_fax: hp,
          source: sourceName,
        }),
      })
        .then(function (r) {
          return r.json().then(function (j) {
            return { ok: r.ok, body: j };
          });
        })
        .then(function (res) {
          if (!res.ok || !res.body || !res.body.ok) {
            if (msgEl) {
              msgEl.className = 'nl-msg err';
              msgEl.textContent = (res.body && res.body.error) || 'Could not save signup — please try again.';
            }
            return;
          }
          if (msgEl) {
            msgEl.className = 'nl-msg ok';
            msgEl.textContent = 'Welcome to NavigatorsLab! Your free member pass is unlocked.';
          }
          setTimeout(markUnlocked, 400);
        })
        .catch(function () {
          if (msgEl) {
            msgEl.className = 'nl-msg err';
            msgEl.textContent = 'Network issue — please try again in a moment.';
          }
        })
        .finally(function () {
          if (btn) btn.disabled = false;
        });
    });
  }

  function ensureModal() {
    if (modalBg && modalBg.isConnected) return;
    if (!modalBg) {
      modalBg = document.createElement('div');
      modalBg.className = 'nl-m-bg';
      modalBg.id = 'nlToolsMemberModal';
      modalBg.setAttribute('role', 'dialog');
      modalBg.setAttribute('aria-modal', 'true');
      modalBg.setAttribute('aria-labelledby', 'nlToolsModalTitle');
      modalBg.setAttribute('data-testid', 'nl-member-modal');
      modalBg.innerHTML =
        '<div class="nl-m-box">' +
        '  <button type="button" class="nl-m-close" id="nlToolsModalClose" aria-label="Close signup dialog">&times;</button>' +
        '  <span class="nl-kicker" id="nlToolsModalKicker">✦ NAVIGATORSLAB FREE MEMBER PASS</span>' +
        '  <h3 id="nlToolsModalTitle">Keep using all NavigatorsLab tools free</h3>' +
        '  <p class="nl-m-sub" id="nlToolsModalSub">Register once with your name, email, and location to unlock uninterrupted access across navigatorslab.com and get new local-first tool releases.</p>' +
        '  <form id="nlToolsModalForm" novalidate>' +
        '    <input type="text" name="company_fax" class="nl-hp" tabindex="-1" autocomplete="off" aria-hidden="true">' +
        '    <div class="nl-m-stack">' +
        '      <div class="nl-f"><label for="nlToolModName">Full Name *</label><input id="nlToolModName" name="name" type="text" required minlength="2" maxlength="80" placeholder="Alex Rivera" autocomplete="name"></div>' +
        '      <div class="nl-f"><label for="nlToolModEmail">Email Address *</label><input id="nlToolModEmail" name="email" type="email" required maxlength="254" placeholder="you@company.com" autocomplete="email"></div>' +
        '      <div class="nl-f"><label for="nlToolModLoc">City / Country *</label><input id="nlToolModLoc" name="location" type="text" required minlength="2" maxlength="100" placeholder="Austin, TX, US" autocomplete="country-name"></div>' +
        '      <label style="display:flex;align-items:flex-start;gap:8px;font-size:12.5px;color:#cbd5e1;cursor:pointer;margin-top:2px">' +
        '        <input type="checkbox" name="marketingConsent" checked style="accent-color:#5eead4;margin-top:3px">' +
        '        <span>Send me NavigatorsLab tool releases, product updates &amp; founder notes (unsubscribe anytime)</span>' +
        '      </label>' +
        '      <button type="submit" class="nl-go-btn" style="width:100%;margin-top:4px">Subscribe &amp; Unlock Free Access →</button>' +
        '    </div>' +
        '    <div class="nl-msg" id="nlToolsModalMsg" role="status" aria-live="polite"></div>' +
        '  </form>' +
        '  <div class="nl-m-foot"><strong>Privacy guarantee:</strong> Files you open in our tools still run 100% locally in your browser tab and are never uploaded. We only save the name, email, and location you submit above. <a href="https://insights.navigatorslab.com/privacy" style="color:#5eead4">Privacy</a> · <a href="https://insights.navigatorslab.com/contact" style="color:#5eead4">Contact</a></div>' +
        '</div>';
      document.body.appendChild(modalBg);
      modalClose = document.getElementById('nlToolsModalClose');
      modalKicker = document.getElementById('nlToolsModalKicker');
      modalTitle = document.getElementById('nlToolsModalTitle');
      modalSub = document.getElementById('nlToolsModalSub');
      if (modalClose) modalClose.addEventListener('click', closeModalIfAllowed);
      modalBg.addEventListener('click', function (e) {
        if (e.target === modalBg) closeModalIfAllowed();
      });
      wireForm(
        document.getElementById('nlToolsModalForm'),
        document.getElementById('nlToolsModalMsg'),
        sourcePrefix,
      );
    } else {
      document.body.appendChild(modalBg);
    }
  }

  function mountNavButton() {
    var navIn = document.querySelector('.nav-in');
    var nlTop = document.querySelector('.nl-top');
    var target = navIn || nlTop;
    if (!target || document.getElementById('nlToolsPassBtn')) return;
    navBtn = document.createElement('button');
    navBtn.type = 'button';
    navBtn.id = 'nlToolsPassBtn';
    navBtn.className = 'nl-pass-btn';
    if (isUnlocked()) {
      navBtn.textContent = '✓ Member';
      navBtn.classList.add('is-member');
    } else {
      navBtn.textContent = '✦ Free Member Pass';
      navBtn.addEventListener('click', function () {
        if (!isLiveHost && !forceSignup && !hasGateOverride) {
          location.href = 'https://navigatorslab.com/tools/?signup=1';
          return;
        }
        var firstSeen = readOrInitFirstSeen();
        openModal(Date.now() - firstSeen >= gateAfterMs);
      });
    }
    if (navIn) {
      var cta = navIn.querySelector('.nav-cta');
      if (cta) navIn.insertBefore(navBtn, cta);
      else navIn.appendChild(navBtn);
    } else {
      target.appendChild(navBtn);
    }
  }

  function mountInlineCard() {
    var faq = document.getElementById('faq');
    if (!faq || isUnlocked() || document.getElementById('nlToolsInlinePass')) return;
    inlineWrap = document.createElement('section');
    inlineWrap.id = 'nlToolsInlinePass';
    inlineWrap.className = 'nl-inline-wrap';
    inlineWrap.setAttribute('aria-label', 'Free Member Pass Registration');
    inlineWrap.innerHTML =
      '<div class="nl-inline-card">' +
      '  <span class="nl-kicker">✦ FREE MEMBER PASS · TOOL RELEASES &amp; UPDATES</span>' +
      '  <h2>Get new local-first tools &amp; unlock uninterrupted access</h2>' +
      '  <p class="nl-desc">Register once with your name, email, and city/country to unlock your free member pass across navigatorslab.com and hear when new browser tools ship. Your files still stay 100% inside your tab.</p>' +
      '  <form id="nlToolsInlineForm" novalidate>' +
      '    <input type="text" name="company_fax" class="nl-hp" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '    <div class="nl-in-grid">' +
      '      <div class="nl-f"><label for="nlToolInName">Full Name *</label><input id="nlToolInName" name="name" type="text" required minlength="2" maxlength="80" placeholder="Alex Rivera" autocomplete="name"></div>' +
      '      <div class="nl-f"><label for="nlToolInEmail">Email Address *</label><input id="nlToolInEmail" name="email" type="email" required maxlength="254" placeholder="you@company.com" autocomplete="email"></div>' +
      '      <div class="nl-f"><label for="nlToolInLoc">City / Country *</label><input id="nlToolInLoc" name="location" type="text" required minlength="2" maxlength="100" placeholder="Austin, TX, US" autocomplete="country-name"></div>' +
      '      <button type="submit" class="nl-go-btn">Unlock Free Pass →</button>' +
      '    </div>' +
      '    <div class="nl-consent">' +
      '      <label><input type="checkbox" name="marketingConsent" checked> Send me new tool launches, updates &amp; founder notes</label>' +
      '      <span>Zero file uploads · One pass unlocks all tools</span>' +
      '    </div>' +
      '    <div class="nl-msg" id="nlToolsInlineMsg" role="status" aria-live="polite"></div>' +
      '  </form>' +
      '</div>';
    faq.parentNode.insertBefore(inlineWrap, faq);
    wireForm(
      document.getElementById('nlToolsInlineForm'),
      document.getElementById('nlToolsInlineMsg'),
      sourcePrefix + '-inline',
    );
  }

  function init() {
    injectStyles();
    mountNavButton();
    mountInlineCard();

    if ((!isLiveHost && !forceSignup && !hasGateOverride) || isBotOrWebdriver || isExemptPage || isUnlocked()) {
      return;
    }

    var firstSeen = readOrInitFirstSeen();

    document.addEventListener(
      'keydown',
      function (ev) {
        if (ev.key === 'Escape' && modalBg && modalBg.classList.contains('open')) {
          if (locked && !isUnlocked()) {
            ev.preventDefault();
            ev.stopImmediatePropagation();
          } else {
            closeModalIfAllowed();
          }
        }
      },
      true,
    );

    function enforceGate() {
      if (isUnlocked()) {
        markUnlocked();
        return;
      }
      if (Date.now() - firstSeen >= gateAfterMs) {
        openModal(true);
      }
    }

    if (forceSignup && Date.now() - firstSeen < gateAfterMs) {
      openModal(false);
    }

    enforceGate();

    var remaining = Math.max(0, gateAfterMs - (Date.now() - firstSeen));
    setTimeout(enforceGate, remaining);
    setInterval(enforceGate, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
