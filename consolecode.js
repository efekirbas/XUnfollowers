(async () => {
  const CFG = {
    dryRun: false,
    maxUnfollow: 500,
    minDelay: 900,
    maxDelay: 1800,
    maxStall: 3,
    maxProfileFixes: 40,
    cooldown: 45000,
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

  if (!me) { log('Kullanıcı adı bulunamadı.'); return; }
  log('Hesap:', '@' + me);

  const isMe = p => p.toLowerCase() === '/' + me.toLowerCase();
  const onFollowing = () => /\/following\/?$/.test(location.pathname) &&
    isMe(location.pathname.replace(/\/+$/, '').replace(/\/following$/, ''));
  const exact = '/' + me + '/following';

  if (!onFollowing()) {
    if (!isMe(location.pathname)) {
      const p = document.querySelector(`a[href="/${me}"]`) ||
        document.querySelector('a[aria-label="Profil"], a[aria-label="Profile"]');
      if (p) p.click();
      await waitFor(() => isMe(location.pathname), 10000);
    }
    if (!isMe(location.pathname)) { location.assign(exact); return; }
    const link = await waitFor(() => [...document.querySelectorAll(`a[href="${exact}"]`)]
      .find(a => a.offsetParent !== null), 10000);
    if (!link) { location.assign(exact); return; }
    link.click();
    if (!await waitFor(onFollowing, 12000)) { location.assign(exact); return; }
  }

  const SEL_BTN = 'button[aria-label*="takibi bırak" i], button[aria-label*="unfollow" i]';
  const SEL_DLG = '[role="dialog"], [data-testid="sheetDialog"]';
  const items = () => [...document.querySelectorAll('li[data-index]')]
    .map(li => li.querySelector('div[role="link"]')).filter(Boolean);
  const btnOf = el => el && el.querySelector(SEL_BTN);
  const isFollowsMe = el => /seni takip ediyor|follows you/i.test(el.textContent);
  const nameOf = el => {
    const a = el.querySelector('a[href^="/"]');
    return a ? a.getAttribute('href').replace(/^\/+/, '') : null;
  };
  const sc = () => document.scrollingElement || document.documentElement;
  const dlgNow = () => document.querySelector(SEL_DLG);
  const toast = () => (document.querySelector('[data-testid="toast"]') || {}).textContent || '';
  const tabTo = href => [...document.querySelectorAll(`a[role="tab"][href="${href}"], a[href="${href}"]`)]
    .find(a => a.offsetParent !== null);
  // adı geçen satırı DOM'da tazele
  const rowOf = name => {
    const a = [...document.querySelectorAll(`a[href="/${name}"], a[href="/${name}/"]`)]
      .find(x => x.closest('li[data-index]'));
    return a ? a.closest('li[data-index]').querySelector('div[role="link"]') : null;
  };

  const noDialog = () => waitFor(() => !dlgNow(), 4000);
  async function closeDialogs() {
    if (dlgNow()) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
      await noDialog();
    }
  }

  async function scrollDown() {
    for (let i = 0; i < 10; i++) {
      window.scrollBy(0, Math.round(window.innerHeight * 0.6));
      await sleep(rand(110, 190));
    }
    sc().scrollTop = sc().scrollHeight;
    const more = [...document.querySelectorAll('button, div[role="button"]')]
      .find(b => /daha fazla göster|daha fazla yükle|show more|load more/i.test(b.textContent));
    if (more) more.click();
  }

  async function refreshList() {
    const other = tabTo('/' + me + '/followers');
    const back = tabTo(exact);
    if (!other || !back) return false;
    other.click();
    await sleep(1400);
    back.click();
    const ok = await waitFor(() => items().length > 0, 12000);
    window.scrollTo(0, 0);
    await sleep(600);
    return !!ok;
  }

  async function clickSafely(el) {
    for (let i = 0; i < 3; i++) {
      el.scrollIntoView({ block: 'center' });
      await sleep(250);
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (hit && (el === hit || el.contains(hit))) { el.click(); return true; }
      await sleep(200);
    }
    el.click();
    return false;
  }

  async function confirmDialog(prev, patience = 35) {
    for (let i = 0; i < patience; i++) {
      const dlg = [...document.querySelectorAll(SEL_DLG)].find(d => d !== prev && d.offsetParent !== null);
      if (dlg) {
        const b = dlg.querySelector('[data-testid="confirmationSheetConfirm"]') ||
          [...dlg.querySelectorAll('button, [role="button"]')]
            .find(x => /^(takibi bırak|unfollow)$/i.test(x.textContent.trim()));
        if (b) { b.click(); return true; }
      }
      await sleep(100);
    }
    return false;
  }

  // listedeki satırdan dene (eleman her seferinde addan yeniden bulunur)
  async function tryInList(name, attempts = 4) {
    for (let a = 0; a < attempts; a++) {
      if (window.__UF_STOP) return false;
      await closeDialogs();
      const el = rowOf(name);
      const cur = btnOf(el);
      if (el && !cur) return true;
      if (!el) return false;
      const prev = dlgNow();
      await clickSafely(cur);
      if (await confirmDialog(prev)) {
        await sleep(450);
        if (!btnOf(rowOf(name))) return true;
      }
      await sleep(700 + a * 500);
    }
    return false;
  }

  // son çare: profile gidip oradaki butondan bırak, sonra listeye dön
  async function tryViaProfile(name) {
    const a = document.querySelector(`a[href="/${name}"]`);
    if (a) a.click(); else location.assign('/' + name);
    if (!await waitFor(() => location.pathname.replace(/\/+$/, '') === '/' + name, 12000)) return false;
    await sleep(1200);

    const btn = [...document.querySelectorAll(SEL_BTN)].find(b => !b.closest(SEL_DLG));
    if (!btn) { await backToList(); return true; }

    const prev = dlgNow();
    await clickSafely(btn);
    const ok = await confirmDialog(prev);
    await sleep(700);
    const gone = ![...document.querySelectorAll(SEL_BTN)].some(b => !b.closest(SEL_DLG));
    await backToList();
    return ok && gone;
  }

  async function backToList() {
    history.back();
    await sleep(1300);
    if (!onFollowing()) {
      const back = tabTo(exact);
      if (back) back.click();
    }
    await waitFor(() => items().length > 0, 15000);
    await sleep(600);
  }

  if (!await waitFor(() => items().length, 15000)) { log('Liste yüklenmedi.'); return; }
  window.scrollTo(0, 0);
  await sleep(900);

  const saved = JSON.parse(sessionStorage.getItem('__UF_FAILED') || '[]');
  if (saved.length) log(`Önceki turdan ${saved.length} hesap bekliyor.`);
  sessionStorage.removeItem('__UF_FAILED');

  window.__UF_STOP = false;
  let done = 0, scanned = 0, stalls = 0, failsInRow = 0;
  const seen = new Set(), retry = [];
  log('Başladı. Durdurmak için: window.__UF_STOP = true');

  while (done < CFG.maxUnfollow && stalls < CFG.maxStall && !window.__UF_STOP) {
    const batch = [];
    try {
      for (const el of items()) {
        const n = nameOf(el);
        if (!n || seen.has(n)) continue;
        batch.push(n);
      }
    } catch (e) { log('tarama hatası:', e.message); }

    if (!batch.length) {
      const before = items().length;
      try { await scrollDown(); } catch (e) {}
      if (await waitFor(() => items().length > before, 3000)) continue;
      log(`Tıkandı (${stalls + 1}/${CFG.maxStall}) → liste tazeleniyor...`);
      if (await refreshList()) { stalls++; continue; }
      break;
    }

    for (const name of batch) {
      if (done >= CFG.maxUnfollow || window.__UF_STOP) break;
      seen.add(name);
      scanned++;
      const el = rowOf(name);
      if (!el || isFollowsMe(el) || !btnOf(el)) continue;

      if (CFG.dryRun) { log('bırakılacak: @' + name); done++; continue; }

      if (await tryInList(name)) {
        done++; failsInRow = 0;
        log(`${done}. takipten çıkarıldı: @${name}`);
        await sleep(rand(CFG.minDelay, CFG.maxDelay));
      } else {
        retry.push(name);
        failsInRow++;
        log('şimdilik olmadı, sonra denenecek: @' + name);
        const t = toast();
        if (t) log('X bildirimi:', t.trim().slice(0, 120));
        if (failsInRow >= 3 && /hata|error|limit|yavaş/i.test(t)) {
          log(`Üst üste hata → ${CFG.cooldown / 1000} sn mola`);
          await sleep(CFG.cooldown);
          failsInRow = 0;
        }
      }
    }

    try { await scrollDown(); } catch (e) {}
    await sleep(600);
  }

  // ---- 2. tur: listede, daha sabırlı ----
  const pending = [...new Set([...saved, ...retry])];
  if (pending.length && !window.__UF_STOP) {
    log(`${pending.length} hesap 2. turda, yavaş denenecek...`);
    await sleep(2500);
    for (const name of pending) {
      if (done >= CFG.maxUnfollow || window.__UF_STOP) break;
      if (await tryInList(name, 5)) {
        done++;
        log(`${done}. takipten çıkarıldı (2. tur): @${name}`);
        await sleep(rand(1500, 2600));
      }
    }
  }

  // ---- 3. tur: profil sayfası üzerinden ----
  const left = pending.filter(n => {
    const el = rowOf(n);
    return el && btnOf(el);
  });
  if (left.length && !window.__UF_STOP) {
    log(`${left.length} hesap 3. turda profil sayfasından denenecek...`);
    let fixes = 0;
    for (const name of left) {
      if (fixes >= CFG.maxProfileFixes || done >= CFG.maxUnfollow || window.__UF_STOP) break;
      if (await tryViaProfile(name)) {
        done++; fixes++;
        log(`${done}. takipten çıkarıldı (profil): @${name}`);
        await sleep(rand(1200, 2200));
      } else {
        log('profilde de olmadı: @' + name);
      }
    }
  }

  const stillFailing = pending.filter(n => {
    const el = rowOf(n);
    return el && btnOf(el);
  });
  if (stillFailing.length) {
    sessionStorage.setItem('__UF_FAILED', JSON.stringify(stillFailing));
    log(`Hâlâ bırakılamayan ${stillFailing.length} hesap kaydedildi; bir sonraki çalıştırmada ilk sırada denenecek.`);
  } else {
    sessionStorage.removeItem('__UF_FAILED');
  }

  log(`Bitti → ${scanned} hesap tarandı, ${done} kişi takipten çıkarıldı.`);
})();
