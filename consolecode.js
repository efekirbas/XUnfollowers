(async () => {
  // ---- ayarlar ----
  const CFG = {
    dryRun: false,        // true yaparsan hiçbir şeyi bırakmaz, sadece listeler
    maxUnfollow: 500,     // en fazla kaç kişi bırakılsın
    minDelay: 900,        // iki işlem arası min bekleme (ms)
    maxDelay: 1800,
    scrollWait: 1200,
    maxEmptyScrolls: 6,
  };

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const log = (...a) => console.log('%c[unfollow]', 'color:#1d9bf0;font-weight:bold', ...a);

  const SEL_BTN = 'button[aria-label*="takibi bırak" i], button[aria-label*="unfollow" i]';
  const btnOf = el => el.querySelector(SEL_BTN);
  const isFollowsMe = el => /seni takip ediyor|follows you/i.test(el.textContent);
  const nameOf = el => {
    const a = el.querySelector('a[href^="/"]');
    return a ? a.getAttribute('href').slice(1) : '?';
  };
  const entries = () => [...document.querySelectorAll('div[role="link"]')].filter(e => btnOf(e));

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
  log('Başladı. Durdurmak için konsola window.__UF_STOP = true yaz.');

  let done = 0, scanned = 0, empty = 0;
  const seen = new Set();

  while (done < CFG.maxUnfollow && empty < CFG.maxEmptyScrolls && !window.__UF_STOP) {
    const batch = entries().filter(e => !seen.has(e));

    if (!batch.length) {
      window.scrollTo(0, document.documentElement.scrollHeight);
      await sleep(CFG.scrollWait);
      empty++;
      continue;
    }
    empty = 0;

    for (const el of batch) {
      seen.add(el);
      if (done >= CFG.maxUnfollow || window.__UF_STOP) break;
      scanned++;
      if (isFollowsMe(el)) continue;

      const btn = btnOf(el);
      if (!btn || btn.disabled) continue;

      const name = nameOf(el);
      el.scrollIntoView({ block: 'center' });
      await sleep(rand(150, 350));

      if (CFG.dryRun) { log('bırakılacak: @' + name); done++; continue; }

      btn.click();
      const ok = await confirmDialog();
      if (!ok) { log('onay penceresi çıkmadı, atlandı: @' + name); continue; }
      done++;
      log(`${done}. takipten çıkarıldı: @${name}`);
      await sleep(rand(CFG.minDelay, CFG.maxDelay));
    }

    window.scrollTo(0, document.documentElement.scrollHeight);
    await sleep(CFG.scrollWait);
  }

  log(`Bitti → ${scanned} hesap tarandı, ${done} kişi takipten çıkarıldı.`);
})();
