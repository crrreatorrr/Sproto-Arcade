/* The graphics setting and phone display behaviour for both pages. Classic script, no dependencies,
 * loaded right after controls.js and before any art code.
 *
 * Graphics is Auto, High or Low. High is the game as it has always looked. Low is for weak phones: it
 * drops scenery motion and full-screen glows (each draw site asks ArcadeDisplay.low) and never a tell,
 * a chevron, a shield cue, a pickup, a hazard or a projectile. It is presentation only: the
 * simulation still runs every 60 Hz step and never reads it.
 *
 * Auto is always High on a computer. On a touch device it starts from what the browser says about the
 * hardware, and if a fight then cannot hold its frame rate it steps to Low once, for this visit.
 *
 * The pure model is exported for runtime/fixtures/display.test.js; the browser driver at the bottom
 * runs only when the page includes this file with data-profile="story" or "trials". */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'sproto-arcade-graphics-v1';
  const SETTINGS = Object.freeze(['auto', 'high', 'low']);
  const clean = value => (SETTINGS.includes(value) ? value : 'auto');

  // A phone, held either way: its short side is under 540 CSS px. Tablets are wider.
  const PHONE_SIDE = 540;
  const isPhone = hints => Boolean(hints.coarse) && Math.min(hints.width || Infinity, hints.height || Infinity) < PHONE_SIDE;

  /** What Auto starts on. Core count alone says nothing (every iPhone reports few), so it only
   *  counts together with deviceMemory, which iOS does not have: an iPhone starts High. */
  function startQuality(hints) {
    if (!isPhone(hints)) return 'high';
    const memory = Number(hints.memory) || 0, cores = Number(hints.cores) || 0;
    if (!memory) return 'high';
    return memory <= 3 || cores > 0 && cores <= 4 && memory <= 4 ? 'low' : 'high';
  }

  /** The quality to draw at. `slow` is the meter's verdict for this visit. */
  function effective(setting, hints, slow) {
    if (setting === 'high' || setting === 'low') return setting;
    if (!hints.coarse) return 'high';
    return slow ? 'low' : startQuality(hints);
  }

  // Frame-time meter. Times are milliseconds between drawn frames during play.
  const METER = Object.freeze({
    settle: 3000,  // ignored after a start, a resume or a return to the tab: art is still uploading
    hitch: 250,    // a gap this long is a stall (a decode, a phone call), not the frame rate
    window: 4000,  // play time judged at once
    slow: 22,      // a typical frame longer than this is under about 45 frames a second
    needed: 2      // slow windows in a row, in one stretch of play, before the verdict
  });
  /** push(gap) returns true exactly once: when the game has been too slow for long enough. */
  function createMeter(rules = METER) {
    let settled = 0, frames = [], total = 0, streak = 0, done = false;
    const settle = () => { settled = 0; frames = []; total = 0; };
    return {
      get done() { return done; },
      /** Play stopped, or the page was hidden: the next stretch is judged on its own. */
      rest() { settle(); streak = 0; },
      push(gap) {
        if (done || !(gap > 0)) return false;
        if (gap >= rules.hitch) { settle(); return false; }
        if (settled < rules.settle) { settled += gap; return false; }
        frames.push(gap);
        total += gap;
        if (total < rules.window) return false;
        // The median, so a few long frames among good ones do not count as a slow phone.
        const typical = frames.sort((a, b) => a - b)[frames.length >> 1];
        frames = [];
        total = 0;
        streak = typical > rules.slow ? streak + 1 : 0;
        done = streak >= rules.needed;
        return done;
      }
    };
  }

  const api = { STORAGE_KEY, SETTINGS, PHONE_SIDE, METER, clean, isPhone, startQuality, effective, createMeter };
  root.SprotoDisplay = api;
  if (typeof module === 'object' && module.exports) module.exports = api;

  // ---------------------------------------------------------------- browser driver
  if (typeof document === 'undefined') return;
  const doc = document, html = doc.documentElement;
  const profile = doc.currentScript && doc.currentScript.dataset && doc.currentScript.dataset.profile;
  if (profile !== 'story' && profile !== 'trials') return;

  const attempt = (fn, fallback) => { try { const v = fn(); return v === undefined ? fallback : v; } catch { return fallback; } };
  const nav = root.navigator || {};
  const finger = attempt(() => root.matchMedia('(pointer: coarse)'), { matches: false });
  const hints = () => ({
    coarse: finger.matches,
    // The screen, not the window: a phone's address bar or keyboard must not change the answer.
    width: attempt(() => root.screen.width, 0) || root.innerWidth,
    height: attempt(() => root.screen.height, 0) || root.innerHeight,
    memory: nav.deviceMemory,
    cores: nav.hardwareConcurrency
  });

  let setting = clean(attempt(() => root.localStorage.getItem(STORAGE_KEY), 'auto'));
  // The verdict lasts for this visit (both pages, reloads included), so the look never flips back
  // and forth. A new visit measures again: the phone may only have been hot or saving its battery.
  let slow = attempt(() => root.sessionStorage.getItem(STORAGE_KEY + ':slow') === '1', false);
  let quality = effective(setting, hints(), slow);
  const listeners = new Set();
  function refresh(force) {
    const next = effective(setting, hints(), slow);
    if (next === quality && !force) return;
    quality = next;
    html.dataset.graphics = quality;
    for (const fn of [...listeners]) { try { fn(display); } catch (e) { console.warn(e); } }
  }
  function setSlow(on) {
    slow = on;
    attempt(() => (on ? root.sessionStorage.setItem(STORAGE_KEY + ':slow', '1') : root.sessionStorage.removeItem(STORAGE_KEY + ':slow')));
  }

  // ---- Playing or not. The menus are one element on each page: the fight runs while it is hidden.
  const curtain = profile === 'story' ? doc.querySelector('.overlay') : doc.getElementById('curtain');
  const playing = () => Boolean(curtain && curtain.hidden);

  // ---- Measuring. Only on a touch device, on Auto, while it draws at High.
  let meter = createMeter();
  let last = 0, sampling = false, tellLater = false;
  const wanted = () => setting === 'auto' && quality === 'high' && !meter.done && playing() && !doc.hidden && finger.matches;
  function sample(now) {
    if (!wanted()) { sampling = false; return; }
    if (last && meter.push(now - last)) { setSlow(true); tellLater = true; refresh(); }
    last = now;
    root.requestAnimationFrame(sample);
  }
  function watch() {
    if (sampling || !wanted()) return;
    sampling = true;
    last = 0;
    meter.rest();
    root.requestAnimationFrame(sample);
  }
  // Said on the next menu or result screen, never over a fight.
  function tell() {
    if (!tellLater || playing()) return;
    tellLater = false;
    attempt(() => root.ArcadeMenus.toast('Graphics are now Low to keep the game smooth. Settings > Display changes it.', 6000));
  }

  // ---- A page zoomed in on a menu would leave the buttons off screen in the fight, where touches
  // steer and cannot zoom back out. Capping the zoom for a moment makes the browser return to 100%.
  function resetZoom() {
    const meta = doc.querySelector('meta[name="viewport"]');
    if (!meta || !(attempt(() => root.visualViewport.scale, 1) > 1.01)) return;
    const content = meta.content;
    meta.content = content + ',maximum-scale=1';
    root.setTimeout(() => { meta.content = content; }, 300);
  }
  // Safari's own pinch events ignore touch-action. Menus keep pinch zoom; the fight does not.
  for (const type of ['gesturestart', 'gesturechange']) {
    doc.addEventListener(type, e => { if (playing()) e.preventDefault(); }, { passive: false });
  }
  function screenChanged() {
    html.toggleAttribute('data-playing', playing());
    if (playing()) { resetZoom(); watch(); } else tell();
  }
  if (curtain) new MutationObserver(screenChanged).observe(curtain, { attributes: true, attributeFilter: ['hidden'] });
  doc.addEventListener('visibilitychange', watch);
  // The opening story card gives way to the first touch on the fight, as it does to the first key.
  doc.addEventListener('pointerdown', e => {
    const card = doc.getElementById('story-card');
    if (e.pointerType !== 'mouse' && card && !card.hidden && !(card.contains(e.target) && e.target.closest('button'))) card.hidden = true;
  }, { capture: true, passive: true });

  // ---- Art loading line (#load-status in both pages). A page reports each load a player waits for.
  const STALL_MS = 15000;
  const load = { state: 'idle', done: 0, total: 0, since: 0 };
  let loadTimer = 0, loadTicket = 0;
  function loadText() {
    if (load.state === 'failed') return 'Some game art did not load. Check your connection, then try again.';
    if (load.state !== 'loading' || !load.total) return '';
    return 'Loading art: ' + load.done + ' of ' + load.total + ' files' + (Date.now() - load.since > STALL_MS ? '. The connection is slow…' : '');
  }
  function paintLoad() {
    const line = doc.getElementById('load-status');
    if (!line) return;
    const text = loadText();
    if (line.textContent !== text) line.textContent = text;
    line.hidden = !text;
    line.dataset.state = load.state;
  }
  function loaded(ok) {
    loadTicket++;
    root.clearInterval(loadTimer);
    load.state = ok === false ? 'failed' : 'idle';
    paintLoad();
  }
  /** `work` is the load's promise; count() returns its {done, total} files and is asked a few times a
   *  second. Only the newest load is shown. */
  function loading(count, work) {
    loaded();
    const ticket = loadTicket;
    Object.assign(load, { state: 'loading', done: 0, total: 0, since: Date.now() });
    const look = () => {
      const c = attempt(count, null);
      if (c && c.done !== load.done) load.since = Date.now();
      if (c) { load.done = c.done; load.total = c.total; }
      paintLoad();
    };
    look();
    loadTimer = root.setInterval(look, 150);
    const end = ok => () => { if (ticket === loadTicket) loaded(ok); };
    work.then(end(true), end(false));
  }

  const display = {
    get setting() { return setting; },
    get quality() { return quality; },
    /** For the draw code: true while scenery extras are left out. */
    get low() { return quality === 'low'; },
    get phone() { return isPhone(hints()); },
    /** True when Auto went to Low because the game was too slow here. */
    get stepped() { return setting === 'auto' && slow && quality === 'low'; },
    set(value) {
      setting = clean(value);
      attempt(() => root.localStorage.setItem(STORAGE_KEY, setting));
      setSlow(false); // choosing Auto again measures again
      meter = createMeter();
      refresh(true);
      watch();
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    loading,
    loaded,
    get loadState() { return { ...load }; }
  };
  root.ArcadeDisplay = display;
  html.dataset.graphics = quality;
  screenChanged();
  // Another tab changed the setting.
  root.addEventListener('storage', e => { if (e.key === STORAGE_KEY) { setting = clean(e.newValue); refresh(true); } });
})(typeof globalThis !== 'undefined' ? globalThis : this);
