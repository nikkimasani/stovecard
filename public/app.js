(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const app = $('#app');
  const root = document.documentElement;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  // ---------- theme ----------
  let theme = store.get('sc:theme', 'paper');
  let mode = store.get('sc:mode', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  function applyTheme() {
    root.dataset.theme = theme;
    if (mode === 'dark') root.dataset.mode = 'dark'; else delete root.dataset.mode;
    $('#themeSel').value = theme;
    $('#modeBtn').textContent = mode === 'dark' ? 'Light' : 'Dark';
  }
  $('#themeSel').addEventListener('change', (e) => { theme = e.target.value; store.set('sc:theme', theme); applyTheme(); });
  $('#modeBtn').addEventListener('click', () => { mode = mode === 'dark' ? 'light' : 'dark'; store.set('sc:mode', mode); applyTheme(); });
  applyTheme();

  // ---------- amounts ----------
  const FR = [[1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞']];
  function fmt(n) {
    if (n == null) return '';
    const whole = Math.floor(n + 1e-6), frac = n - whole;
    if (frac < 0.06) return String(whole || (n > 0 ? '⅛' : '0'));
    if (frac > 0.94) return String(whole + 1);
    let best = FR[0];
    for (const f of FR) if (Math.abs(f[0] - frac) < Math.abs(best[0] - frac)) best = f;
    if (Math.abs(best[0] - frac) > 0.04) return String(Math.round(n * 10) / 10);
    return (whole ? whole + ' ' : '') + best[1];
  }
  function parseAmt(s) {
    s = s.trim();
    if (!s) return null;
    const map = Object.fromEntries(FR.map(([v, ch]) => [ch, v]));
    let total = 0, ok = false;
    for (const part of s.replace(/([0-9])([⅛¼⅓⅜½⅝⅔¾⅞])/g, '$1 $2').split(/\s+/)) {
      if (map[part] != null) { total += map[part]; ok = true; }
      else if (/^\d+\/\d+$/.test(part)) { const [a, b] = part.split('/').map(Number); if (b) { total += a / b; ok = true; } }
      else if (/^\d*\.?\d+$/.test(part)) { total += parseFloat(part); ok = true; }
      else return NaN;
    }
    return ok ? total : NaN;
  }

  // ---------- layout: ingredients left, steps to the right, each step combining everything to its left ----------
  function layout(card) {
    const n = card.ingredients.length;
    const placed = [], occupied = new Set();
    card.steps.forEach((s, i) => {
      let lo = Infinity, hi = -1, c = 1;
      (s.after || []).forEach((j) => { c = Math.max(c, placed[j].col + 1); lo = Math.min(lo, placed[j].lo); hi = Math.max(hi, placed[j].hi); });
      (s.uses || []).forEach((k) => { lo = Math.min(lo, k); hi = Math.max(hi, k); });
      if (hi < 0) { lo = 0; hi = n - 1; }
      const free = (col) => { for (let r = lo; r <= hi; r++) if (occupied.has(col + ':' + r)) return false; return true; };
      while (!free(c)) c++;
      for (let r = lo; r <= hi; r++) occupied.add(c + ':' + r);
      placed.push({ col: c, lo, hi });
    });
    return placed;
  }

  // ---------- views ----------
  const route = () => {
    const m = location.pathname.match(/^\/v\/([\w-]{11})\/?$/);
    return m ? { name: 'card', id: m[1] } : { name: 'home' };
  };
  async function api(path, opts) {
    const r = await fetch(path, opts);
    let data = {};
    try { data = await r.json(); } catch { /* empty */ }
    return { ok: r.ok, status: r.status, data };
  }
  function go(path) { history.pushState({}, '', path); render(); window.scrollTo(0, 0); }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-link]');
    if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); go(a.getAttribute('href')); }
  });
  window.addEventListener('popstate', render);

  const SAMPLES = [
    ['Fettuccine Alfredo', 'https://www.youtube.com/watch?v=LPPcNPdq_j4'],
  ];

  async function renderHome() {
    $('#topTools').hidden = true;
    document.title = 'Stovecard: one card for any cooking video';
    app.innerHTML = `
      <section class="hero">
        <h1>Cook along with <em>any</em> recipe video, from one card.</h1>
        <p class="sub">Wet hands, no remote. Paste a YouTube cooking video and get every ingredient and step on a single page, with no rewatching.</p>
        <form class="make" id="makeForm">
          <input id="link" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste a YouTube link" aria-label="YouTube link" required>
          <button class="btn" id="makeBtn" type="submit">Make my card</button>
        </form>
        <p class="quota" id="quota"></p>
        <div id="msg"></div>
      </section>
      <section class="howto" aria-label="How it works">
        <div><b>Paste a link</b><span>Any public YouTube cooking video or Short, in any language.</span></div>
        <div><b>We take the notes</b><span>The video's written description is read and turned into steps.</span></div>
        <div><b>Cook along</b><span>Adjust amounts, pick colors, then print to PDF or save as an image.</span></div>
      </section>
      <h2 class="sec">Recently made cards</h2>
      <div class="recent" id="recent"><p class="empty">Loading…</p></div>`;

    $('#makeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      await make($('#link').value, $('#makeBtn'), $('#msg'));
    });
    const [st, rc] = await Promise.all([api('/api/status'), api('/api/recent')]);
    if (st.ok) {
      const q = $('#quota');
      if (q) q.textContent = st.data.configured === false ? 'The recipe reader is not set up on this server yet.' : `You can make ${st.data.remaining} more card${st.data.remaining === 1 ? '' : 's'} in the next 24 hours.`;
    }
    const box = $('#recent');
    if (!box) return;
    const list = (rc.ok && rc.data.cards) || [];
    box.innerHTML = list.length
      ? list.map((c) => `<a class="rc" href="/v/${esc(c.id)}" data-link><img loading="lazy" src="${esc(c.thumb)}" alt=""><div><b>${esc(c.title)}</b><small>${esc(c.channel)}</small></div></a>`).join('')
      : '<p class="empty">No cards yet. Yours will be the first.</p>';
  }

  async function make(link, btn, msgBox) {
    msgBox.innerHTML = '';
    const label = btn.textContent;
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Reading…';
    const r = await api('/api/card', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: link }) });
    btn.disabled = false; btn.textContent = label;
    if (r.ok && r.data.card) { go('/v/' + r.data.card.id); return; }
    msgBox.innerHTML = `<div class="msg" role="alert">${esc(r.data.message || 'Something went wrong. Please try again.')}</div>`;
  }

  // per-card edits live in this browser only
  const editKey = (id) => 'sc:edit:' + id;

  async function renderCard(id) {
    $('#topTools').hidden = false;
    app.innerHTML = '<p class="empty"><span class="spin"></span>Loading card…</p>';
    const r = await api('/api/card?id=' + id);
    if (!r.ok) {
      app.innerHTML = `<section class="hero"><h1>This card is not made yet.</h1><p class="sub">Make it from the video's description.</p><button class="btn" id="mk">Make this card</button><div id="msg"></div></section>`;
      $('#mk').addEventListener('click', () => make('https://www.youtube.com/watch?v=' + id, $('#mk'), $('#msg')));
      return;
    }
    const card = r.data.card;
    const saved = store.get(editKey(id), null);
    if (saved) { card.ingredients = saved.ingredients || card.ingredients; card.steps = saved.steps || card.steps; }
    document.title = card.title + ' · Stovecard';
    let scale = 1, editing = false;

    function draw() {
      const placed = layout(card);
      const cols = Math.max(...placed.map((p) => p.col));
      const rows = card.ingredients.length;
      const ings = card.ingredients.map((g, i) => {
        const a = g.amount == null ? '' : fmt(g.amount * scale);
        return `<div class="ing" style="grid-column:1;grid-row:${i + 1}"><span class="amt"><span data-k="amt" data-i="${i}" contenteditable="${editing}" inputmode="text">${esc(a)}</span>${g.unit ? ' <span data-k="unit" data-i="' + i + '" contenteditable="' + editing + '">' + esc(g.unit) + '</span>' : ''}${g.estimated ? '<small title="Estimated amount">*</small>' : ''}</span><span data-k="name" data-i="${i}" contenteditable="${editing}">${esc(g.name)}</span></div>`;
      }).join('');
      const steps = card.steps.map((s, i) => {
        const p = placed[i];
        const serve = i === card.steps.length - 1;
        return `<div class="step${serve ? ' serve' : ''}" style="grid-column:${p.col + 1};grid-row:${p.lo + 1} / ${p.hi + 2}"><h3><i>${i + 1}</i><span data-k="stitle" data-i="${i}" contenteditable="${editing}">${esc(s.title)}</span></h3><p data-k="stext" data-i="${i}" contenteditable="${editing}">${esc(s.text)}</p></div>`;
      }).join('');
      const hasEst = card.ingredients.some((g) => g.estimated);
      app.innerHTML = `
        <div class="card-head">
          <div><h1>${esc(card.title)}</h1><p>${esc(card.channel)}${card.serves ? ' · serves ' + Math.round(card.serves * scale) : ''}</p></div>
          <div class="tools">
            <div class="seg" role="group" aria-label="Scale amounts">${[0.5, 1, 2, 3].map((x) => `<button type="button" data-scale="${x}" aria-pressed="${x === scale}">${x === 0.5 ? '½' : x}×</button>`).join('')}</div>
            <button class="btn alt" id="editBtn" type="button">${editing ? 'Done' : 'Edit'}</button>
            <button class="btn alt" id="imgBtn" type="button">Save image</button>
            <button class="btn alt" id="pdfBtn" type="button">Print / PDF</button>
          </div>
        </div>
        <div class="sheet" id="sheet"><div class="grid" style="grid-template-columns:minmax(170px,230px) repeat(${cols}, minmax(150px,1fr));grid-template-rows:repeat(${rows},auto)">${ings}${steps}</div>
          ${hasEst ? '<p class="foot-note">* Estimated amount, not stated in the video. Adjust to taste.</p>' : ''}</div>
        <p class="src"><a class="btn alt" href="${esc(card.url)}" target="_blank" rel="noopener">Watch the original video</a><a class="btn alt" href="/" data-link>Make another card</a></p>`;
    }

    app.addEventListener('click', onClick);
    app.addEventListener('focusout', onEdit);
    function onClick(e) {
      const sc = e.target.closest('[data-scale]');
      if (sc) { scale = Number(sc.dataset.scale); draw(); return; }
      if (e.target.closest('#editBtn')) { editing = !editing; document.body.classList.toggle('editing', editing); draw(); return; }
      if (e.target.closest('#pdfBtn')) { window.print(); return; }
      if (e.target.closest('#imgBtn')) saveImage();
    }
    function onEdit(e) {
      const el = e.target.closest('[data-k]');
      if (!el || !editing) return;
      const i = Number(el.dataset.i), v = el.textContent.trim();
      const k = el.dataset.k;
      if (k === 'amt') {
        const n = parseAmt(v);
        if (v === '') card.ingredients[i].amount = null;
        else if (!Number.isNaN(n)) { card.ingredients[i].amount = n / scale; card.ingredients[i].estimated = false; }
      } else if (k === 'unit') card.ingredients[i].unit = v;
      else if (k === 'name') card.ingredients[i].name = v;
      else if (k === 'stitle') card.steps[i].title = v;
      else if (k === 'stext') card.steps[i].text = v;
      store.set(editKey(id), { ingredients: card.ingredients, steps: card.steps });
    }
    async function saveImage() {
      const btn = $('#imgBtn');
      const sheet = $('#sheet');
      try {
        btn.disabled = true;
        const bg = getComputedStyle(root).getPropertyValue('--panel').trim() || '#fff';
        const url = await window.htmlToImage.toPng(sheet, { pixelRatio: 2, backgroundColor: bg, style: { overflow: 'visible' }, width: sheet.scrollWidth, height: sheet.scrollHeight });
        const a = document.createElement('a');
        a.href = url; a.download = (card.title || 'recipe').replace(/[^\w ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.png';
        a.click();
      } catch { alert('Could not save the image. Use Print / PDF instead.'); }
      btn.disabled = false;
    }
    // remove listeners when navigating away
    const off = () => { app.removeEventListener('click', onClick); app.removeEventListener('focusout', onEdit); document.body.classList.remove('editing'); };
    renderCard.off = off;
    draw();
  }

  function render() {
    if (renderCard.off) { renderCard.off(); renderCard.off = null; }
    const r = route();
    if (r.name === 'card') renderCard(r.id); else renderHome();
  }

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  render();
})();
