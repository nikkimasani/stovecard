(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const app = $('#app');
  const root = document.documentElement;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  // ---------- light / dark ----------
  let mode = store.get('sc:mode', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  function applyMode() {
    if (mode === 'dark') root.dataset.mode = 'dark'; else delete root.dataset.mode;
    $('#modeBtn').textContent = mode === 'dark' ? 'Light' : 'Dark';
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = mode === 'dark' ? '#1a1612' : '#f4ecdd';
  }
  $('#modeBtn').addEventListener('click', () => { mode = mode === 'dark' ? 'light' : 'dark'; store.set('sc:mode', mode); applyMode(); });
  applyMode();
  const narrow = matchMedia('(max-width: 760px)');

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
    document.title = 'Stovecard: one card for any cooking video';
    app.innerHTML = `
      <section class="hero">
        <h1>One card for <em>any</em> cooking video.</h1>
        <p class="sub">Paste a YouTube link and get every ingredient and step on a single page. No pausing, no rewinding.</p>
        <form class="make" id="makeForm">
          <input id="link" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste a YouTube link" aria-label="YouTube link" required>
          <button class="btn" id="makeBtn" type="submit">Make my card</button>
        </form>
        <p class="quota" id="quota"></p>
        <div id="msg"></div>
      </section>
      <section class="steps3" aria-label="How it works">
        <div><span class="label">01</span><b>Paste a link</b><span class="t">Any public cooking video or Short, in any language.</span></div>
        <div><span class="label">02</span><b>We read the recipe</b><span class="t">From the written description, or the captions when there is none.</span></div>
        <div><span class="label">03</span><b>Cook along</b><span class="t">Scale amounts, edit anything, then print or save as an image.</span></div>
      </section>
      <h2 class="sec">Recently made</h2>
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
      ? list.map((c) => `<a class="rc" href="/v/${esc(c.id)}" data-link><img loading="lazy" src="${esc(c.thumb)}" alt=""><b>${esc(c.title)}</b><small>${esc(c.channel)}</small></a>`).join('')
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
    app.innerHTML = '<p class="empty"><span class="spin"></span>Loading card…</p>';
    const r = await api('/api/card?id=' + id);
    if (!r.ok) {
      app.innerHTML = `<section class="hero"><h1>This card is not made yet.</h1><p class="sub">Make it from the video.</p><button class="btn" id="mk">Make this card</button><div id="msg"></div></section>`;
      $('#mk').addEventListener('click', () => make('https://www.youtube.com/watch?v=' + id, $('#mk'), $('#msg')));
      return;
    }
    const card = r.data.card;
    const saved = store.get(editKey(id), null);
    if (saved) { card.ingredients = saved.ingredients || card.ingredients; card.steps = saved.steps || card.steps; }
    document.title = card.title + ' · Stovecard';
    let scale = 1, editing = false;

    const ingHtml = (g, i) => {
      const a = g.amount == null ? '' : fmt(g.amount * scale);
      return `<span class="amt"><span data-k="amt" data-i="${i}" contenteditable="${editing}" inputmode="text">${esc(a)}</span>${g.unit ? ' <span data-k="unit" data-i="' + i + '" contenteditable="' + editing + '">' + esc(g.unit) + '</span>' : ''}${g.estimated ? '<small title="Estimated amount">*</small>' : ''}</span><span data-k="name" data-i="${i}" contenteditable="${editing}">${esc(g.name)}</span>`;
    };
    const stepText = (s, i) => `<span data-k="stitle" data-i="${i}" contenteditable="${editing}">${esc(s.title)}</span>`;
    const stepBody = (s, i) => `<span data-k="stext" data-i="${i}" contenteditable="${editing}">${esc(s.text)}</span>`;

    function sheetGrid() {
      const placed = layout(card);
      const cols = Math.max(...placed.map((p) => p.col));
      const rows = card.ingredients.length;
      const ings = card.ingredients.map((g, i) => `<div class="ing" style="grid-column:1;grid-row:${i + 1}">${ingHtml(g, i)}</div>`).join('');
      const steps = card.steps.map((s, i) => {
        const p = placed[i];
        const serve = i === card.steps.length - 1;
        return `<div class="step${serve ? ' serve' : ''}" style="grid-column:${p.col + 1};grid-row:${p.lo + 1} / ${p.hi + 2}"><span class="n">Step ${i + 1}</span><h3>${stepText(s, i)}</h3><p>${stepBody(s, i)}</p></div>`;
      }).join('');
      return `<div class="grid" style="grid-template-columns:minmax(200px,260px) repeat(${cols}, minmax(190px,1fr));grid-template-rows:repeat(${rows},auto)">${ings}${steps}</div>`;
    }

    function sheetStack() {
      const used = new Set();
      card.steps.forEach((s) => (s.uses || []).forEach((k) => used.add(k)));
      const blocks = card.steps.map((s, i) => {
        const li = (s.uses || []).map((k) => `<li>${ingHtml(card.ingredients[k], k)}</li>`).join('');
        const comb = (s.after || []).length ? `<p class="comb">Combine ${(() => { const n = s.after.map((j) => j + 1); return n.length === 1 ? 'step ' + n[0] : 'steps ' + n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; })()}</p>` : '';
        return `<section class="sstep"><span class="n">Step ${i + 1}</span><h3>${stepText(s, i)}</h3>${comb}${li ? `<ul>${li}</ul>` : ''}<p>${stepBody(s, i)}</p></section>`;
      }).join('');
      const rest = card.ingredients.map((g, i) => [g, i]).filter(([, i]) => !used.has(i));
      const extra = rest.length ? `<section class="sstep"><span class="n">Also needed</span><ul>${rest.map(([g, i]) => `<li>${ingHtml(g, i)}</li>`).join('')}</ul></section>` : '';
      return `<div class="stack">${blocks}${extra}</div>`;
    }

    function draw() {
      const hasEst = card.ingredients.some((g) => g.estimated);
      app.innerHTML = `
        <div class="card-head">
          <div><span class="label">${esc(card.channel)}${card.serves ? ' · Serves ' + Math.round(card.serves * scale) : ''}</span><h1>${esc(card.title)}</h1></div>
          <div class="tools">
            <div class="seg" role="group" aria-label="Scale amounts">${[0.5, 1, 2, 3].map((x) => `<button type="button" data-scale="${x}" aria-pressed="${x === scale}">${x === 0.5 ? '½' : x}×</button>`).join('')}</div>
            <button class="btn alt" id="editBtn" type="button">${editing ? 'Done' : 'Edit'}</button>
            <button class="btn alt" id="imgBtn" type="button">Save image</button>
            <button class="btn alt" id="pdfBtn" type="button">Print / PDF</button>
          </div>
        </div>
        <div class="sheet" id="sheet">${narrow.matches ? sheetStack() : sheetGrid()}
          ${hasEst ? '<p class="foot-note">* Estimated amount, not stated in the video. Adjust to taste.</p>' : ''}</div>
        <p class="src"><a class="btn alt" href="${esc(card.url)}" target="_blank" rel="noopener">Watch the original video</a><a class="btn alt" href="/" data-link>Make another card</a></p>`;
    }
    const onResize = () => { if (!editing) draw(); };
    narrow.addEventListener('change', onResize);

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
        const bg = getComputedStyle(root).getPropertyValue('--surface').trim() || '#fff';
        const url = await window.htmlToImage.toPng(sheet, { pixelRatio: 2, backgroundColor: bg, style: { overflow: 'visible' }, width: sheet.scrollWidth, height: sheet.scrollHeight });
        const a = document.createElement('a');
        a.href = url; a.download = (card.title || 'recipe').replace(/[^\w ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.png';
        a.click();
      } catch { alert('Could not save the image. Use Print / PDF instead.'); }
      btn.disabled = false;
    }
    // remove listeners when navigating away
    const off = () => { narrow.removeEventListener('change', onResize); app.removeEventListener('click', onClick); app.removeEventListener('focusout', onEdit); document.body.classList.remove('editing'); };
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
