(async () => {
  const CFG = {
    dryRun: false,
    maxUnfollow: 500,
    minDelay: 900,
    maxDelay: 1800,
    maxTries: 2,               // ana turda normal deneme hakkı
    maxRepeat: 6,              // tıkanınca aynı hesaba verilen ek deneme
    maxStall: 8,
    maxProfileFixes: 40,
    cooldown: 45000,
    maxRuntimeMs: 90 * 60 * 1000,
    topFirst: true,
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
  const rowOf = name => {
    const a = [...document.querySelectorAll(`a[href="/${name}"], a[href="/${name}/"]`)]
      .find(x => x.closest('li[data-index]'));
    return a ? a.closest('li[data-index]').querySelector('div[role="link"]') : null;
  };
  const maxIdx = () => [...document.querySelectorAll('li[data-index]')]
    .reduce((m, li) => Math.max(m, +li.dataset.index || 0), 0);
  const anyUnfollowable = () => items().some(el => btnOf(el) && !doneSet.has(nameOf(el)));

  const noDialog = () => waitFor(() => !dlgNow(), 4000);
  async function closeDialogs() {
    if (dlgNow()) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
      await noDialog();
    }
  }

  async function scrollDown() {
    const el = sc();
    for (let i = 0; i < 6; i++) {
      el.scrollTop += Math.round(window.innerHeight * 0.55);
      await sleep(rand(120, 200));
    }
    el.scrollTop = el.scrollHeight;
    await sleep(350);
    el.scrollTop = el.scrollHeight - window.innerHeight * 0.45;
    await sleep(300);
    el.scrollTop = el.scrollHeight;
    await sleep(300);
  }

  // sanal listeyi üstte yeniden çizmeye zorla
  async function kickTop() {
    const el = sc();
    for (let i = 0; i < 3; i++) {
      el.scrollTop = 0;
      await sleep(160);
      el.scrollTop = Math.round(window.innerHeight * 0.5);
      await sleep(160);
    }
    el.scrollTop = 0;
    await sleep(500);
  }

  async function clickMore() {
    const b = [...document.querySelectorAll('button, div[role="button"]')]
      .find(x => x.offsetParent !== null &&
        /daha fazla göster|daha fazla yükle|show more|load more|yeniden dene|retry/i.test(x.textContent));
    if (!b) return false;
    b.click();
    await sleep(1200);
    return true;
  }

  // 'progress' | 'same' | 'fail'
  async function refreshList() {
    await closeDialogs();
    const before = new Set(items().map(nameOf).filter(Boolean));

    // 1) aktif sekmeyi yeniden tıkla (followers'a hiç gitmeden)
    const active = tabTo(exact);
    if (active) active.click();
    await sleep(1600);

    // 2) hâlâ following'de değilsek ya da hiç satır yoksa diğer sekmeye uğra
    if (!onFollowing() || !items().length) {
      const other = tabTo('/' + me + '/followers');
      const back = tabTo(exact);
      if (other && back) { other.click(); await sleep(1500); back.click(); }
    }

    if (!await waitFor(onFollowing, 12000)) {
      const t = tabTo(exact);
      if (t) t.click();
      if (!await waitFor(onFollowing, 8000)) return 'fail';
    }

    await sleep(1000);
    await kickTop();

    // 3) gerçekten takibi bırakılabilir bir satır çizilene kadar bekle
    if (!await waitFor(anyUnfollowable, 15000)) {
      await kickTop();
      if (!await waitFor(anyUnfollowable, 8000)) return 'fail';
    }

    const fresh = items().map(nameOf).filter(n => n && !before.has(n)).length;
    return fresh > 0 ? 'progress' : 'same';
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

  if (!await waitFor(() => items().length, 15000)) { log('Liste yüklenmedi.'); return; }
  window.scrollTo(0, 0);
  await sleep(900);

  const saved = JSON.parse(sessionStorage.getItem('__UF_FAILED') || '[]');
  if (saved.length) log(`Önceki turdan ${saved.length} hesap bekliyor.`);
  sessionStorage.removeItem('__UF_FAILED');

  window.__UF_STOP = false;
  const t0 = Date.now();
  const tries = new Map();
  const doneSet = new Set();
  let done = 0, scanned = 0, stalls = 0, failsInRow = 0;
  const retry = [];

  // önce denenmemişler; yoksa en az denenmişler (ek deneme hakkıyla)
  const buildBatch = () => {
    const fresh = [], rep = [];
    for (const el of items()) {
      const n = nameOf(el);
      if (!n || doneSet.has(n) || !btnOf(el)) continue;
      const t = tries.get(n) || 0;
      if (t < CFG.maxTries) fresh.push(n);
      else if (t < CFG.maxTries + CFG.maxRepeat) rep.push([n, t]);
    }
    if (fresh.length) return fresh;
    return rep.sort((a, b) => a[1] - b[1]).map(x => x[0]);
  };

  log('Başladı. Durdurmak için: window.__UF_STOP = true');

  while (done < CFG.maxUnfollow && stalls < CFG.maxStall &&
         Date.now() - t0 < CFG.maxRuntimeMs && !window.__UF_STOP) {

    const batch = buildBatch();

    if (!batch.length) {
      // ekranda hâlâ butonlu satır var mı? varsa tıkanma sayma, aşağı it
      if (anyUnfollowable()) {
        const beforeIdx = maxIdx();
        await scrollDown();
        if (!await waitFor(() => maxIdx() > beforeIdx, 3000) && !anyUnfollowable()) {
          // gerçekten yeni satır yok
        } else if (anyUnfollowable()) { continue; }
      }

      const beforeCount = items().length;
      let grew = !!await waitFor(() => items().length > beforeCount, 1500);
      if (!grew && await clickMore()) grew = !!await waitFor(() => items().length > beforeCount, 3500);
      if (grew) { stalls = 0; continue; }

      const r = await refreshList();
      if (r === 'progress') { log('Liste tazelendi, yeni hesaplar geldi.'); stalls = 0; continue; }
      if (r === 'fail') log('Liste tazelenemedi.');

      stalls++;
      log(`İlerleme yok (${stalls}/${CFG.maxStall})`);
      if (stalls >= CFG.maxStall) { log('Israrla tıkandı, duruyorum.'); break; }
      const wait = stalls <= 1 ? 5000 : stalls === 2 ? 15000 : CFG.cooldown;
      log(`${Math.round(wait / 1000)} sn mola...`);
      await sleep(wait);
      continue;
    }

    stalls = 0;

    for (const name of batch) {
      if (done >= CFG.maxUnfollow || window.__UF_STOP) break;
      const t = (tries.get(name) || 0) + 1;
      tries.set(name, t);
      scanned++;
      const el = rowOf(name);
      if (!el || isFollowsMe(el) || !btnOf(el)) continue;

      if (CFG.dryRun) { log('bırakılacak: @' + name); done++; doneSet.add(name); continue; }

      const ok = t > CFG.maxTries ? await tryInList(name, 5) : await tryInList(name);
      if (ok) {
        done++; doneSet.add(name); failsInRow = 0;
        log(`${done}. takipten çıkarıldı${t > CFG.maxTries ? ' (tekrar)' : ''}: @${name}`);
        await sleep(rand(CFG.minDelay, CFG.maxDelay));
      } else {
        if (t === CFG.maxTries) retry.push(name);
        failsInRow++;
        log('şimdilik olmadı, sonra denenecek: @' + name);
        const msg = toast();
        if (msg) log('X bildirimi:', msg.trim().slice(0, 120));
        if (failsInRow >= 3 && /hata|error|limit|yavaş/i.test(msg)) {
          log(`Üst üste hata → ${CFG.cooldown / 1000} sn mola`);
          await sleep(CFG.cooldown);
          failsInRow = 0;
        }
      }
    }

    if (!CFG.topFirst) { await scrollDown(); }
    await sleep(CFG.topFirst ? 500 : 600);
  }

  const pending = [...new Set([...saved, ...retry])].filter(n => !doneSet.has(n));
  if (pending.length && !window.__UF_STOP) {
    log(`${pending.length} hesap 2. turda, yavaş denenecek...`);
    await sleep(2500);
    for (const name of pending) {
      if (done >= CFG.maxUnfollow || window.__UF_STOP) break;
      if (await tryInList(name, 5)) {
        done++; doneSet.add(name);
        log(`${done}. takipten çıkarıldı (2. tur): @${name}`);
        await sleep(rand(1500, 2600));
      }
    }
  }

  const left = pending.filter(n => { const el = rowOf(n); return el && btnOf(el); });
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
    if (doneSet.has(n)) return false;
    const el = rowOf(n);
    return el && btnOf(el);
  });
  if (stillFailing.length) {
    sessionStorage.setItem('__UF_FAILED', JSON.stringify(stillFailing));
    log(`Hâlâ bırakılamayan ${stillFailing.length} hesap kaydedildi; sonraki çalıştırmada ilk sırada denenecek.`);
  } else {
    sessionStorage.removeItem('__UF_FAILED');
  }

  log(`Bitti → ${scanned} hesap tarandı, ${done} kişi takipten çıkarıldı.`);
})();
