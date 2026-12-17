(async () => {
  const CFG = {
    dryRun: false,
    maxUnfollow: 500,
    minDelay: 900,
    maxDelay: 1800,
    scrollWait: 2500,     // yeni satır gelmezse beklenecek süre
    maxIdleRounds: 25,    // bu kadar tur boş geçerse biter
  };

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const log = (...a) => console.log('%c[unfollow]', 'color:#1d9bf0;font-weight:bold', ...a);
  const waitFor = async (fn, ms = 12000) => {
    const t = Date.now();
    while (Date.now() - t < ms) { const v = fn(); if (v) return v; await sleep(150); }
    return null;
  };

  const me =
    (window.__INITIAL_DATA__ && window.__INITIAL_DATA__.viewerScreenName) ||
    (() => {
      const a = document.querySelector('a[aria-label="Profil"], a[aria-label="Profile"]');
      return a ? a.getAttribute('href').slice(1) : null;
    })() ||
    (() => {
      const m = location.pathname.match(/^\/([^\/]+)\/following/);
      return m ? m[1] : null;
    })();

  if (!me) { log('Kullanıcı adı bulunamadı. Giriş yaptığından emin ol.'); return; }
  log('Hesap:', '@' + me);

  const isMe = p => p.toLowerCase() === '/' + me.toLowerCase();
  const onFollowing = () => /\/following\/?$/.test(location.pathname) &&
    isMe(location.pathname.replace(/\/+$/, '').replace(/\/following$/, ''));

  const exact = '/' + me + '/following';
  const findFollowingLink = () => {
    const list = [
      ...document.querySelectorAll(`a[href="${exact}"], a[href="${exact}/"]`),
      ...[...document.querySelectorAll('a[role="tab"]')].filter(a => /\/following\/?$/.test(a.getAttribute('href') || '')),
      ...[...document.querySelectorAll('a')].filter(a =>
        (a.getAttribute('href') || '').replace(/\/+$/, '').toLowerCase() === exact.toLowerCase()),
    ];
    return list.find(a => a.offsetParent !== null) || null;
  };

  if (!onFollowing()) {
    log('Following sayfasına gidiliyor...');
    if (!isMe(location.pathname)) {
      const profLink = document.querySelector(`a[href="/${me}"]`) ||
        document.querySelector('a[aria-label="Profil"], a[aria-label="Profile"]');
      if (profLink) profLink.click();
      await waitFor(() => isMe(location.pathname), 10000);
    }
    if (!isMe(location.pathname)) { location.assign(exact); return; }

    const link = await waitFor(findFollowingLink, 10000);
    if (!link) { log('Sekme yok → tam yükleme. Yüklendikten sonra kodu tekrar yapıştır.'); location.assign(exact); return; }
    link.click();
    if (!await waitFor(onFollowing, 12000)) { location.assign(exact); return; }
  }

  // ---- liste ----
  const SEL_BTN = 'button[aria-label*="takibi bırak" i], button[aria-label*="unfollow" i]';
  const items = () => [...document.querySelectorAll('li[data-index]')]
    .map(li => li.querySelector('div[role="link"]')).filter(Boolean);
  const btnOf = el => el.querySelector(SEL_BTN);
  const isFollowsMe = el => /seni takip ediyor|follows you/i.test(el.textContent);
  const nameOf = el => {
    const a = el.querySelector('a[href^="/"]');
    return a ? a.getAttribute('href').replace(/^\/+/, '') : null;
  };

  async function nudge() {
    window.scrollBy({ top: Math.round(window.innerHeight * 0.85), behavior: 'instant' });
    await sleep(300);
    window.scrollTo(0, document.documentElement.scrollHeight);
    const t = document.querySelector('main') || document.body;
    t.dispatchEvent(new WheelEvent('wheel', { deltaY: 900, bubbles: true }));
    const more = [...document.querySelectorAll('button, div[role="button"]')]
      .find(b => /daha fazla göster|daha fazla yükle|show more|load more/i.test(b.textContent));
    if (more) more.click();
  }

  if (!await waitFor(() => items().length, 15000)) { log('Liste yüklenmedi.'); return; }
  window.scrollTo(0, 0);
  await sleep(800);
  log('Başladı. Durdurmak için: window.__UF_STOP = true');

  async function confirmDialog() {
    for (let i = 0; i < 25; i++) {
      const dlg = document.querySelector('[role="dialog"], [data-testid="sheetDialog"]');
      if (dlg) {
        const b = dlg.querySelector('[data-testid="confirmationSheetConfirm"]') ||
          [...dlg.querySelectorAll('button, [role="button"]')]
            .find(x => /^(takibi bırak|unfollow)$/i.test(x.textContent.trim()));
        if (b) { b.click(); return true; }
      }
      await sleep(80);
    }
    return false;
  }

  window.__UF_STOP = false;
  let done = 0, scanned = 0, idle = 0;
  const seen = new Set();

  while (done < CFG.maxUnfollow && idle < CFG.maxIdleRounds && !window.__UF_STOP) {
    const batch = [];
    for (const el of items()) {
      const n = nameOf(el);
      if (!n || seen.has(n)) continue;
      batch.push([el, n]);
    }

    if (!batch.length) {
      idle++;
      const before = items().length;
      await nudge();
      await waitFor(() => items().length > before, CFG.scrollWait);
      if (idle % 5 === 0) log(`Yeni satır bekleniyor... (${idle}/${CFG.maxIdleRounds})`);
      continue;
    }
    idle = 0;

    for (const [el, name] of batch) {
      seen.add(name);
      if (done >= CFG.maxUnfollow || window.__UF_STOP) break;
      scanned++;
      if (isFollowsMe(el)) continue;

      const btn = btnOf(el);
      if (!btn || btn.disabled) continue;

      el.scrollIntoView({ block: 'center' });
      await sleep(rand(150, 350));

      if (CFG.dryRun) { log('bırakılacak: @' + name); done++; continue; }

      btn.click();
      if (!await confirmDialog()) { log('onay çıkmadı, atlandı: @' + name); continue; }
      done++;
      log(`${done}. takipten çıkarıldı: @${name}`);
      await sleep(rand(CFG.minDelay, CFG.maxDelay));
    }

    await nudge();
    await sleep(CFG.scrollWait);
  }

  log(`Bitti → ${scanned} hesap tarandı, ${done} kişi takipten çıkarıldı.`);
  if (idle >= CFG.maxIdleRounds) log('Liste sonuna ulaşıldı ya da X daha fazla yüklemedi. Devam etmek için kodu tekrar çalıştır.');
})();
