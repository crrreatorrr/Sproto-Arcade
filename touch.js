/* On-screen touch controls for both pages (story mode in legacy.html, Machine Trials in index.html).
 * Classic script, loaded after gamepad.js. Like the controller it is only another input source:
 * during play the stick and the buttons send the same key events the keyboard sends (synthetic
 * keydown/keyup on window), so the games' input code, timing, damage and replays are unchanged.
 * Local 2P reads real keys and pads only, so there game.js asks seatFrame() for player 1 instead.
 *
 * Fingers are followed by pointerId from window listeners and matched to the controls by geometry;
 * the drawn controls take no events themselves. Menus are ordinary buttons and need nothing here.
 * The pure model (layout, pointers, codes) is exported as SprotoTouch for
 * runtime/fixtures/touch.test.js; the browser driver at the bottom runs only when the page includes
 * this file with data-profile="story" or "trials". Layout and reasons: README "Touch". */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'sproto-arcade-touch-v1';
  const TUNING = Object.freeze({
    deadzone: 0.08,    // of the stick radius; with gamepad.js's move threshold a direction starts at about 16 px
    slop: 14,          // px around a button that still count as pressing it
    slideSlop: 18,     // px a pressed thumb may drift past the rim before the button lets go
    slideInto: 0.85,   // of a neighbour's radius: how far a sliding thumb must reach into it
    holdMs: 400,       // how long Retry is held before it restarts the run
    repeatMs: 100      // held codes are repeated this often, as a keyboard does
  });
  const SIZES = Object.freeze({ S: 0.88, M: 1, L: 1.15 });
  const DEFAULTS = Object.freeze({ mode: 'auto', size: 'M', side: 'left' });

  // Each control: the action in controls.js, the code the games read, and its place as
  // [across, up, radius] in px from the bottom corner under the right thumb (size M, 390 px high).
  const control = (id, action, code, spot, more) => Object.freeze({ id, action, code, spot, ...more });
  const COMMON = [
    control('jump', 'jump', 'Space', [50, 50, 42], { label: 'JUMP' }),
    control('dash', 'dash', 'ShiftLeft', [138, 42, 34], { label: 'DASH' }),
    control('shield', 'shield', 'KeyX', [42, 138, 34], { label: 'SHIELD' })
  ];
  const PROFILES = Object.freeze({
    story: Object.freeze({
      stickUpOnGround: false, // Up also jumps on foot there, as on the controller
      controls: Object.freeze([...COMMON,
        control('c', 'missile', 'KeyC', [114, 114, 29], { label: 'MISSILE' }),
        control('v', 'bomb', 'KeyV', [100, 184, 29], { label: 'BOMB' })])
    }),
    trials: Object.freeze({
      stickUpOnGround: true,
      controls: Object.freeze([...COMMON,
        control('c', 'beam', 'KeyC', [114, 114, 29], { label: 'BEAM' }),
        control('v', 'bomb', 'KeyV', [100, 184, 29], { label: 'BALL' }),
        control('power', 'power', 'KeyF', [172, 178, 28], { label: 'POWER' }),
        control('replace', 'replace', 'KeyE', [184, 110, 25], { label: 'SWAP' }),
        // One stray press would restart the run, so it sits by Pause and asks for a short hold.
        control('retry', 'retry', 'KeyR', null, { label: 'RETRY', hold: true })])
    })
  });

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  function normalizeSettings(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return { mode: pick(r.mode, ['auto', 'on', 'off'], DEFAULTS.mode), size: pick(r.size, Object.keys(SIZES), DEFAULTS.size), side: pick(r.side, ['left', 'right'], DEFAULTS.side) };
  }

  // Auto: a phone or tablet shows the controls at once; a keyboard, mouse or controller hides them
  // until the next touch. In Local 2P those devices belong to player 2, so player 1 keeps the buttons.
  function shows({ mode, input, coarse, touched, local }) {
    if (mode !== 'auto') return mode === 'on';
    if (input === 'touch' || (!input && coarse)) return true;
    return Boolean(local && touched);
  }

  // What C and V are in the current vehicle, short enough for a button.
  function specialLabels({ profile, flying, naval, jet }) {
    if (naval) return ['TORPEDO', 'MINE'];
    if (profile === 'trials') return jet ? ['MISSILE', 'HEAVY'] : ['BEAM', 'BALL'];
    if (jet) return ['MISSILE', 'CHARGE'];
    return flying ? ['LASER', 'BALL'] : ['MISSILE', 'BOMB'];
  }

  /** Places everything in CSS px. w/h: the window; insets: the safe area {t,r,b,l}; screen: the 16:9
   *  picture {l,t,r,b}; side: the stick's side. Side bars are used first, the picture as little as
   *  possible, and in portrait nothing covers it. */
  function layout({ w, h, insets, screen, size, side, profile }) {
    const portrait = h > w, flip = side === 'right';
    const near = flip ? insets.r : insets.l, far = flip ? insets.l : insets.r;
    const s = (SIZES[size] || 1) * clamp((portrait ? w : h) / 390, 0.92, 1.15);
    const controls = PROFILES[profile].controls, spots = controls.filter(c => c.spot);
    const tall = Math.max(...spots.map(c => c.spot[1] + c.spot[2])) * s;
    // In portrait the thumbs rest higher than the bottom edge, when there is room for that.
    const lift = portrait ? clamp((h - insets.b - screen.b - tall - 16) / 3, 0, 56) : 0;
    const floor = h - insets.b - 8 - lift, x = v => (flip ? w - v : v);
    const buttons = {};
    let edge = w;
    for (const c of spots) {
      const r = Math.max(24, c.spot[2] * s), cx = w - far - 8 - Math.max(r, c.spot[0] * s);
      buttons[c.id] = { x: x(cx), y: floor - Math.max(r, c.spot[1] * s), r };
      edge = Math.min(edge, cx - r);
    }
    const r = 52 * s, rest = { x: x(near + 12 + r), y: floor - 4 - r };
    // Pause (pixel-bar.js's own button) stays top right on either side; hearts are top left.
    const pause = { x: w - insets.r - 32, y: portrait ? Math.max(insets.t + 24, screen.t - 32) : insets.t + 32, r: 24 };
    let top = portrait ? screen.b : h * 0.24;
    if (controls.some(c => c.hold)) {
      buttons.retry = portrait ? { x: pause.x - 58, y: pause.y, r: 24 } : { x: pause.x, y: pause.y + 58, r: 24 };
      if (flip && !portrait) top = Math.max(top, buttons.retry.y + 24 + 6);
    }
    const reach = Math.min(w * 0.45, edge - 4);
    const zone = { l: flip ? w - reach : 0, r: flip ? w : reach, t: top, b: h };
    // How far the pause button reaches into the picture: the pages move their top-right text by it.
    const hudInset = portrait ? 0 : Math.max(0, screen.r - (pause.x - pause.r) + 6);
    return { portrait, scale: s, stick: { rest, r, zone }, buttons, pause, hudInset };
  }

  /** Follows fingers and turns them into held codes. send(type, code, repeat) delivers a key event;
   *  othersHold(code) says whether the keyboard or a pad holds that code too. */
  function createModel({ profile, send, othersHold = () => false }) {
    const spec = PROFILES[profile], byId = Object.fromEntries(spec.controls.map(c => [c.id, c]));
    const G = root.SprotoGamepad;
    const fingers = new Map(); // pointerId -> { kind: 'stick' | 'button' | 'hold' | 'dead', ... }
    let place = null, hidden = new Set(), flying = false, held = new Set(), taps = new Set(), repeatAt = 0;

    function wanted() {
      const codes = new Set();
      for (const f of fingers.values()) {
        if (f.kind === 'stick') for (const code of f.codes) codes.add(code);
        else if (f.kind === 'button') { if (f.over) codes.add(byId[f.over].code); if (f.jump) codes.add('Space'); }
      }
      return codes;
    }
    function sync() {
      const next = wanted(), before = held;
      held = next;
      for (const code of before) if (!next.has(code) && !othersHold(code)) send('keyup', code, false);
      for (const code of next) if (!before.has(code)) { taps.add(code); send('keydown', code, false); }
    }
    // A press is always a fresh edge, also while another finger holds the same button.
    function press(code) {
      if (!held.has(code)) return;
      taps.add(code);
      send('keyup', code, false);
      send('keydown', code, false);
    }
    function aim(f) {
      const { r } = place.stick, dirs = G.stickDirections(G.radialDeadzone((f.x - f.ox) / r, (f.y - f.oy) / r, TUNING.deadzone), flying, spec.stickUpOnGround);
      f.codes = [dirs.left && 'ArrowLeft', dirs.right && 'ArrowRight', dirs.up && 'ArrowUp', dirs.down && 'ArrowDown'].filter(Boolean);
    }
    function buttonAt(x, y, fits) {
      let best = null, score = Infinity;
      for (const [id, b] of Object.entries(place.buttons)) {
        if (hidden.has(id)) continue;
        const gap = Math.hypot(x - b.x, y - b.y) - b.r;
        if (gap < score && fits(gap, b, byId[id])) { best = id; score = gap; }
      }
      return best;
    }
    const stickFinger = () => { for (const f of fingers.values()) if (f.kind === 'stick') return f; return null; };

    const model = {
      setLayout(next) { place = next; },
      setHidden(ids) {
        hidden = ids;
        for (const f of fingers.values()) if (f.kind === 'button' && f.over && hidden.has(f.over)) f.over = null;
        sync();
      },
      setContext(next) {
        if (Boolean(next.flying) === flying) return;
        flying = Boolean(next.flying);
        const f = stickFinger();
        if (f) { aim(f); sync(); }
      },
      /** A finger landed. Returns whether it is on a control. */
      down(id, x, y, now, type) {
        if (!place) return false;
        const over = buttonAt(x, y, gap => gap <= TUNING.slop), z = place.stick.zone;
        if (over && byId[over].hold) fingers.set(id, { kind: 'hold', over, since: now, type });
        else if (over) {
          const again = held.has(byId[over].code);
          fingers.set(id, { kind: 'button', over, jump: false, type });
          if (again) press(byId[over].code); else sync();
        } else if (x >= z.l && x <= z.r && y >= z.t && y <= z.b) {
          if (stickFinger()) fingers.set(id, { kind: 'dead', type });
          else fingers.set(id, { kind: 'stick', ox: x, oy: y, x, y, codes: [], type });
        } else return false;
        return true;
      },
      move(id, x, y) {
        const f = fingers.get(id);
        if (!f || f.kind === 'dead') return;
        if (f.kind === 'stick') {
          f.x = x; f.y = y;
          // Past the rim the base follows the thumb, so turning round takes no longer from there.
          const far = Math.hypot(x - f.ox, y - f.oy), r = place.stick.r;
          if (far > r) { f.ox = x - (x - f.ox) / far * r; f.oy = y - (y - f.oy) / far * r; }
          aim(f);
          sync();
          return;
        }
        const b = f.over && place.buttons[f.over], off = b ? Math.hypot(x - b.x, y - b.y) - b.r : Infinity;
        if (f.kind === 'hold') { if (off > TUNING.slideSlop) f.kind = 'dead'; return; }
        const into = buttonAt(x, y, (gap, spot, c) => !c.hold && gap <= -spot.r * (1 - TUNING.slideInto));
        if (into && into !== f.over) {
          // The other actions only need their press, so a jump stays held while the thumb rolls to them.
          const jump = into !== 'jump' && (f.jump || f.over === 'jump'), again = held.has(byId[into].code);
          f.over = into; f.jump = jump;
          sync();
          if (again) press(byId[into].code);
        } else if (!into && off > TUNING.slideSlop) { f.over = null; f.jump = false; sync(); }
      },
      up(id) { if (fingers.delete(id)) sync(); },
      cancel(id) { model.up(id); },
      /** Lets go of everything. Fingers still down do nothing until they lift. */
      releaseAll() {
        for (const f of fingers.values()) f.kind = 'dead';
        sync();
        taps.clear();
      },
      /** The browser says no finger is left: forget any whose end was never reported. */
      noTouches() {
        for (const [id, f] of fingers) if (f.type !== 'mouse') fingers.delete(id);
        sync();
      },
      /** Another device let go of a code a finger still holds: hold it again, without a new press. */
      reassert(code) { if (!held.has(code)) return false; send('keydown', code, true); return true; },
      /** Presses a held button again (Swap, when the pilot reaches the pickup). */
      repress(id) { for (const f of fingers.values()) if (f.kind === 'button' && f.over === id) { press(byId[id].code); return; } },
      frame(now) {
        for (const f of fingers.values()) {
          if (f.kind !== 'hold' || now - f.since < TUNING.holdMs) continue;
          f.kind = 'dead';
          taps.add(byId[f.over].code);
          send('keydown', byId[f.over].code, false);
          send('keyup', byId[f.over].code, false);
        }
        // Machine Trials clears its held keys on a restart; a keyboard's repeat brings them back.
        if (now - repeatAt >= TUNING.repeatMs) { repeatAt = now; for (const code of held) send('keydown', code, true); }
      },
      /** Player 1's input for one Local 2P tick; reading it uses up the taps. */
      takeSeat() {
        const has = code => held.has(code), tap = (...codes) => codes.some(code => taps.has(code));
        const frame = { left: has('ArrowLeft'), right: has('ArrowRight'), up: has('ArrowUp'), down: has('ArrowDown'),
          jump: tap('Space', 'ArrowUp'), jumpHeld: has('Space') || has('ArrowUp'), dash: tap('ShiftLeft'),
          shield: tap('KeyX'), missile: tap('KeyC'), bomb: tap('KeyV') };
        taps.clear();
        return frame;
      },
      held: () => new Set(held),
      fingers: () => fingers.size,
      owns: id => fingers.has(id),
      /** For drawing: which buttons are down, the stick's base and thumb, and the hold's progress. */
      view(now) {
        const down = new Set(), f = stickFinger();
        let hold = 0;
        for (const p of fingers.values()) {
          if (p.kind === 'button') { if (p.over) down.add(p.over); if (p.jump) down.add('jump'); }
          else if (p.kind === 'hold') { down.add(p.over); hold = clamp((now - p.since) / TUNING.holdMs, 0, 1); }
        }
        return { down, hold, stick: f ? { ox: f.ox, oy: f.oy, x: f.x, y: f.y } : null };
      }
    };
    return model;
  }

  const api = { STORAGE_KEY, TUNING, SIZES, PROFILES, normalizeSettings, shows, specialLabels, layout, createModel };
  root.SprotoTouch = api;
  if (typeof module === 'object' && module.exports) module.exports = api;

  // ---------------------------------------------------------------- browser driver
  if (typeof document === 'undefined') return;
  const script = document.currentScript;
  const profile = script && script.dataset && script.dataset.profile;
  if (!PROFILES[profile] || !root.PointerEvent || !root.ArcadeGamepad) return;
  const story = profile === 'story', html = document.documentElement, $ = id => document.getElementById(id);
  const attempt = (fn, fallback) => { try { const v = fn(); return v === undefined ? fallback : v; } catch { return fallback; } };
  const coarse = Boolean(root.matchMedia && root.matchMedia('(pointer: coarse)').matches);

  let settings = attempt(() => normalizeSettings(JSON.parse(root.localStorage.getItem(STORAGE_KEY))), normalizeSettings(null));
  let touched = coarse, running = false, playing = false, playSince = 0, place = null, portrait = null, status = {}, lastPointer = '', guardUntil = 0;
  // A phone's prompts name the buttons from the first screen on; any other device takes over later.
  if (coarse && !html.dataset.input) html.dataset.input = 'touch';

  // game.js keeps its state in top-level script bindings; read them without touching them.
  /* global mode, pause, player, players, boss, coopConfig, densityShots, phaseShift, isFlying, isNaval, isChase, LEVELS, levelIndex, NAVAL_WEAPONS */
  const app = () => root.ArcadeApp;
  const localRun = () => story && attempt(() => Boolean(players && coopConfig && coopConfig.kind === 'local'), false);
  const active = () => shows({ mode: settings.mode, input: html.dataset.input || '', coarse, touched, local: localRun() });
  const inPlay = () => root.ArcadeGamepad.playing();
  /** Whether on-screen text should name these buttons rather than keys. */
  const prompts = () => active() && (localRun() || (html.dataset.input || 'touch') === 'touch');
  // The pause every page already has. In an online match story mode's pause() does nothing.
  function pausePage() {
    if (!inPlay()) return;
    if (story) attempt(() => { if (mode === 'play') pause(); }); else if (!app().paused) app().togglePause();
  }

  // ---- What the buttons say. state: 'ready' | 'wait' | 'on' | 'off' | 'call' | 'hidden'.
  const wait = (left, total) => (left > 0 ? { state: 'wait', left, part: clamp(left / total, 0, 1) } : { state: 'ready' });
  function storyStatus() {
    const p = players ? players[coopConfig && coopConfig.kind === 'online' ? coopConfig.seat : 0] : player;
    if (!p) return {};
    const jet = LEVELS[levelIndex].id === 7, names = specialLabels({ profile, flying: isFlying(), naval: isNaval(), jet });
    const chase = isChase(), offline = Boolean(densityShots.length || phaseShift || !boss || !boss.hp);
    const special = (left, total, label) => ({ ...(chase ? { state: 'hidden' } : offline ? { state: 'off' } : wait(left, total)), label });
    const cue = $('cue');
    return {
      dash: wait(p.dashWait, 24),
      shield: p.shield ? { state: 'on' } : p.shieldWait ? wait(p.shieldWait, 600) : { state: cue && /^SHIELD NOW/.test(cue.textContent) ? 'call' : 'ready' },
      c: special(p.missileWait, 120, names[0]),
      v: special(p.bombWait, 180, names[1])
    };
  }
  const PILOT_HEIGHT = 52; // world.js STANDING_HEIGHT
  const WEAPONS = { 'prism-rail': 'PRISM', 'ricochet-mine': 'MINE', 'echo-decoy': 'DECOY' };
  function trialsStatus() {
    const w = app().world;
    if (!w) return {};
    const p = w.player, naval = Boolean(w.phase.naval), jet = w.stage.number === 7, names = specialLabels({ profile, naval, jet });
    const guns = naval && typeof NAVAL_WEAPONS !== 'undefined' ? [NAVAL_WEAPONS.light.cooldown, NAVAL_WEAPONS.heavy.cooldown] : [90, 120];
    const offline = Boolean(w.densityBarrage || w.state !== 'playing'), slot = w.weapons && w.weapons.snapshot();
    const loaded = Boolean(slot && slot.charges > 0), pickups = (w.pickups || []).filter(k => !k.removed);
    // The boxes of world.js collectPickups, so the button lights exactly when Swap works.
    const touching = pickups.some(k => Math.abs(k.x - p.x) < 34 && k.y > p.y - PILOT_HEIGHT && k.y < p.y + 36);
    return {
      dash: wait(p.dashWait, 40),
      shield: p.shield ? { state: 'on' } : wait(p.shieldWait, 150),
      c: { ...(offline ? { state: 'off' } : wait(p.beamWait, guns[0])), label: names[0] },
      v: { ...(offline ? { state: 'off' } : wait(p.bombWait, guns[1])), label: names[1] },
      power: { state: !loaded ? 'hidden' : offline ? 'off' : 'ready', label: loaded ? (WEAPONS[slot.weapon] || 'POWER') + ' ' + slot.charges : '' },
      replace: { state: !loaded || !pickups.length ? 'hidden' : touching ? 'call' : 'ready' }
    };
  }
  const readStatus = () => attempt(story ? storyStatus : trialsStatus, {});

  // ---- The drawn controls.
  const ICONS = {
    jump: 'M12 2l9 9h-5v5H8v-5H3zM8 18h8v3H8z',
    dash: 'M3 4h4l6 8-6 8H3l6-8zM12 4h4l6 8-6 8h-4l6-8z',
    shield: 'M12 1l9 11-9 11L3 12zM12 6l-5 6 5 6 5-6z',
    c: 'M2 9h10l3-4h3l-1 4c3 .4 5 1.5 5 3s-2 2.6-5 3l1 4h-3l-3-4H2l3-3z',
    v: 'M10 7a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM14 6l3-4 4 3-3 4z',
    power: 'M12 1l3 7.5 8 .5-6 5 2 8-7-4.5L5 22l2-8-6-5 8-.5z',
    replace: 'M7 3v4h12v4H7v4L1 9zM17 21v-4H5v-4h12V9l6 6z',
    retry: 'M12 4a8 8 0 1 1-7.7 5.8l3.5 1A4.4 4.4 0 1 0 12 7.6V11L5.5 6 12 1z'
  };
  const make = (tag, className, parent) => { const el = document.createElement(tag); el.className = className; if (parent) parent.append(el); return el; };
  let layer = null, stickEl, thumbEl, hintEl, probe, pauseEl, inset = -1;
  const parts = {};
  function build() {
    layer = make('div', 'touch-layer');
    layer.id = 'touch-layer';
    layer.hidden = true;
    layer.setAttribute('aria-hidden', 'true');
    probe = make('i', 'touch-probe', layer);
    stickEl = make('div', 'touch-stick', layer);
    thumbEl = make('i', 'touch-thumb', stickEl);
    for (const c of PROFILES[profile].controls) {
      const el = make('div', 'touch-button', layer);
      el.dataset.control = c.id;
      el.innerHTML = '<svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="' + ICONS[c.id] + '"/></svg><b></b>';
      parts[c.id] = { el, text: el.lastChild, shown: '' };
      if (c.hold) parts[c.id].text.textContent = c.label;
    }
    hintEl = make('p', 'touch-hint', layer);
    hintEl.textContent = 'Rotate your phone for a bigger picture';
    hintEl.hidden = true;
    document.body.append(layer);
    // The one pause button (pixel-bar.js) moves out of the 16:9 screen, so it can sit in a side bar.
    pauseEl = document.querySelector('.pb-touch-pause');
    if (pauseEl) document.body.append(pauseEl);
    // The picture settles a moment after a start (full screen, browser bars, the menu's own size),
    // and the safe area can change while the window does not.
    if (root.ResizeObserver) {
      const settled = new ResizeObserver(() => { if (playing) arrange(); });
      settled.observe(document.querySelector('.screen'));
      settled.observe(probe, { box: 'border-box' });
    }
  }

  const model = createModel({ profile, send, othersHold: code => others.has(code) });
  let sending = false;
  function send(type, code, repeat) {
    sending = true;
    try { root.dispatchEvent(new KeyboardEvent(type, { code, key: root.SprotoGamepad.keyName(code), repeat, bubbles: true, cancelable: true })); }
    finally { sending = false; }
  }
  // Codes held by the keyboard, controls.js's translation or a controller: every key event that is
  // not from here. They share codes with the buttons, so neither side may release the other's.
  // Bubble phase and loaded last, so the game has already read the event. A key held as play begins
  // still counts, so a screen change does not clear this; macOS sends no keyup for keys let go
  // while Cmd is down, so Cmd's own does.
  const others = new Set();
  root.addEventListener('keydown', e => { if (!sending) others.add(e.code); });
  root.addEventListener('keyup', e => {
    if (sending) return;
    if (/^Meta/.test(e.code)) others.clear();
    others.delete(e.code);
    model.reassert(e.code);
  });

  function arrange() {
    const box = document.querySelector('.screen').getBoundingClientRect(), pad = getComputedStyle(probe), px = v => parseFloat(v) || 0;
    place = layout({ w: root.innerWidth, h: root.innerHeight, size: settings.size, side: settings.side, profile,
      insets: { t: px(pad.paddingTop), r: px(pad.paddingRight), b: px(pad.paddingBottom), l: px(pad.paddingLeft) },
      screen: { l: box.left, t: box.top, r: box.right, b: box.bottom } });
    model.setLayout(place);
    const put = (el, { x, y, r }) => { el.style.left = x - r + 'px'; el.style.top = y - r + 'px'; el.style.width = el.style.height = r * 2 + 'px'; el.style.setProperty('--r', r + 'px'); };
    for (const [id, spot] of Object.entries(place.buttons)) put(parts[id].el, spot);
    put(stickEl, { ...place.stick.rest, r: place.stick.r });
    html.style.setProperty('--touch-pause-x', place.pause.x - place.pause.r + 'px');
    html.style.setProperty('--touch-pause-y', place.pause.y - place.pause.r + 'px');
    if (!place.portrait) hintEl.hidden = true;
    hintEl.style.top = place.pause.y - 12 + 'px';
    hintEl.style.right = root.innerWidth - Math.min(place.pause.x, place.buttons.retry ? place.buttons.retry.x : Infinity) + 34 + 'px';
    drawStick(null);
  }
  function drawStick(stick) {
    const { rest, r } = place.stick, s = stick || { ox: rest.x, oy: rest.y, x: rest.x, y: rest.y };
    stickEl.style.transform = 'translate(' + (s.ox - rest.x) + 'px,' + (s.oy - rest.y) + 'px)';
    thumbEl.style.transform = 'translate(' + clamp(s.x - s.ox, -r, r) + 'px,' + clamp(s.y - s.oy, -r, r) + 'px)';
    stickEl.classList.toggle('down', Boolean(stick));
  }
  // No pause button (online), no gap for it.
  const pauseInset = () => (playing && pauseEl && !pauseEl.hidden ? place.hudInset : 0);
  function draw(now) {
    const v = model.view(now), gap = pauseInset();
    if (gap !== inset) { inset = gap; html.style.setProperty('--touch-hud-inset', gap + 'px'); }
    drawStick(v.stick);
    for (const c of PROFILES[profile].controls) {
      const part = parts[c.id], s = status[c.id] || { state: 'ready' };
      const left = c.hold ? v.hold : Math.ceil((s.part || 0) * 24) / 24;
      // A long wait counts down in seconds in place of the name.
      const text = s.state === 'wait' && s.left >= 90 ? Math.ceil(s.left / 60) + 's' : s.label || c.label;
      const shown = [s.state, left, text, v.down.has(c.id)].join('|');
      if (shown === part.shown) continue;
      part.shown = shown;
      part.el.dataset.state = s.state;
      part.el.classList.toggle('down', v.down.has(c.id));
      part.el.style.setProperty('--part', left);
      if (part.text.textContent !== text) part.text.textContent = text;
    }
  }

  // ---- Showing, hiding and letting go.
  function setPlaying(next, now) {
    playing = next;
    model.releaseAll();
    layer.hidden = !next;
    html.toggleAttribute('data-touch-play', next);
    if (next) {
      playSince = now;
      arrange();
      if (place.portrait && !setPlaying.hinted) {
        setPlaying.hinted = true;
        hintEl.hidden = false;
        root.setTimeout(() => { hintEl.hidden = true; }, 7000);
      }
    } else guardUntil = now + 450;
  }
  function frame() {
    const now = performance.now(), on = active();
    html.toggleAttribute('data-touch-ui', on);
    const next = on && inPlay();
    if (next !== playing) setPlaying(next, now);
    if (!on) { running = false; repaintPrompts(); return; }
    if (playing) {
      const before = status.replace && status.replace.state;
      status = readStatus();
      model.setHidden(new Set(Object.keys(status).filter(id => status[id].state === 'hidden')));
      model.setContext({ flying: root.ArcadeGamepad.flying() });
      if (before !== 'call' && status.replace && status.replace.state === 'call') model.repress('replace');
      model.frame(now);
      draw(now);
    }
    requestAnimationFrame(frame);
  }
  let prompted = null;
  function repaintPrompts() {
    const now = prompts();
    if (now === prompted) return;
    prompted = now;
    attempt(() => root.ArcadeControls.refresh());
  }
  // Runs only while the controls are in use; a keyboard or controller player never pays for it.
  function wake() {
    if (active()) {
      if (!layer) build();
      html.toggleAttribute('data-touch-ui', true);
      if (!running) { running = true; requestAnimationFrame(frame); }
    }
    repaintPrompts();
  }
  new MutationObserver(wake).observe(html, { attributes: true, attributeFilter: ['data-input'] });
  // Local 2P started by player 2's controller or keyboard: the run itself turns the buttons on.
  const menuEl = story ? document.querySelector('.overlay') : $('curtain');
  if (menuEl) new MutationObserver(wake).observe(menuEl, { attributes: true, attributeFilter: ['hidden'] });

  // ---- Fingers.
  const NATIVE = 'button,a[href],select,input,textarea,summary';
  let mousePaused = false;
  // Browsers send no click for a second finger. Pause and Skip must work while the stick is held, and
  // Resume while the thumb from before the pause still rests on the glass, so those are clicked here.
  const pressed = new Map(); // pointerId -> { button, playing } for a page button under that finger
  let clickedAt = -Infinity;
  root.addEventListener('pointerdown', e => {
    lastPointer = e.pointerType;
    mousePaused = false;
    clickedAt = -Infinity; // a click from here on belongs to this press
    if (e.pointerType !== 'mouse') touched = true;
    // A mouse press hides the controls (Auto) before its click arrives, so Pause answers the press.
    if (playing && e.pointerType === 'mouse' && e.button === 0 && e.target === pauseEl) { mousePaused = true; pauseEl.click(); return; }
    const button = e.target && e.target.closest && e.target.closest(NATIVE);
    if (button && e.pointerType !== 'mouse' && (playing || model.fingers())) pressed.set(e.pointerId, { button, playing });
    // A touch that only brings the controls back presses nothing the player could not see.
    if (button || !playing || !active() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const now = performance.now();
    if (!model.down(e.pointerId, e.clientX, e.clientY, now, e.pointerType)) return;
    e.preventDefault();
    draw(now);
  });
  root.addEventListener('pointermove', e => { if (playing && model.owns(e.pointerId)) model.move(e.pointerId, e.clientX, e.clientY); });
  function lift(e) {
    const press = pressed.get(e.pointerId);
    pressed.delete(e.pointerId);
    model.up(e.pointerId);
    if (!press || e.type !== 'pointerup' || press.playing !== playing || (!playing && performance.now() < guardUntil)) return;
    const at = document.elementFromPoint(e.clientX, e.clientY);
    if (at && press.button.contains(at)) { clickedAt = performance.now(); press.button.click(); }
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) root.addEventListener(type, lift);
  // During play a touch is the game's alone: no scroll, zoom, callout, back swipe or delayed click.
  root.addEventListener('touchstart', e => { if (playing && e.cancelable) e.preventDefault(); }, { passive: false });
  for (const type of ['touchend', 'touchcancel']) root.addEventListener(type, e => { if (!e.touches.length) model.noTouches(); });
  for (const type of ['contextmenu', 'gesturestart', 'selectstart']) root.addEventListener(type, e => { if (playing) e.preventDefault(); });
  // A thumb still tapping when a knockout or clear screen opens must not press its button.
  root.addEventListener('click', e => {
    if (e.isTrusted && mousePaused && e.target === pauseEl) { e.stopImmediatePropagation(); return; }
    // The browser's own click for a tap already answered above.
    if (e.isTrusted && lastPointer === 'touch' && performance.now() - clickedAt < 350) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!e.isTrusted || lastPointer !== 'touch' || performance.now() >= guardUntil) return;
    if (!menuEl || menuEl.hidden || !/^(lost|clear|won)$/.test(menuEl.dataset.mode || '')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  // ---- Losing the screen: let go first, then pause where that would otherwise cost a heart.
  root.addEventListener('blur', () => { others.clear(); model.releaseAll(); });
  root.addEventListener('pagehide', () => model.releaseAll());
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) { model.releaseAll(); pausePage(); } });
  function resized() {
    const turned = root.innerHeight > root.innerWidth, flipped = portrait !== null && turned !== portrait;
    portrait = turned;
    if (!playing) return;
    model.releaseAll();
    arrange();
    // Starting full screen may turn the phone by itself; only a turn during the fight pauses.
    if (flipped && performance.now() - playSince > 1500) pausePage();
  }
  portrait = root.innerHeight > root.innerWidth;
  root.addEventListener('resize', resized);
  root.addEventListener('orientationchange', () => {
    model.releaseAll();
    // Half a turn keeps the size but may move the notch to the other side.
    requestAnimationFrame(() => { if (playing) arrange(); });
  });

  // ---- Settings rows (Settings > Controls calls mountSettings with its own container).
  const ROWS = [
    { key: 'mode', title: 'Touch buttons', options: [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']] },
    { key: 'size', title: 'Button size', options: [['S', 'Small'], ['M', 'Medium'], ['L', 'Large']] },
    { key: 'side', title: 'Stick side', options: [['left', 'Left'], ['right', 'Right']] }
  ];
  const mounted = new Set();
  function change(key, value) {
    settings = normalizeSettings({ ...settings, [key]: value });
    attempt(() => root.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)));
    wake();
    if (playing) { model.releaseAll(); arrange(); }
    for (const paint of mounted) paint();
  }
  function mountSettings(container) {
    const rows = ROWS.map(row => {
      const el = make('div', 'pb-tabs touch-setting', container);
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', row.title);
      make('span', '', el).textContent = row.title;
      return row.options.map(([value, label]) => {
        const b = make('button', '', el);
        b.type = 'button';
        b.textContent = label;
        b.addEventListener('click', () => change(row.key, value));
        return { b, key: row.key, value };
      });
    }).flat();
    const paint = () => {
      if (!rows[0].b.isConnected && paint.shown) { mounted.delete(paint); return; }
      paint.shown = rows[0].b.isConnected;
      for (const { b, key, value } of rows) b.setAttribute('aria-pressed', String(settings[key] === value));
    };
    mounted.add(paint);
    paint();
  }

  // ---- Words for the pages' own text (controls.js prompt(), game.js, rework.js).
  const WORDS = { left: 'STICK ←', right: 'STICK →', up: 'STICK ↑', down: 'STICK ↓', power: '★', pause: 'Ⅱ' };
  function promptLabel(action) {
    if (!prompts()) return '';
    if (WORDS[action]) return WORDS[action];
    const c = PROFILES[profile].controls.find(k => k.action === action);
    if (!c) return '';
    // On a menu the vehicle may have changed since the last played frame, so ask again.
    return (readStatus()[c.id] || {}).label || c.id === 'c' && specials()[0] || c.id === 'v' && specials()[1] || c.label;
  }
  const specials = () => attempt(() => (story ? specialLabels({ profile, flying: isFlying(), naval: isNaval(), jet: LEVELS[levelIndex].id === 7 }) : specialLabels({ profile })), ['C', 'V']);

  root.ArcadeTouch = {
    get mode() { return settings.mode; },
    setMode: v => change('mode', v),
    get size() { return settings.size; },
    setSize: v => change('size', v),
    get side() { return settings.side; },
    setSide: v => change('side', v),
    active,
    prompts,
    promptLabel,
    releaseAll: () => model.releaseAll(),
    mountSettings,
    /** Player 1's frame in Local 2P, or null while the touch controls are not in use. */
    seatFrame: () => (playing ? model.takeSeat() : null),
    /** How far the pause button reaches into the picture, in the canvas's own px. */
    hudInset: () => { const gap = pauseInset(), c = gap && document.querySelector('.screen canvas'); return c ? gap * c.width / c.getBoundingClientRect().width : 0; },
    help: () => 'Drag anywhere on the ' + settings.side + ' side to move; pull down to crouch or fly down. Tap JUMP twice to reach high platforms, and hold it to jump higher. DASH goes through marked openings and SHIELD stops incoming attacks. Slide a thumb from one button to the next without lifting it.',
    state: () => ({ ...settings, active: active(), playing, held: [...model.held()].sort(), fingers: model.fingers(), layout: place, status, prompts: prompts() })
  };
  prompted = false;
  wake();
})(typeof globalThis !== 'undefined' ? globalThis : this);
