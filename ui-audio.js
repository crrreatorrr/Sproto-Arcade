/* UI and menu sound for both pages (legacy.html Story, index.html Machine Trials). Audio overhaul
 * WP4, docs/audio/SOUND_ARCHITECTURE.md §9.2. Classic script, loaded after gamepad.js.
 *
 * Presentation only. Everything here is observed from outside: window/document listeners in the
 * capture phase, MutationObservers on the menu surfaces, and the public onChange of controls.js.
 * It edits no other file's state, never calls a simulation function, and never throws: without
 * window.ArcadeSound (or without Web Audio) every call is a no-op.
 *
 * One sound per gesture: the UI events raised by one input (a click that also opens a panel, a key
 * that also moves focus) are queued, and only the highest-priority one is emitted, at the end of
 * the task. Gates are read at that point, so they see every listener that ran for the input. */
(function (root) {
  'use strict';
  const doc = root.document;
  if (!doc || root.ArcadeUiAudio) return;

  // Every event this file emits (read by qa/audio-coverage.test.cjs without running the game).
  const EVENTS=/* audio-events:begin */["ui.move","ui.confirm","ui.back","ui.adjust","ui.tab","ui.stage.cycle","ui.denied","ui.volume.preview","ui.mute","ui.panel.open","ui.panel.close","ui.remap.listen","ui.remap.bound","ui.remap.refused","ui.toast","ui.fullscreen","story.dialogue.line","story.opening","story.knockout","coop.lobby.joined","coop.lobby.go"]/* audio-events:end */;
  // Sound-map trigger names for the same moments (audio/sound_manifest.json). Tried only when the
  // primary name plays nothing, so a manifest that later adds the primary name wins at once.
  const ALIASES=/* audio-aliases:begin */{"ui.move":"ui.menu.move","ui.confirm":"ui.menu.confirm","ui.back":"ui.menu.back","ui.adjust":"ui.menu.adjust","ui.volume.preview":"ui.volume.change","coop.lobby.joined":"coop.lobby.partner_joined"}/* audio-aliases:end */;
  // Highest wins when one input raises several UI events.
  const PRIORITY = {
    'ui.denied': 100, 'ui.remap.refused': 95, 'ui.remap.bound': 90, 'ui.remap.listen': 85,
    'ui.panel.open': 75, 'ui.panel.close': 74, 'ui.mute': 70, 'ui.volume.preview': 65, 'ui.fullscreen': 60,
    'ui.tab': 55, 'ui.stage.cycle': 50, 'ui.back': 45, 'ui.confirm': 40, 'ui.adjust': 30, 'ui.move': 10
  };
  const NAV_MS = 200;      // ui.move only right after a navigation key or pad input
  const VIEW_MS = 120;     // ...and never this soon after a menu view changed (setOverlay focuses Start)
  const INPUT_MS = 400;    // a select changed by script (not focused) sounds only right after an input
  const NAV_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Tab']);
  const CONTROL = 'button,select,input,textarea,a[href],summary,[role="button"]';

  const api = { EVENTS, ALIASES, enabled: true, trace: [] };
  root.ArcadeUiAudio = api;

  let warned = false;
  function fail(error) {
    if (warned) return;
    warned = true;
    try { root.console && root.console.warn && root.console.warn('[ui-audio] a UI sound handler failed (later failures stay quiet):', error); } catch { /* nothing */ }
  }
  const guard = fn => function guarded() { try { return fn.apply(this, arguments); } catch (error) { fail(error); return undefined; } };
  const now = () => { try { return root.performance.now(); } catch { return Date.now(); } };
  const $ = id => doc.getElementById(id);

  // ------------------------------------------------------------------ output
  function remember(name) {
    api.trace.push({ t: Math.round(now()), name });
    if (api.trace.length > 64) api.trace.shift();
  }
  function emit(name, opts) {
    if (!api.enabled) return null;
    remember(name);
    const S = root.ArcadeSound;
    if (!S || typeof S.emit !== 'function') return null;
    try {
      let voice = S.emit(name, opts);
      if (!voice && ALIASES[name]) voice = S.emit(ALIASES[name], opts);
      return voice || null;
    } catch (error) { fail(error); return null; }
  }
  function director(name, payload) {
    if (!api.enabled) return;
    remember('director:' + name);
    try {
      const d = root.ArcadeSound && root.ArcadeSound.director;
      if (d && typeof d.event === 'function') d.event(name, payload);
    } catch (error) { fail(error); }
  }

  // ------------------------------------------------------------------ one sound per input
  // Inputs are numbered (epoch): a busy main thread can run two clicks before the flush timer, and
  // each input still gets its own sound.
  let queue = [], timer = 0, epoch = 0;
  function queueUi(name, opts, gate) {
    queue.push({ name, opts, gate, epoch });
    if (!timer) timer = root.setTimeout(flush, 0);
  }
  function flush() {
    timer = 0;
    const pending = queue;
    queue = [];
    const best = new Map();
    for (const item of pending) {
      try {
        if (item.gate && !item.gate()) continue;
        const name = typeof item.name === 'function' ? item.name() : item.name;
        if (!name) continue;
        const rank = PRIORITY[name] || 0, held = best.get(item.epoch);
        if (!held || rank > held.rank) best.set(item.epoch, { name, opts: item.opts, rank });
      } catch (error) { fail(error); }
    }
    for (const pick of best.values()) emit(pick.name, typeof pick.opts === 'function' ? guard(pick.opts)() : pick.opts);
  }

  // ------------------------------------------------------------------ input tracking
  let navAt = -1e9, inputAt = -1e9, viewAt = -1e9;
  function padActive() {
    try {
      if (doc.documentElement.dataset.input !== 'gamepad' || typeof root.navigator.getGamepads !== 'function') return false;
      for (const pad of root.navigator.getGamepads() || []) {
        if (!pad || pad.connected === false) continue;
        for (const b of pad.buttons || []) if (b && (b.pressed || b.value > 0.5)) return true;
        for (const a of pad.axes || []) if (Math.abs(a) > 0.35) return true;
      }
    } catch { /* no pad API */ }
    return false;
  }
  const navRecent = () => now() - navAt < NAV_MS || padActive();
  const inputRecent = () => now() - inputAt < INPUT_MS || padActive();
  const moveGate = () => navRecent() && now() - viewAt >= VIEW_MS;

  const locked = el => Boolean(el && (el.disabled || el.getAttribute('aria-disabled') === 'true'));
  const shown = el => Boolean(el && el.getClientRects && el.getClientRects().length);

  // gamepad.js moves focus inside its own (earlier) capture listener; the queue is flushed after
  // this listener has run for the same key, so the gate still sees the key.
  root.addEventListener('keydown', guard(e => {
    if (!e.isTrusted) return;
    if (!e.repeat || NAV_KEYS.has(e.code)) epoch++;
    inputAt = now();
    if (NAV_KEYS.has(e.code)) navAt = inputAt;
  }), { capture: true, passive: true });

  // Disabled buttons get no click: listen for the press itself (locked Sproto, Start while loading).
  root.addEventListener('pointerdown', guard(e => {
    if (!e.isTrusted) return;
    epoch++;
    inputAt = now();
    let el = e.target && e.target.closest ? e.target.closest(CONTROL) : null;
    if (!el && typeof doc.elementFromPoint === 'function') {
      const hit = doc.elementFromPoint(e.clientX, e.clientY);
      el = hit && hit.closest ? hit.closest(CONTROL) : null;
    }
    if (el && locked(el) && shown(el)) queueUi('ui.denied');
  }), { capture: true, passive: true });

  doc.addEventListener('focusin', guard(e => {
    const el = e.target;
    if (!el || !el.matches || !el.matches(CONTROL)) return;
    queueUi('ui.move', null, moveGate);
  }), true);

  const STAGE_SELECTS = new Set(['level-select', 'stage']);
  doc.addEventListener('change', guard(e => {
    const el = e.target;
    if (!el || !el.tagName) return;
    // A focused select is the player's own change (native pickers send no pointer event); the
    // Pixel Bar's arrows change the unfocused stage select right after a click or pad press.
    if (el.tagName === 'SELECT') queueUi(STAGE_SELECTS.has(el.id) ? 'ui.stage.cycle' : 'ui.adjust', null, () => doc.activeElement === el || inputRecent());
    else if (el.tagName === 'INPUT' && (el.type === 'number' || el.type === 'range')) queueUi('ui.adjust', null, navRecent);
  }), true);

  // ------------------------------------------------------------------ clicks
  const story = !$('curtain');
  const trialsMenu = () => { const a = root.ArcadeApp; return !(a && a.world); };
  const seedRefused = () => Boolean(($('pb-seed-error') || {}).textContent);
  const busFor = action => /^music-/.test(action) ? { bus: 'music' } : /^sfx-/.test(action) ? { bus: 'sfx' } : undefined;
  function classify(el) {
    const id = el.id, menu = el.dataset.menu;
    if (menu === 'fullscreen') return null;                      // fullscreenchange answers it
    if (el.closest('.pixel-bar')) {
      if (el.dataset.index !== undefined) return null;            // stage chips: the change answers it
      switch (el.dataset.action) {
        case 'prev': case 'next': return null;                   // pick() dispatches the stage change
        case 'tab': return 'ui.tab';
        case 'back': return 'ui.back';
        case 'quieter': case 'louder': case 'music-down': case 'music-up': case 'sfx-down': case 'sfx-up': return 'ui.volume.preview';
        case 'mute': return 'ui.mute';
      }
    }
    if (id === 'volume-down' || id === 'volume-up') return 'ui.volume.preview';
    if (id === 'mute') return 'ui.mute';
    if (id === 'controls-back' || id === 'menu-confirm-no') return 'ui.back';
    // Trials launches: rework.js tone() emits ui.trials.start when the run really starts (WP3), so
    // this answers only a refused seed, or a start that waits for boss art (the curtain stays up).
    if (!story && (id === 'start' || id === 'next' || (id === 'resume' && trialsMenu()))) {
      return () => (seedRefused() ? 'ui.denied' : curtain && !curtain.hidden ? 'ui.confirm' : null);
    }
    return 'ui.confirm';
  }
  root.addEventListener('click', guard(e => {
    // A trusted click shares its pointerdown's epoch; a synthetic one (pad A, Enter, Esc) is its own input.
    if (!e.isTrusted) epoch++;
    const el = e.target && e.target.closest ? e.target.closest('button,summary,[role="button"]') : null;
    if (!el) return;
    if (locked(el)) { queueUi('ui.denied'); return; }
    const name = classify(el);
    if (!name) return;
    // Synthetic clicks count too: every .click() on these pages answers an input (the pad's A,
    // Esc resuming through the Pixel Bar, the pilot picker), and Esc never reaches this listener.
    queueUi(name, name === 'ui.volume.preview' ? busFor(el.dataset.action || '') : undefined);
  }), true);

  doc.addEventListener('fullscreenchange', guard(() => queueUi('ui.fullscreen')));

  // ------------------------------------------------------------------ remapping (controls.js)
  const controls = () => root.ArcadeControls || null;
  const stateKey = c => { try { return JSON.stringify(c.state); } catch { return ''; } };
  let capturing = null, captureState = '';
  function onControls() {
    const c = controls();
    if (!c) return;
    const next = c.capturing;
    if (next && (!capturing || next.action !== capturing.action || next.slot !== capturing.slot || next.device !== capturing.device)) {
      captureState = stateKey(c);
      queueUi('ui.remap.listen');
    } else if (!next && capturing) {
      queueUi(stateKey(c) !== captureState ? 'ui.remap.bound' : 'ui.back');
    }
    capturing = next ? { action: next.action, slot: next.slot, device: next.device } : null;
  }
  try { const c = controls(); if (c && typeof c.onChange === 'function') c.onChange(guard(onControls)); } catch (error) { fail(error); }
  const REFUSED = /^(Not |Press a controller button, or Esc|Reserved key)/;
  function watchRefusals(el) {
    if (!el || el.dataset.uiAudio) return;
    el.dataset.uiAudio = '1';
    new MutationObserver(guard(() => { if (REFUSED.test(el.textContent || '')) queueUi('ui.remap.refused'); }))
      .observe(el, { childList: true, characterData: true, subtree: true });
  }
  watchRefusals($('dash-key'));

  // ------------------------------------------------------------------ panels and toast (menus.js)
  const watched = new WeakSet();
  function watchPanel(el) {
    if (watched.has(el)) return;
    watched.add(el);
    let wasHidden = el.hidden;
    new MutationObserver(guard(() => {
      if (el.hidden === wasHidden) return;
      wasHidden = el.hidden;
      viewAt = now();
      queueUi(el.hidden ? 'ui.panel.close' : 'ui.panel.open');
    })).observe(el, { attributes: true, attributeFilter: ['hidden'] });
    if (!el.hidden) { viewAt = now(); queueUi('ui.panel.open'); }
    watchRefusals(el.querySelector('#controls-status'));
  }
  function watchToast(el) {
    if (watched.has(el)) return;
    watched.add(el);
    const check = guard(() => { if (!el.hidden && (el.textContent || '').trim()) emit('ui.toast'); });
    new MutationObserver(check).observe(el, { attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true });
    check();
  }
  function scan(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.classList.contains('menu-panel')) watchPanel(node);
    if (node.id === 'menu-toast') watchToast(node);
  }
  function watchHost(host) {
    if (!host || watched.has(host)) return;
    watched.add(host);
    for (const child of host.children) scan(child);
    new MutationObserver(guard(records => { for (const r of records) for (const n of r.addedNodes) scan(n); }))
      .observe(host, { childList: true });
  }
  watchHost(doc.querySelector('.screen'));
  watchHost(doc.body);

  // ------------------------------------------------------------------ menu views, title music
  const curtain = story ? doc.querySelector('.overlay') : $('curtain');
  const DEPTH = { home: 0, select: 1, pause: 1, settings: 2, help: 2 };
  function atMenu() {
    if (!curtain || curtain.hidden) return false;
    const mode = curtain.dataset.mode;
    if (story) return !mode || mode === 'title' || mode === 'loading' || mode === 'coach';
    return mode === 'menu' && trialsMenu();
  }
  if (curtain) {
    let wasMenu = false, barView = curtain.dataset.barView, lastMode = curtain.dataset.mode;
    const update = guard(() => {
      viewAt = now();
      const view = curtain.dataset.barView;
      if (view !== barView) {
        if (view in DEPTH && barView in DEPTH && DEPTH[view] < DEPTH[barView]) queueUi('ui.back');
        barView = view;
      }
      const mode = curtain.hidden ? 'play' : curtain.dataset.mode;
      if (story && mode === 'lost' && lastMode !== 'lost' && /Voice: "/.test(($('description') || {}).textContent || '')) emit('story.knockout');
      lastMode = mode;
      const menu = atMenu();
      if (menu && !wasMenu) director('menu');
      wasMenu = menu;
    });
    new MutationObserver(update).observe(curtain, { attributes: true, attributeFilter: ['hidden', 'data-mode', 'data-bar-view'] });
    const bar = curtain.querySelector('.pixel-bar');
    if (bar) new MutationObserver(guard(() => { viewAt = now(); })).observe(bar, { childList: true });
    // Trials leaves its menu by setting ArcadeApp.world before it hides the curtain; the menu
    // returns with world=null, then the curtain attributes change, so the observer sees both.
    wasMenu = atMenu();
    if (wasMenu) director('menu');
  }

  // ------------------------------------------------------------------ story text (story-dialogue.js)
  const line = $('story-line');
  if (line) {
    let wasHidden = line.hidden, lastText = '';
    new MutationObserver(guard(() => {
      if (line.hidden) { wasHidden = true; lastText = ''; return; }
      const text = line.textContent || '';
      if (text && (wasHidden || text !== lastText)) emit('story.dialogue.line');
      wasHidden = false;
      lastText = text;
    })).observe(line, { attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true });
  }
  const card = $('story-card');
  if (card) {
    let wasHidden = card.hidden;
    new MutationObserver(guard(() => {
      if (!card.hidden && wasHidden) emit('story.opening');
      wasHidden = card.hidden;
    })).observe(card, { attributes: true, attributeFilter: ['hidden'] });
  }

  // ------------------------------------------------------------------ audio locked (gamepad-only players)
  // Browsers start audio only after a key press, click or tap; a controller button may not count.
  // While the engine's context is not running and the player is on a controller, a quiet line at
  // the bottom of the screen says so. It hides once the context runs (or when sound is muted).
  const hint = doc.createElement('p');
  hint.id = 'audio-locked-hint';
  hint.className = 'audio-locked-hint';
  hint.setAttribute('role', 'status');
  hint.hidden = true;
  hint.textContent = 'Sound starts after one key press, click or tap.';
  api.lockHint = hint;
  function padPresent() {
    try {
      if (doc.documentElement.dataset.input === 'gamepad') return true;
      if (typeof root.navigator.getGamepads !== 'function') return false;
      for (const pad of root.navigator.getGamepads() || []) if (pad && pad.connected !== false) return true;
    } catch { /* no pad API */ }
    return false;
  }
  const checkLock = guard(() => {
    const S = root.ArcadeSound, a = root.ArcadeAudio;
    const locked = Boolean(S && S.__engine && S.state !== 'running' && !(a && a.muted) && !doc.hidden);
    const show = locked && padPresent();
    if (hint.hidden === !show) return;
    if (show && !hint.isConnected) doc.body.append(hint);
    hint.hidden = !show;
  });
  if (doc.body) {
    root.setInterval(checkLock, 1000);
    root.addEventListener('gamepadconnected', checkLock);
    for (const type of ['pointerdown', 'keydown', 'touchend']) root.addEventListener(type, () => root.setTimeout(checkLock, 120), { capture: true, passive: true });
    checkLock();
  }

  // ------------------------------------------------------------------ online co-op lobby (coop-net.js)
  const lobby = $('coop-lobby');
  if (lobby) {
    let seats = 0, playing = false;
    new MutationObserver(guard(() => {
      const status = lobby.querySelector('p[role="status"]');
      const statusText = status ? status.textContent || '' : '';
      let seatText = '';
      for (const p of lobby.querySelectorAll('p:not([role])')) seatText += ' ' + (p.textContent || '');
      const count = (seatText.match(/\bP\d+:/g) || []).length;
      const go = /\bPlaying\b/.test(statusText);
      if (go && !playing) emit('coop.lobby.go');
      else if (count >= 2 && seats < 2) emit('coop.lobby.joined');
      seats = count;
      playing = go;
    })).observe(lobby, { childList: true, characterData: true, subtree: true });
  }
})(typeof window !== 'undefined' ? window : globalThis);
