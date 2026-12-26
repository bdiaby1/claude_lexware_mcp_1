// Kleine Helfer im Browser. Die App funktioniert auch ohne dieses Skript.

(() => {
  const all = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // --- Menü und Suche: Tastenkürzel ---
  const drawer = document.getElementById('nav-open');
  const search = document.querySelector('[data-search]');
  const hint = document.querySelector('[data-kbd]');
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  if (search && hint) {
    hint.textContent = mac ? '\u2318K' : 'Strg K';
    hint.hidden = false;
  }
  document.addEventListener('keydown', (e) => {
    // Esc schließt das Menü auf dem Handy.
    if (e.key === 'Escape' && drawer && drawer.checked) {
      drawer.checked = false;
      return;
    }
    // Strg+K oder Cmd+K springt in die Suche.
    if (search && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (drawer && window.matchMedia('(max-width: 900px)').matches) drawer.checked = true;
      search.focus();
      search.select();
    }
  });

  // --- Gebietsauswahl: "Ganz Land" und einzelne Regionen schließen sich aus ---
  for (const area of all('[data-area]')) {
    const whole = area.querySelector('[data-area-all]');
    const ones = all('[data-area-one]', area);
    if (!whole) continue;
    whole.addEventListener('change', () => {
      if (whole.checked) for (const o of ones) o.checked = false;
    });
    for (const o of ones) {
      o.addEventListener('change', () => {
        if (o.checked) whole.checked = false;
      });
    }
  }

  // --- Rückfragen vor Aktionen, die sich nicht zurücknehmen lassen ---
  for (const form of all('form[data-confirm]')) {
    form.addEventListener('submit', (e) => {
      if (e.submitter && e.submitter.hasAttribute('data-confirm-btn')) return;
      if (!window.confirm(form.dataset.confirm)) e.preventDefault();
    });
  }
  for (const btn of all('[data-confirm-btn]')) {
    btn.addEventListener('click', (e) => {
      if (!window.confirm(btn.dataset.confirmBtn)) e.preventDefault();
    });
  }

  // --- Kopieren ---
  for (const btn of all('[data-copy]')) {
    btn.addEventListener('click', async () => {
      const row = btn.closest('.copyrow');
      const input = row && row.querySelector('[data-copy-source]');
      if (!input) return;
      input.select();
      let done = false;
      try {
        await navigator.clipboard.writeText(input.value);
        done = true;
      } catch {
        try {
          done = document.execCommand('copy');
        } catch {
          done = false;
        }
      }
      const label = btn.querySelector('span');
      if (label && done) {
        const old = label.textContent;
        label.textContent = 'Kopiert';
        setTimeout(() => {
          label.textContent = old;
        }, 2000);
      }
    });
  }

  // --- Wunschliste aus einer Datei lesen. Die Datei bleibt im Browser, bis das Formular gesendet wird. ---
  const HEADER = /^(firma|firmenname|unternehmen|company|name|account|kunde)$/i;
  for (const file of all('[data-watch-file]')) {
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      const form = file.closest('form');
      const target = form && form.querySelector('[data-watch-target]');
      if (!f || !target) return;
      const text = await f.text();
      const names = [];
      for (const line of text.split(/\r?\n/)) {
        const first = line.split(/[;,\t]/)[0].replace(/^\uFEFF/, '').replace(/^["'\s]+|["'\s]+$/g, '');
        if (!first || (names.length === 0 && HEADER.test(first))) continue;
        names.push(first);
      }
      const before = target.value.trim();
      target.value = (before ? `${before}\n` : '') + names.join('\n');
      file.value = '';
      target.focus();
    });
  }

  // --- Prüfung: neues oder bestehendes Projekt ---
  const review = document.querySelector('[data-review]');
  if (review) {
    const box = review.querySelector('[data-new-project]');
    const note = review.querySelector('[data-existing-note]');
    const choices = all('[data-project-choice]', review);
    const locked = Boolean(review.querySelector('fieldset[disabled]'));
    const sync = () => {
      const picked = choices.find((c) => c.checked);
      const isNew = !picked || picked.value === 'neu';
      if (box) {
        box.hidden = !isNew;
        if (!locked) for (const el of all('input, select, textarea', box)) el.disabled = !isNew;
      }
      if (note) note.hidden = isNew;
    };
    for (const c of choices) c.addEventListener('change', sync);
    sync();

    const kind = review.querySelector('[data-kind]');
    const hint = review.querySelector('[data-next-default]');
    const data = document.querySelector('[data-next-steps]');
    if (kind && hint && data) {
      let map = null;
      try {
        map = JSON.parse(data.textContent);
      } catch {
        map = null;
      }
      const show = () => {
        const phase = map && map.kinds[kind.value];
        hint.textContent = phase ? `Standard: ${map.steps[phase]}` : '';
      };
      kind.addEventListener('change', show);
    }
  }
})();
