/* Game UI and render loop. Uses CafeEngine (replay logic), CafeWorld (map) and
 * CafeCharacters (sprites). Data comes from data/*.js written by the converter. */
(function () {
  'use strict';
  const { Replay, fmtTime, fmtDuration, FACE_TEXT } = window.CafeEngine;
  const { World, T } = window.CafeWorld;
  const Chars = window.CafeCharacters;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const first = (n) => (n || '').split(' ')[0];
  const whoClass = (n) => ({ Bernard: 'b', Dolores: 'd', Maeve: 'm' }[first(n)] || '');
  const tag = (k) => ({ recorded: '<span class="tag rec">RECORDED</span>', inferred: '<span class="tag inf">INFERRED</span>', unavailable: '<span class="tag na">UNAVAILABLE</span>' }[k] || '');
  const valTag = (v) => (v === null || v === undefined ? '<span class="val zero">n/a</span>' : `<span class="val ${v > 0 ? 'pos' : v < 0 ? 'neg' : 'zero'}">${v > 0 ? '+' : ''}${v}</span>`);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('cafeReplay.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('cafeReplay.' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };

  const S = {
    replay: null, runId: null, p: 0, playing: false, speed: 60, condensed: false,
    zoom: 3, cam: { x: 0, y: 0 }, follow: false, selected: 'Dolores Abernathy',
    opts: { expr: true, emoji: true, trail: false, bubbles: true, reducedMotion: false },
    lastFrame: 0, lastStepUI: -1, lastConvId: null, lastLineIdx: -1, histIndex: -1, endShown: false,
    filters: new Set(['conversation', 'activity', 'session', 'gap', 'staging', 'end', 'memorychat']),
  };
  let world = null, canvas, g, dpr = 1;

  /* ------------------------------------------------------------ errors */
  function fatal(title, html) {
    const el = $('fatal');
    el.innerHTML = `<h2>${esc(title)}</h2>${html}`;
    el.hidden = false;
  }
  function convertHelp() {
    return `<p>Generate the replay data from your assignment ZIP (Windows PowerShell, inside the <code>cafe_replay_game</code> folder):</p>
      <pre>python converter\\convert_runs.py "..\\Agentic_LLM_Assignment_4_Final_Nov2026.zip"</pre>
      <p>Then reload this page. See README.md for details.</p>`;
  }

  /* ------------------------------------------------------------ boot */
  function boot() {
    const R = window.CAFE_REPLAY;
    if (window.__dataMissing || !R || !R.index || !R.map) {
      fatal('Replay data not found', `<p>Missing: <code>${esc((window.__dataMissing || ['data/index.js or data/map.js']).join(', '))}</code>.</p>` + convertHelp());
      return;
    }
    if (!R.index.length) { fatal('No runs were converted', '<p><code>data/index.js</code> lists no runs. Check <code>data/conversion_report.json</code>.</p>' + convertHelp()); return; }
    try { world = new World(R.map); world.render(); } catch (e) { fatal('Map could not be drawn', `<p>${esc(e.message)}</p>` + convertHelp()); return; }
    canvas = $('stage'); g = canvas.getContext('2d');
    S.opts.reducedMotion = store.get('reducedMotion', window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    S.opts.expr = store.get('expr', true);
    S.speed = store.get('speed', 60);
    $('optMotion').checked = S.opts.reducedMotion; $('optExpr').checked = S.opts.expr; $('speed').value = String(S.speed);
    if (store.get('large', false)) { document.body.classList.add('large'); $('optLarge').checked = true; }
    buildAgentStrip(); buildFilters(); bindUI(); buildRunCards();
    const fromUrl = new URLSearchParams(location.search).get('run');
    const want = [fromUrl, store.get('run', null), R.index[0].id].find((id) => id && R.index.some((r) => r.id === id));
    loadRun(want);
    requestAnimationFrame(frame);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script'); s.src = src; s.onload = resolve;
      s.onerror = () => reject(new Error(`Could not load ${src}`)); document.body.appendChild(s);
    });
  }

  async function loadRun(id) {
    const entry = window.CAFE_REPLAY.index.find((r) => r.id === id);
    if (!entry) { showBanner(`Run "${id}" is not in data/index.js.`, 6000); return; }
    $('loading').hidden = false; S.playing = false; updatePlay();
    try {
      if (!window.CAFE_REPLAY.runs[id]) await loadScript(entry.file);
      const data = window.CAFE_REPLAY.runs[id];
      if (!data) throw new Error(`${entry.file} loaded but did not define run "${id}".`);
      S.replay = new Replay(data);
    } catch (e) {
      $('loading').hidden = true;
      const probs = e.problems ? '<ul>' + e.problems.map((p) => `<li>${esc(p)}</li>`).join('') + '</ul>' : '';
      fatal(`Run "${id}" could not be loaded`, `<p>${esc(e.message)}</p>${probs}` + convertHelp() + '<p><button class="btn" onclick="location.reload()">Reload</button></p>');
      return;
    }
    S.runId = id; store.set('run', id);
    S.p = 0; S.endShown = false; S.lastStepUI = -1; S.lastConvId = null; S.lastLineIdx = -1; S.histIndex = -1;
    $('endCard').hidden = true;
    for (const d of world.doors) d.open = 0;
    const r = S.replay.run;
    $('runLabel').innerHTML = `<b>${esc(r.meta.exercise)}</b> · ${esc(r.meta.title)} · <span class="muted">${esc(r.meta.model)}</span> · recorded ${fmtTime(S.replay.firstTime)}–${fmtTime(S.replay.lastTime)}`;
    document.title = `${r.meta.title} · Hobbs Café Replay`;
    const sc = $('scrub'); sc.max = String(S.replay.n - 1); sc.step = 'any'; sc.value = '0';
    buildScrubMarks(); buildHistory(); renderRunInfo(); buildRunCards();
    viewCafe(); $('loading').hidden = true;
    showBanner(`Loaded ${r.meta.exercise}: ${r.meta.title}. Separate timeline — not connected to other runs.`, 4000);
    updateAll(true);
  }

  /* ------------------------------------------------------------ loop */
  function frame(now) {
    // Real elapsed time, so literal speeds stay exact even when frames are slow.
    // Capped at 5 s so a backgrounded tab does not leap ahead when it wakes.
    const dt = Math.min(5, (now - (S.lastFrame || now)) / 1000); S.lastFrame = now;
    if (S.replay && S.playing) {
      const before = S.p;
      S.p = advance(S.replay, S.p, dt, S.speed, S.condensed);
      crossingNotices(before, S.p);
      if (S.p >= S.replay.n - 1) { S.p = S.replay.n - 1; S.playing = false; updatePlay(); showEnd(); }
    }
    if (S.replay) { draw(now); updateAll(false); }
    requestAnimationFrame(frame);
  }

  function advance(R, p, dt, speed, condensed) { return R.advance(p, dt, speed, condensed); }

  function crossingNotices(a, b) {
    const R = S.replay;
    for (const gap of R.run.gaps || []) {
      if (a < gap[0] + 1 && b >= gap[0] + 0.02 && a <= gap[0] + 1) {
        showBanner(`<span class="tag na">UNAVAILABLE</span> No records from ${fmtTime(gap[2])} to ${fmtTime(gap[3])} (${fmtDuration(gap[3] - gap[2])}). The server skipped this sleeping period; the replay jumps across it.`, 6000);
      }
    }
    const openStep = R.events.find((e) => e.kind === 'staging');
    if (openStep && a < openStep.step && b >= openStep.step) {
      showBanner('<span class="tag inf">STAGING</span> 08:00 — the café sign turns to OPEN. This is visual staging based on the 08:00 work start in the saved daily plans; no door-opening event is recorded.', 6500);
    }
  }

  /* ------------------------------------------------------------ camera */
  function resize() {
    dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
  }
  function viewCafe() {
    const b = world.cafe;
    S.follow = false; $('followBtn').setAttribute('aria-pressed', 'false');
    S.cam.x = (b.x0 + b.x1 + 1) / 2 * T; S.cam.y = (b.y0 - 2 + b.y1 + 2) / 2 * T;
    fitZoom((b.x1 - b.x0 + 5) * T, (b.y1 - b.y0 + 9) * T);
  }
  function viewTown() {
    const R = S.replay; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (const a of R.agents) { const p = R.run.positions[a]; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); } }
    S.follow = false; $('followBtn').setAttribute('aria-pressed', 'false');
    S.cam.x = (x0 + x1 + 1) / 2 * T; S.cam.y = (y0 + y1 + 1) / 2 * T;
    fitZoom((x1 - x0 + 6) * T, (y1 - y0 + 6) * T);
    S.view = 'town';
  }
  function fitZoom(w, h) {
    resize();
    const z = Math.min(canvas.clientWidth / w, canvas.clientHeight / h);
    S.zoom = Math.max(0.4, Math.min(6, Math.floor(z * 8) / 8));
    S.view = 'cafe';
  }
  function setZoom(z, anchor) {
    const old = S.zoom; S.zoom = Math.max(0.5, Math.min(8, z));
    if (anchor) { // keep the world point under the cursor fixed
      S.cam.x = anchor.wx - (anchor.wx - S.cam.x) * old / S.zoom;
      S.cam.y = anchor.wy - (anchor.wy - S.cam.y) * old / S.zoom;
    }
  }
  function screenToWorld(sx, sy) {
    return { wx: S.cam.x + (sx - canvas.clientWidth / 2) / S.zoom, wy: S.cam.y + (sy - canvas.clientHeight / 2) / S.zoom };
  }
  function worldToScreen(wx, wy) {
    return { x: (wx - S.cam.x) * S.zoom + canvas.clientWidth / 2, y: (wy - S.cam.y) * S.zoom + canvas.clientHeight / 2 };
  }

  /* ------------------------------------------------------------ draw */
  function agentDrawPositions(states) {
    // INFERRED: agents sharing a tile are nudged apart so both stay visible.
    const out = states.map((s) => ({ s, fx: (s.x + 0.5) * T, fy: (s.y + 1) * T - 2 }));
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      if (Math.abs(out[i].fx - out[j].fx) < 6 && Math.abs(out[i].fy - out[j].fy) < 6) { out[i].fx -= 4; out[j].fx += 4; }
    }
    return out;
  }

  function draw(now) {
    resize();
    const R = S.replay, p = S.p;
    const states = R.agents.map((a) => R.agentState(a, p, { disabled: !S.opts.expr }));
    const sel = states.find((s) => s.name === S.selected);
    if (S.follow && sel) {
      const tx = (sel.x + 0.5) * T, ty = (sel.y + 0.5) * T, k = S.opts.reducedMotion ? 1 : 0.15;
      S.cam.x += (tx - S.cam.x) * k; S.cam.y += (ty - S.cam.y) * k;
    }
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#101418'; g.fillRect(0, 0, cw, ch);
    const z = S.zoom;
    g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (cw / 2 - S.cam.x * z), dpr * (ch / 2 - S.cam.y * z));
    g.drawImage(world.canvas, 0, 0);
    const simT = R.timeAt(p);
    const brewing = states.some((s) => s.pose === 'brew' && world._inCafeBox(Math.round(s.x), Math.round(s.y)));
    world.drawDynamic(g, states.map((s) => ({ x: s.x, y: s.y })), simT, { reducedMotion: S.opts.reducedMotion, brewing, realTime: now });

    if (S.opts.trail && sel) {
      const pos = R.run.positions[sel.name];
      g.fillStyle = 'rgba(255,240,150,0.75)';
      for (let i = Math.max(0, sel.step - 180); i <= sel.step; i += 1) g.fillRect(pos[2 * i] * T + 7, pos[2 * i + 1] * T + 7, 2, 2);
    }

    const conv = R.conversationAt(p);
    const lineIdx = conv ? R.lineIndexAt(conv, p) : -1;
    const speaker = conv ? conv.lines[lineIdx][0] : null;
    const placed = agentDrawPositions(states).sort((a, b) => a.fy - b.fy);
    for (const { s, fx, fy } of placed) {
      if (s.name === S.selected) {
        g.fillStyle = 'rgba(255,214,90,0.55)';
        g.fillRect(Math.round(fx - 7), Math.round(fy - 1), 14, 3);
      }
      const listening = conv && conv.participants.includes(s.name) && speaker !== s.name;
      Chars.draw(g, s.name, fx, fy, {
        dir: s.dir, pose: s.pose, face: s.expression.face, walkPhase: s.pose === 'walk' ? (S.opts.reducedMotion ? 0 : (p % 1) * 2 + (now / 600) % 1) : 0,
        speaking: speaker === s.name && S.playing && !S.opts.reducedMotion, t: now,
        nod: listening && !S.opts.reducedMotion && S.playing && Math.floor(now / 900) % 3 === 0 ? 1 : 0,
        reducedMotion: S.opts.reducedMotion,
      });
    }

    // Night tint (visual only)
    const dark = World.darkness(simT);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (dark > 0) { g.fillStyle = `rgba(12,16,44,${dark})`; g.fillRect(0, 0, cw, ch); }

    // Building names from the recorded map (shown when zoomed out)
    if (S.zoom <= 2.25) {
      g.font = '700 12px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const b of world.sectorBoxes) {
        const c = worldToScreen((b.x0 + b.x1 + 1) / 2 * T, b.y0 * T + 6);
        if (c.x < -100 || c.y < -20 || c.x > cw + 100 || c.y > ch + 20) continue;
        const wdt = g.measureText(b.name).width + 10;
        g.fillStyle = 'rgba(23,20,15,.78)'; g.fillRect(c.x - wdt / 2, c.y - 8, wdt, 16);
        g.fillStyle = '#f4ead2'; g.fillText(b.name, c.x, c.y);
      }
      g.textAlign = 'left';
    }

    // Screen-space labels and bubble
    for (const { s, fx, fy } of placed) {
      const L = Chars.look(s.name); const sp = worldToScreen(fx, fy - 24);
      const label = L.short + (S.opts.emoji && s.emoji ? ' ' + s.emoji : '');
      g.font = '700 12px "Courier New", monospace'; const w = g.measureText(label).width + 10;
      g.fillStyle = L.tag; g.fillRect(sp.x - w / 2, sp.y - 18, w, 16);
      g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(sp.x - w / 2, sp.y - 3, w, 2);
      g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(label, sp.x, sp.y - 10);
      g.textAlign = 'left';
    }
    if (S.opts.bubbles && conv && speaker) {
      const sp = placed.find((x) => x.s.name === speaker);
      if (sp) drawBubble(worldToScreen(sp.fx, sp.fy - 24), speaker, conv.lines[lineIdx][1], cw);
    }
  }

  function wrap(text, maxW) {
    const words = text.split(/\s+/); const lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    return lines;
  }
  function drawBubble(at, speaker, text, cw) {
    g.font = '13px system-ui, "Segoe UI", sans-serif';
    const maxW = Math.min(300, cw - 40);
    let lines = wrap(text, maxW - 16);
    if (lines.length > 6) { lines = lines.slice(0, 6); lines[5] = lines[5].replace(/\s*\S*$/, '') + ' … (full line in panel)'; }
    const w = Math.min(maxW, Math.max(...lines.map((l) => g.measureText(l).width)) + 16, maxW), h = lines.length * 17 + 26;
    let x = Math.round(at.x - w / 2), y = Math.round(at.y - 26 - h);
    x = Math.max(8, Math.min(cw - w - 8, x)); y = Math.max(8, y);
    g.fillStyle = '#2a1d12'; g.fillRect(x - 3, y - 3, w + 6, h + 6);
    g.fillStyle = '#fffaf0'; g.fillRect(x, y, w, h);
    const tx = Math.max(x + 8, Math.min(x + w - 16, at.x - 4));
    g.fillStyle = '#2a1d12'; g.fillRect(tx - 1, y + h, 10, 7);
    g.fillStyle = '#fffaf0'; g.fillRect(tx + 2, y + h, 4, 4);
    g.fillStyle = Chars.look(speaker).tag; g.font = '700 11px "Courier New", monospace'; g.textBaseline = 'top';
    g.fillText(first(speaker).toUpperCase() + ' SAYS', x + 8, y + 6);
    g.fillStyle = '#2a1d12'; g.font = '13px system-ui, "Segoe UI", sans-serif';
    lines.forEach((l, i) => g.fillText(l, x + 8, y + 21 + i * 17));
  }

  /* ------------------------------------------------------------ UI updates */
  function updateAll(force) {
    const R = S.replay; if (!R) return;
    const step = Math.floor(S.p);
    const t = R.timeAt(S.p);
    $('clock').textContent = fmtTime(t);
    const inGap = R.isGap(step) && S.p > step;
    $('dateLabel').textContent = inGap ? 'UNRECORDED GAP · skipping' : `13 Feb 2023 · simulated · step ${step}`;
    $('scrub').value = String(S.p);
    $('timeRead').textContent = `${fmtTime(t)} / ${fmtTime(R.lastTime)} · ${Math.round(100 * S.p / (R.n - 1))}%`;
    $('scrubMarks').querySelector('.prog').style.width = (100 * S.p / (R.n - 1)) + '%';
    $('modeBadge').hidden = !(S.condensed && R.quietSegmentAt(S.p) && S.playing);
    const conv = R.conversationAt(S.p);
    const lineIdx = conv ? R.lineIndexAt(conv, S.p) : -1;
    if (force || step !== S.lastStepUI || (conv && conv.id) !== S.lastConvId || lineIdx !== S.lastLineIdx) {
      if (force || (conv && conv.id) !== S.lastConvId || lineIdx !== S.lastLineIdx) renderConversation(conv, lineIdx);
      if (conv && lineIdx !== S.lastLineIdx && S.playing && S.speed <= 10) $('liveLine').textContent = `${first(conv.lines[lineIdx][0])}: ${conv.lines[lineIdx][1]}`;
      S.lastConvId = conv && conv.id; S.lastLineIdx = lineIdx;
      if (force || step !== S.lastStepUI) { updateHistory(step); renderCharacter(); updateAgentStrip(); }
      S.lastStepUI = step;
      updateSpeedNote();
    }
  }

  function updateSpeedNote() {
    const R = S.replay;
    const rec = R.recordedSeconds();
    const left = R.realSecondsToEnd(S.p, S.speed);
    $('speedNote').textContent = `${S.speed}× literal: 1 real second = ${fmtDuration(S.speed)} of simulated time. ` +
      `This run has ${fmtDuration(rec)} of recorded time (${fmtDuration(rec / S.speed)} at ${S.speed}×; ${fmtDuration(left)} left from here).` +
      (S.condensed ? ' Condensed is ON: quiet stretches ≥ 1 sim-minute are shown in ≤ 1.5 s each, so playback is faster than literal there; event order is unchanged.' : '');
  }

  function renderConversation(conv, lineIdx) {
    const R = S.replay, el = $('convBody');
    let c = conv, past = false;
    if (!c) { c = R.prevConversation(S.p + 1) || null; past = true; if (c && c.start > S.p) c = null; }
    if (!c) {
      el.innerHTML = `<p class="muted">No conversation has happened yet in this run. Use <b>talk ▶</b> or <kbd>]</kbd> to jump to the first one.</p>`;
      return;
    }
    const mem = Object.entries(c.memory || {}).map(([a, m]) =>
      `<div class="mem">${tag('recorded')}<b>${esc(first(a))}</b>'s saved summary (${fmtTime(m.created)}): “${esc(m.summary)}” · valence ${valTag(m.valence)} <small>${esc(m.node)}</small></div>`).join('');
    el.innerHTML = `
      <div class="conv-head">${past ? '<span class="tag na">ENDED</span>' : '<span class="tag rec">NOW</span>'}
        <b>${c.participants.map(esc).join(' &amp; ')}</b>
        <div class="conv-meta">Shown in the movement records from ${fmtTime(R.run.times[c.start])} to ${fmtTime(R.run.times[c.end])} (steps ${c.start}–${c.end}) · ${c.lines.length} lines</div>
      </div>
      <div class="note rec">${tag('recorded')} Words and speaker names are copied exactly from the saved run.</div>
      <div class="note">${tag('inferred')} Line-by-line timing: the record stores the whole exchange as one block for this span, so lines are spread across it in proportion to their length.</div>
      <div class="conv-lines">${c.lines.map((l, i) => `<div class="conv-line ${!past && i === lineIdx ? 'now' : ''} ${!past && i > lineIdx ? 'later' : ''}" tabindex="0" data-i="${i}" title="Jump to this line">
        <span class="who ${whoClass(l[0])}">${esc(first(l[0]))}</span><span>${esc(l[1])}</span></div>`).join('')}</div>
      <h3>How each agent rated it</h3>${mem || '<p class="muted">No matching chat memory found.</p>'}`;
    el.querySelectorAll('.conv-line').forEach((n) => {
      const go = () => { seek(R.lineStartP(c, +n.dataset.i) + 0.01); };
      n.addEventListener('click', go); n.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    });
    const now = el.querySelector('.conv-line.now');
    if (now && S.playing) now.scrollIntoView({ block: 'nearest' });
  }

  /* ---- history ---- */
  const FILTERS = [
    ['conversation', 'Conversations'], ['activity', 'Activities'], ['thought', 'Thoughts'], ['perception', 'Perceptions'],
    ['session', 'Sessions'], ['gap', 'Gaps'], ['staging', 'Staging'], ['memorychat', 'Memory-only chats'], ['end', 'End'],
  ];
  function buildFilters() {
    const saved = store.get('filters', null); if (saved) S.filters = new Set(saved);
    $('histFilters').innerHTML = FILTERS.map(([k, label]) => `<button class="chip" data-k="${k}" aria-pressed="${S.filters.has(k)}">${label}</button>`).join('');
    $('histFilters').querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.k; if (S.filters.has(k)) S.filters.delete(k); else S.filters.add(k);
      b.setAttribute('aria-pressed', String(S.filters.has(k))); store.set('filters', [...S.filters]); applyHistFilter();
    }));
  }
  function buildHistory() {
    const R = S.replay;
    const icon = { conversation: '💬', activity: '▸', thought: '💭', perception: '👁', session: '⚙', gap: '⋯', staging: '🎬', end: '■', memorychat: '📝' };
    $('histList').innerHTML = R.events.map((e) => `<li class="k-${e.kind}" data-i="${e.index}" data-k="${e.kind}" tabindex="0">
      <span class="t">${fmtTime(e.time)}</span><span>${tag(e.source)}<span class="x">${icon[e.kind] || ''} ${esc(e.text)}</span>${e.detail ? `<span class="d">${esc(e.detail)}</span>` : ''}</span></li>`).join('');
    const items = $('histList').children;
    for (const li of items) {
      const go = () => {
        const e = R.events[+li.dataset.i];
        if (e.kind === 'memorychat') { selectTab('run'); const el = document.getElementById('memchat-' + e.memoryChat.node + '-' + e.agent.split(' ')[0]); if (el) el.scrollIntoView(); }
        seek(e.kind === 'end' ? R.n - 1 : e.step + 0.001);
      };
      li.addEventListener('click', go); li.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') go(); });
    }
    S.histIndex = -1; applyHistFilter();
  }
  function applyHistFilter() {
    const q = $('histSearch').value.trim().toLowerCase();
    for (const li of $('histList').children) {
      const show = S.filters.has(li.dataset.k) && (!q || li.textContent.toLowerCase().includes(q));
      li.classList.toggle('hide', !show);
    }
  }
  function updateHistory(step) {
    const R = S.replay, items = $('histList').children;
    let cur = -1; for (let i = 0; i < R.events.length; i++) { if (R.events[i].step <= step) cur = i; else break; }
    if (cur === S.histIndex) return;
    const lo = Math.min(cur, S.histIndex), hi = Math.max(cur, S.histIndex);
    if (S.histIndex < 0) for (let i = 0; i < items.length; i++) items[i].classList.toggle('future', i > cur);
    else for (let i = Math.max(0, lo); i <= hi && i < items.length; i++) items[i].classList.toggle('future', i > cur);
    items[S.histIndex] && items[S.histIndex].classList.remove('current');
    let k = cur; while (k >= 0 && items[k].classList.contains('hide')) k--;
    for (const li of $('histList').querySelectorAll('.current')) li.classList.remove('current');
    if (k >= 0) { items[k].classList.add('current'); if ($('histFollow').checked && !$('pane-hist').hidden) items[k].scrollIntoView({ block: 'nearest' }); }
    S.histIndex = cur;
  }

  /* ---- character ---- */
  function buildAgentStrip() {
    const names = Object.keys(Chars.LOOKS);
    $('agentStrip').innerHTML = names.map((n) => `<button class="agent-chip" data-n="${esc(n)}" aria-pressed="${n === S.selected}">
      <canvas width="16" height="24" aria-hidden="true"></canvas><span>${esc(first(n))}<small>${esc(Chars.look(n).role)}</small></span></button>`).join('');
    $('agentStrip').querySelectorAll('.agent-chip').forEach((b) => b.addEventListener('click', () => selectAgent(b.dataset.n, true)));
    updateAgentStrip();
  }
  function updateAgentStrip() {
    $('agentStrip').querySelectorAll('.agent-chip').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.n === S.selected));
      const face = S.replay ? S.replay.expression(b.dataset.n, S.p, { disabled: !S.opts.expr }).face : 'neutral';
      if (b._face !== face) { Chars.portrait(b.querySelector('canvas'), b.dataset.n, face); b._face = face; }
    });
  }
  function selectAgent(name, openTab) {
    S.selected = name; if (openTab) selectTab('char');
    renderCharacter(); updateAgentStrip();
  }
  function renderCharacter() {
    const R = S.replay; if (!R || $('pane-char').hidden) return;
    const a = S.selected, s = R.agentState(a, S.p, { disabled: !S.opts.expr });
    const cfg = R.run.config[a] || {}, L = Chars.look(a), plan = R.run.plans[a];
    const t = R.timeAt(S.p);
    const mems = R.memoriesUpTo(a, t, 6);
    const place = world.placeName(s.tile[0], s.tile[1]);
    $('charBody').innerHTML = `
      <div class="char-top"><canvas id="charPortrait" width="16" height="24"></canvas>
        <div><h2>${esc(a)}</h2><div>${esc(L.role)} <small class="muted">(role as described in the scenario's saved personalities)</small></div></div></div>
      <h3>Now · ${fmtTime(t)}</h3>
      <dl class="kv">
        <dt>${tag('recorded')}Activity</dt><dd>${esc(s.activity)} <small class="muted">since ${fmtTime(R.run.times[s.activitySince])}</small></dd>
        <dt>${tag('recorded')}Target</dt><dd>${esc(s.address || '—')}</dd>
        <dt>${tag('recorded')}Emoji</dt><dd>${esc(s.emoji || '—')} <small class="muted">(model-generated)</small></dd>
        <dt>${tag('recorded')}Tile</dt><dd>(${s.tile[0]}, ${s.tile[1]}) · ${esc(place)}</dd>
        <dt>${tag('recorded')}Talking to</dt><dd>${s.conversation ? esc(s.conversation.participants.filter((x) => x !== a).join(', ')) : '—'}</dd>
        <dt>${tag('inferred')}Pose shown</dt><dd>${esc(s.pose)} <small class="muted">(chosen from the target object${s.moving ? ' / movement between recorded tiles' : ''})</small></dd>
        <dt>${tag('inferred')}Face shown</dt><dd>${esc(FACE_TEXT[s.expression.face] || s.expression.face)} <small class="muted">— ${esc(s.expression.basis)}</small></dd>
      </dl>
      <h3>Recent memories ${tag('recorded')}</h3>
      ${mems.length ? mems.map((m) => `<div class="mem"><small class="muted">${fmtTime(m[0])} · ${m[1]}</small> ${valTag(m[2])} ${esc(m[4])}${m[6] ? ' <span class="tag inf">EXPANDED</span>' : ''}</div>`).join('') : '<p class="muted">None saved yet.</p>'}
      <p class="muted"><small>Valence (−10…+10) was generated by the language model when the memory was stored.</small></p>
      <h3>Saved daily plan ${tag('recorded')}</h3>
      ${plan ? `<blockquote>${esc(plan.text)}</blockquote><small class="muted">${esc(plan.node)}, created ${fmtTime(plan.created)}</small>` : '<p class="muted">No plan memory saved.</p>'}
      <h3>Personality &amp; settings ${tag('recorded')}</h3>
      <dl class="kv">
        <dt>innate</dt><dd>${cfg.innate ? esc(cfg.innate) : '<i>(empty)</i>'}</dd>
        <dt>learned</dt><dd>${cfg.learned ? esc(cfg.learned) : '<i>(empty)</i>'}</dd>
        <dt>lifestyle</dt><dd>${esc(cfg.lifestyle || '—')}</dd>
        <dt>valence_w</dt><dd>${esc(cfg.valence_w)}</dd>
        <dt>negativity_bias</dt><dd>${esc(cfg.negativity_bias)}</dd>
        <dt>asymetric_encoding</dt><dd>${esc(cfg.asymetric_encoding)}</dd>
      </dl>
      <p class="muted"><small>Settings come from the run's saved scratch.json. Faces are never derived from this personality text.</small></p>`;
    Chars.portrait($('charPortrait'), a, s.expression.face);
  }

  /* ---- run info ---- */
  function renderRunInfo() {
    const R = S.replay, r = R.run;
    const rec = R.recordedSeconds();
    const sessions = (r.sessions || []).map((s, i) => `<tr><td>${i + 1}</td><td>${s.firstStep ?? '—'} → ${s.lastStep ?? '—'}</td><td>${s.firstSim ? s.firstSim.slice(11, 19) : '—'} → ${s.lastSim ? s.lastSim.slice(11, 19) : '—'}</td><td>${s.okCalls} ok / ${s.failedCalls} failed / ${s.retries} retries</td><td>${esc(s.ending)}</td></tr>`).join('');
    const memOnly = (r.memoryOnlyChats || []).map((m) => `<div id="memchat-${esc(m.node)}-${esc(first(m.agent))}"><div class="mem">${tag('recorded')}<b>${esc(m.agent)}</b> · ${esc(m.node)} · ${fmtTime(m.created)} · with ${esc(m.with)} · valence ${valTag(m.valence)}<br>“${esc(m.summary)}”</div>
      ${m.lines.map((l) => `<div class="conv-line"><span class="who ${whoClass(l[0])}">${esc(first(l[0]))}</span><span>${esc(l[1])}</span></div>`).join('')}
      <div class="note na">${tag('unavailable')} This chat is saved only in ${esc(first(m.agent))}'s memory; it never appears in the movement records, so it is listed here and not staged in the scene.</div></div>`).join('');
    $('runBody').innerHTML = `
      <h3>${esc(r.meta.exercise)} · ${esc(r.meta.title)}</h3>
      <dl class="kv">
        <dt>Run folder</dt><dd><code>${esc(r.sourcePaths.simulation)}</code></dd>
        <dt>Condition</dt><dd>${esc(r.meta.condition)}</dd>
        <dt>Text model</dt><dd>${esc(r.meta.model)}</dd>
        <dt>Embeddings</dt><dd>${esc(r.meta.embedding)}</dd>
        <dt>Recorded</dt><dd>${fmtTime(R.firstTime)} → ${fmtTime(R.lastTime)} on ${esc(r.date)} (simulated) · ${R.n} steps of ${R.stepSeconds} s · ${fmtDuration(rec)} with records</dd>
        <dt>Final checkpoint</dt><dd>${esc(r.finalCheckpoint.curr_time || '—')} (step ${esc(r.finalCheckpoint.step ?? '—')})</dd>
        <dt>Conversations</dt><dd>${r.conversations.length} staged${(r.memoryOnlyChats || []).length ? ` + ${r.memoryOnlyChats.length} memory-only` : ''}</dd>
        <dt>Literal play time</dt><dd>${[1, 2, 10, 60, 300].map((x) => `${x}×: ${fmtDuration(rec / x)}`).join(' · ')}</dd>
      </dl>
      ${(r.meta.notes || []).map((n) => `<div class="note rec">${tag('recorded')}${esc(n)}</div>`).join('')}
      ${(r.gaps || []).map((gp) => `<div class="note na">${tag('unavailable')} No movement records from ${fmtTime(gp[2])} to ${fmtTime(gp[3])} (between steps ${gp[0]} and ${gp[1]}): the server skipped the sleeping period. The replay jumps across this gap.</div>`).join('')}
      <div class="note na">${tag('unavailable')} Nothing after ${fmtTime(R.lastTime)} was saved for this run. Customers are not simulated agents, so no customer activity exists.</div>
      <h3>Server sessions (from logs) ${tag('recorded')}</h3>
      ${sessions ? `<table class="tbl"><tr><th>#</th><th>Steps</th><th>Sim time</th><th>Model calls</th><th>Ending</th></tr>${sessions}</table>` : '<p class="muted">No server logs found for this run.</p>'}
      ${memOnly ? `<h3>Memory-only chats</h3>${memOnly}` : ''}
      <h3>Sources</h3><ul>${(r.meta.source || []).map((s) => `<li><small>${esc(s)}</small></li>`).join('')}</ul>`;
  }

  /* ---- run picker ---- */
  function buildRunCards() {
    const idx = window.CAFE_REPLAY.index;
    $('runCards').innerHTML = idx.map((r) => `<button class="run-card ${r.id === S.runId ? 'active' : ''}" data-id="${esc(r.id)}">
      <div class="ex">${esc(r.exercise)}</div><h3>${esc(r.title)}</h3>
      <div class="row"><b>Model:</b> ${esc(r.model)}</div>
      <div class="row"><b>Condition:</b> ${esc(r.condition)}</div>
      <div class="row"><b>Recorded:</b> ${fmtTime(r.firstTime)} → ${fmtTime(r.lastTime)} · ${r.steps} steps · ${r.conversations} conversations</div>
      <div class="row muted"><small>${esc(r.id)}</small></div></button>`).join('');
    $('runCards').querySelectorAll('.run-card').forEach((b) => b.addEventListener('click', () => { $('runDialog').close(); loadRun(b.dataset.id); }));
  }

  function buildScrubMarks() {
    const R = S.replay, n = R.n - 1, pct = (s) => (100 * s / n) + '%';
    let html = '<div class="m prog"></div>';
    for (const c of R.convs) html += `<div class="m conv" style="left:${pct(c.start)};width:max(2px,${pct(c.end + 1 - c.start)})" title="${esc(c.participants.map(first).join(' & '))}"></div>`;
    for (const gp of R.run.gaps || []) html += `<div class="m gap" style="left:${pct(gp[0])};width:max(4px,${pct(1)})"></div>`;
    const op = R.events.find((e) => e.kind === 'staging'); if (op) html += `<div class="m open" style="left:${pct(op.step)}"></div>`;
    $('scrubMarks').innerHTML = html;
  }

  /* ------------------------------------------------------------ actions */
  function seek(p) {
    const R = S.replay; S.p = R.clampP(p);
    if (S.p < R.n - 1) { $('endCard').hidden = true; S.endShown = false; }
    updateAll(true);
  }
  function togglePlay() {
    const R = S.replay; if (!R) return;
    if (!S.playing && S.p >= R.n - 1) seek(0);
    S.playing = !S.playing; S.lastFrame = performance.now(); updatePlay();
  }
  function updatePlay() {
    const b = $('playBtn'); b.textContent = S.playing ? '❚❚' : '▶'; b.setAttribute('aria-label', S.playing ? 'Pause' : 'Play');
  }
  function showEnd() {
    if (S.endShown) return; S.endShown = true;
    const R = S.replay, last = (R.run.sessions || []).slice(-1)[0];
    $('endBody').innerHTML = `<p>${tag('recorded')} Last saved step <b>${R.n - 1}</b> at <b>${fmtTime(R.lastTime)}</b> simulated time. Nothing after this was recorded.</p>
      ${last ? `<p>Final server session ended with: <i>${esc(last.ending)}</i>.</p>` : ''}
      <p class="muted">${esc(R.run.meta.exercise)} · ${esc(R.run.meta.title)}</p>`;
    $('endCard').hidden = false;
  }
  let bannerTimer = null;
  function showBanner(html, ms) {
    const b = $('banner'); b.innerHTML = html; b.hidden = false;
    clearTimeout(bannerTimer); bannerTimer = setTimeout(() => { b.hidden = true; }, ms || 4000);
  }
  function jumpConv(dir) {
    const R = S.replay; const c = dir > 0 ? R.nextConversation(S.p) : R.prevConversation(S.p);
    if (!c) { showBanner(dir > 0 ? 'No later conversation in this run.' : 'No earlier conversation in this run.', 2500); return; }
    seek(c.start + 0.001); selectTab('conv');
  }
  function jumpEvent(dir) {
    const R = S.replay; const e = dir > 0 ? R.nextEvent(S.p, S.filters) : R.prevEvent(S.p, S.filters);
    if (!e) { showBanner(dir > 0 ? 'No later event (with the current history filters).' : 'No earlier event (with the current history filters).', 2500); return; }
    seek(e.kind === 'end' ? R.n - 1 : e.step + 0.001);
    showBanner(`${tag(e.source)} ${fmtTime(e.time)} · ${esc(e.text)}`, 3500);
  }
  const SPEEDS = [1, 2, 5, 10, 30, 60, 120, 300, 600];
  function setSpeed(v) { S.speed = v; $('speed').value = String(v); store.set('speed', v); updateSpeedNote(); }
  function selectTab(name) {
    for (const k of ['conv', 'hist', 'char', 'run']) {
      $('tab-' + k).setAttribute('aria-selected', String(k === name)); $('pane-' + k).hidden = k !== name;
    }
    if (name === 'char') renderCharacter();
    if (name === 'hist') { S.histIndex = -1; updateHistory(Math.floor(S.p)); }
  }

  function bindUI() {
    $('playBtn').onclick = togglePlay;
    $('restartBtn').onclick = () => { seek(0); S.playing = false; updatePlay(); };
    $('prevConv').onclick = () => jumpConv(-1); $('nextConv').onclick = () => jumpConv(1);
    $('prevEvt').onclick = () => jumpEvent(-1); $('nextEvt').onclick = () => jumpEvent(1);
    $('speed').onchange = (e) => setSpeed(+e.target.value);
    $('condensed').onchange = (e) => { S.condensed = e.target.checked; updateSpeedNote(); };
    $('scrub').addEventListener('input', (e) => seek(+e.target.value));
    $('runBtn').onclick = () => $('runDialog').showModal();
    $('legendBtn').onclick = () => $('legendDialog').showModal();
    document.querySelectorAll('dialog [data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
    $('endRestart').onclick = () => { seek(0); $('endCard').hidden = true; };
    $('endClose').onclick = () => { $('endCard').hidden = true; };
    $('viewCafe').onclick = viewCafe; $('viewTown').onclick = viewTown;
    $('followBtn').onclick = () => { S.follow = !S.follow; $('followBtn').setAttribute('aria-pressed', String(S.follow)); };
    $('zoomIn').onclick = () => setZoom(S.zoom * 1.25); $('zoomOut').onclick = () => setZoom(S.zoom / 1.25);
    for (const k of ['conv', 'hist', 'char', 'run']) $('tab-' + k).onclick = () => selectTab(k);
    $('histSearch').addEventListener('input', applyHistFilter);
    $('optExpr').onchange = (e) => { S.opts.expr = e.target.checked; store.set('expr', S.opts.expr); updateAll(true); };
    $('optEmoji').onchange = (e) => { S.opts.emoji = e.target.checked; };
    $('optTrail').onchange = (e) => { S.opts.trail = e.target.checked; };
    $('optBubbles').onchange = (e) => { S.opts.bubbles = e.target.checked; };
    $('optMotion').onchange = (e) => { S.opts.reducedMotion = e.target.checked; store.set('reducedMotion', S.opts.reducedMotion); };
    $('optLarge').onchange = (e) => { document.body.classList.toggle('large', e.target.checked); store.set('large', e.target.checked); };

    // canvas: drag to pan, wheel zoom, click to select
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, cx: S.cam.x, cy: S.cam.y, moved: false }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect(); const w = screenToWorld(e.clientX - r.left, e.clientY - r.top);
      const tx = Math.floor(w.wx / T), ty = Math.floor(w.wy / T);
      $('hoverInfo').textContent = world.inBounds(tx, ty) ? `tile (${tx}, ${ty}) · ${world.placeName(tx, ty)}` : '';
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; S.follow = false; $('followBtn').setAttribute('aria-pressed', 'false'); canvas.classList.add('dragging'); }
      S.cam.x = drag.cx - dx / S.zoom; S.cam.y = drag.cy - dy / S.zoom;
    });
    canvas.addEventListener('pointerup', (e) => {
      canvas.classList.remove('dragging');
      if (drag && !drag.moved) pickAgent(e);
      drag = null;
    });
    canvas.addEventListener('pointerleave', () => { $('hoverInfo').textContent = ''; });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault(); const r = canvas.getBoundingClientRect();
      setZoom(S.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), screenToWorld(e.clientX - r.left, e.clientY - r.top));
    }, { passive: false });
    window.addEventListener('keydown', onKey);
  }

  function pickAgent(e) {
    const R = S.replay; const r = canvas.getBoundingClientRect();
    const w = screenToWorld(e.clientX - r.left, e.clientY - r.top);
    const placed = agentDrawPositions(R.agents.map((a) => R.agentState(a, S.p)));
    let best = null, bd = 1e9;
    for (const { s, fx, fy } of placed) {
      const d = Math.hypot(w.wx - fx, w.wy - (fy - 11));
      if (d < bd) { bd = d; best = s.name; }
    }
    if (best && bd < 16) selectAgent(best, true);
  }

  function onKey(e) {
    if (!S.replay) return;
    const tagName = (e.target.tagName || '').toLowerCase();
    if (e.key === 'Escape') { $('endCard').hidden = true; return; }
    if (document.querySelector('dialog[open]')) return;
    if (tagName === 'input' && e.target.type === 'search') return;
    if (tagName === 'select') return;
    const k = e.key;
    const handled = () => e.preventDefault();
    if (k === ' ') { handled(); togglePlay(); }
    else if (k === 'ArrowRight') { handled(); seek(S.p + (e.shiftKey ? 60 : 6)); }
    else if (k === 'ArrowLeft') { handled(); seek(S.p - (e.shiftKey ? 60 : 6)); }
    else if (k === ']') { handled(); jumpConv(1); }
    else if (k === '[') { handled(); jumpConv(-1); }
    else if (k === '.') { handled(); jumpEvent(1); }
    else if (k === ',') { handled(); jumpEvent(-1); }
    else if (k === '=' || k === '+') { handled(); setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(S.speed) + 1)] || 60); }
    else if (k === '-' || k === '_') { handled(); setSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(S.speed) - 1)] || 60); }
    else if (k === 'Home') { handled(); seek(0); }
    else if (k === 'End') { handled(); seek(S.replay.n - 1); showEnd(); }
    else if (k === 'c' || k === 'C') { $('condensed').checked = !$('condensed').checked; S.condensed = $('condensed').checked; updateSpeedNote(); showBanner(`Condensed mode ${S.condensed ? 'ON' : 'OFF'}`, 1500); }
    else if (k === 'e' || k === 'E') { $('optExpr').checked = !$('optExpr').checked; S.opts.expr = $('optExpr').checked; store.set('expr', S.opts.expr); updateAll(true); showBanner(`Inferred expressions ${S.opts.expr ? 'ON' : 'OFF'}`, 1500); }
    else if (k === 'f' || k === 'F') { $('followBtn').click(); }
    else if (k === 'v' || k === 'V') { if (S.view === 'town') viewCafe(); else viewTown(); }
    else if (k === 'z' || k === 'Z') setZoom(S.zoom / 1.25);
    else if (k === 'x' || k === 'X') setZoom(S.zoom * 1.25);
    else if (k === '1' || k === '2' || k === '3') selectAgent(S.replay.agents[+k - 1], true);
  }

  // Test hooks (used by the browser smoke test; read-only views of state).
  window.__cafeReplay = { state: S, seek, togglePlay, loadRun, setSpeed, jumpConv, jumpEvent, get world() { return world; } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
}());
