/* On-screen touch controls (touch.js): the pure model. Stick directions, pointer ownership, two
 * fingers on one code, slides, cancel, latch on a screen change, the hold button, the Local 2P
 * frame, the layout on every supported screen, mirror, and when the controls show. Fake pointers,
 * node only; qa/touch-browser.mjs drives real multi-touch in Chromium. */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const ctx = vm.createContext({});
for (const f of ['gamepad.js', 'controls.js', 'touch.js']) vm.runInContext(read(f), ctx, { filename: f });
const T = ctx.SprotoTouch, K = ctx.SprotoControls;
const J = v => JSON.parse(JSON.stringify(v));
let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log('PASS ' + name); };

const SCREENS = [[844, 390], [932, 430], [667, 375], [740, 360], [390, 844], [375, 667], [1024, 768]];
const NO_INSETS = { t: 0, r: 0, b: 0, l: 0 };
// The 16:9 game screen as the pages centre it (touch.css lifts it in portrait).
function screenOf(w, h, insets = NO_INSETS) {
  const sw = Math.min(w, h * 16 / 9), sh = sw * 9 / 16, top = h > w ? Math.max(h * .14, insets.t + 64) : (h - sh) / 2;
  return { l: (w - sw) / 2, t: top, r: (w + sw) / 2, b: top + sh };
}
const place = (over = {}) => T.layout({ w: 844, h: 390, insets: NO_INSETS, screen: screenOf(over.w || 844, over.h || 390), size: 'M', side: 'left', profile: 'story', ...over });

function rig(profile = 'story', { side = 'left', flying = false, others = new Set() } = {}) {
  const log = [], layout = place({ profile, side });
  const model = T.createModel({ profile, send: (type, code, repeat) => log.push((type === 'keydown' ? '+' : '-') + code + (repeat ? '*' : '')), othersHold: code => others.has(code) });
  model.setLayout(layout);
  model.setContext({ flying });
  const at = id => layout.buttons[id];
  const rest = layout.stick.rest;
  return {
    model, layout, log, others, at, rest,
    take() { return log.splice(0); },
    press(pointer, id) { return model.down(pointer, at(id).x, at(id).y, 0); },
    slide(pointer, id) { model.move(pointer, at(id).x, at(id).y); },
    stick(pointer, dx, dy) { model.down(pointer, rest.x, rest.y, 0); model.move(pointer, rest.x + dx, rest.y + dy); }
  };
}

check('the stick: dead zone, eight directions in flight, and up ignored on foot in story mode', () => {
  const r = rig('story', { flying: true });
  r.stick(1, 4, 3);
  assert.deepEqual(r.take(), [], 'a resting thumb is inside the dead zone');
  const far = 40, d = far * Math.SQRT1_2;
  for (const [dx, dy, want] of [[far, 0, ['ArrowRight']], [d, d, ['ArrowDown', 'ArrowRight']], [0, far, ['ArrowDown']], [-d, d, ['ArrowDown', 'ArrowLeft']],
    [-far, 0, ['ArrowLeft']], [-d, -d, ['ArrowLeft', 'ArrowUp']], [0, -far, ['ArrowUp']], [d, -d, ['ArrowRight', 'ArrowUp']]]) {
    r.model.move(1, r.rest.x + dx, r.rest.y + dy);
    assert.deepEqual([...r.model.held()].sort(), want, dx + ',' + dy);
  }
  r.model.up(1);
  assert.deepEqual([...r.model.held()], []);
  const foot = rig('story');
  foot.stick(1, 0, -40);
  assert.deepEqual(foot.take(), [], 'stick up does not jump on foot');
  foot.model.move(1, foot.rest.x + 28, foot.rest.y - 28);
  assert.deepEqual(foot.take(), ['+ArrowRight'], 'up-right on foot runs right');
  foot.model.setContext({ flying: true });
  assert.deepEqual(foot.take(), ['+ArrowUp'], 'the same thumb climbs once flying');
  foot.model.setContext({ flying: false });
  assert.deepEqual(foot.take(), ['-ArrowUp']);
  foot.model.move(1, foot.rest.x + 28, foot.rest.y + 28);
  assert.deepEqual([...foot.model.held()], ['ArrowRight'], 'a diagonal run does not crouch');
  const trials = rig('trials');
  trials.stick(1, 0, -40);
  assert.deepEqual(trials.take(), ['+ArrowUp'], 'Machine Trials reads up on foot, as on the pad');
});

check('the stick floats: it starts where the thumb lands, follows past its rim and reverses at once', () => {
  const r = rig();
  const x = r.layout.stick.zone.l + 60, y = r.layout.stick.zone.b - 170;
  assert.ok(r.model.down(1, x, y, 0));
  assert.deepEqual(r.take(), [], 'landing off the drawn ring moves nothing');
  r.model.move(1, x + 200, y);
  assert.deepEqual(r.take(), ['+ArrowRight']);
  r.model.move(1, x + 200 - r.layout.stick.r - 25, y);
  assert.deepEqual(r.take(), ['-ArrowRight', '+ArrowLeft'], 'the base followed the thumb');
  assert.equal(r.model.down(2, x, y, 0), true, 'a second finger in the stick zone is taken');
  r.model.move(2, x + 80, y);
  assert.deepEqual(r.take(), [], 'and ignored: the first finger owns the stick');
  r.model.up(2);
  assert.deepEqual([...r.model.held()], ['ArrowLeft']);
});

check('fingers are independent: move, jump, dash, shield and both specials together', () => {
  const r = rig();
  r.stick(1, 40, 0); r.press(2, 'jump'); r.press(3, 'dash'); r.press(4, 'shield'); r.press(5, 'c'); r.press(6, 'v');
  assert.deepEqual(r.take(), ['+ArrowRight', '+Space', '+ShiftLeft', '+KeyX', '+KeyC', '+KeyV']);
  r.model.up(3); r.model.up(5);
  assert.deepEqual(r.take(), ['-ShiftLeft', '-KeyC'], 'lifting one finger leaves the others');
  r.model.up(1);
  assert.deepEqual([...r.model.held()].sort(), ['KeyV', 'KeyX', 'Space']);
});

check('a tap sends its press and release even inside one frame', () => {
  const r = rig();
  r.press(1, 'jump'); r.model.up(1);
  assert.deepEqual(r.take(), ['+Space', '-Space']);
});

check('two fingers on one button: the first to lift does not release it, and each press counts', () => {
  const r = rig();
  r.press(1, 'jump'); r.press(2, 'jump');
  assert.deepEqual(r.take(), ['+Space', '-Space', '+Space'], 'the second finger is a new press');
  r.model.up(1);
  assert.deepEqual(r.take(), []);
  r.model.up(2);
  assert.deepEqual(r.take(), ['-Space']);
});

check('keyboard and pad holds: a touch release leaves them, and theirs leaves the touch hold', () => {
  const r = rig();
  r.others.add('ArrowRight');
  r.stick(1, 40, 0); r.take();
  r.model.up(1);
  assert.deepEqual(r.take(), [], 'no keyup while another device holds the key');
  r.others.clear();
  r.stick(2, 40, 0); r.take();
  assert.equal(r.model.reassert('ArrowRight'), true);
  assert.deepEqual(r.take(), ['+ArrowRight*'], 'their release is answered with a repeat, not a new press');
  assert.equal(r.model.reassert('Space'), false);
});

check('sliding: off releases, onto a neighbour presses it, and a held jump survives the slide', () => {
  const r = rig();
  r.press(1, 'dash'); r.take();
  r.model.move(1, r.at('dash').x - 90, r.at('dash').y);
  assert.deepEqual(r.take(), ['-ShiftLeft'], 'off the button releases');
  r.slide(1, 'dash');
  assert.deepEqual(r.take(), ['+ShiftLeft'], 'back on presses again');
  r.model.up(1); r.take();
  r.press(2, 'jump'); r.take();
  r.slide(2, 'c');
  assert.deepEqual(r.take(), ['+KeyC'], 'jump stays held while the thumb rolls to a special');
  r.slide(2, 'shield');
  assert.deepEqual(r.take(), ['-KeyC', '+KeyX']);
  r.slide(2, 'jump');
  assert.deepEqual(r.take().sort(), ['+Space', '-KeyX', '-Space'], 'rolling back is a second jump press');
  r.slide(2, 'dash'); r.model.move(2, r.at('dash').x, r.at('dash').y - 200);
  assert.deepEqual([...r.model.held()], [], 'leaving the buttons releases the kept jump too');
  const near = rig();
  near.press(1, 'jump'); near.take();
  near.model.move(1, near.at('jump').x - near.at('jump').r - 6, near.at('jump').y);
  assert.deepEqual(near.take(), [], 'a thumb that drifts just past the rim keeps the jump');
});

check('cancel, lost fingers and releaseAll leave nothing held', () => {
  const r = rig();
  r.stick(1, 40, 0); r.press(2, 'jump'); r.take();
  r.model.cancel(1);
  assert.deepEqual(r.take(), ['-ArrowRight']);
  r.model.releaseAll();
  assert.deepEqual(r.take(), ['-Space']);
  r.model.move(2, r.at('dash').x, r.at('dash').y);
  assert.deepEqual(r.take(), [], 'a finger from before the release does nothing until it lifts');
  r.model.up(2); r.press(2, 'dash');
  assert.deepEqual(r.take(), ['+ShiftLeft'], 'and works again after it has');
  assert.equal(r.model.fingers(), 1);
  r.model.up(2);
  assert.equal(r.model.fingers(), 0);
});

check('a release sends keyups for everything, except what another device holds', () => {
  const r = rig();
  r.stick(1, 28, 28); r.model.setContext({ flying: true }); r.press(2, 'shield'); r.take();
  r.others.add('ArrowDown');
  r.model.releaseAll();
  assert.deepEqual(r.take().sort(), ['-ArrowRight', '-KeyX']);
});

check('hidden buttons cannot be pressed; near misses count for the closest one', () => {
  const r = rig('trials');
  r.model.setHidden(new Set(['power', 'replace']));
  r.press(1, 'power');
  assert.ok(!r.model.held().has('KeyF'));
  r.model.up(1); r.take();
  r.model.setHidden(new Set());
  r.press(2, 'power'); r.press(3, 'replace');
  assert.deepEqual(r.take(), ['+KeyF', '+KeyE']);
  r.model.up(2); r.model.up(3); r.take();
  r.model.down(4, r.at('jump').x + r.at('jump').r + 8, r.at('jump').y, 0);
  assert.deepEqual(r.take(), ['+Space']);
  r.model.up(4);
  const middle = { x: 422, y: 60 };
  assert.equal(r.model.down(5, middle.x, middle.y, 0), false, 'the middle of the screen belongs to nobody');
});

check('instant retry needs a short hold; a tap or a slide does nothing', () => {
  const r = rig('trials');
  r.press(1, 'retry'); r.model.frame(200); r.model.up(1);
  assert.deepEqual(r.take(), []);
  r.press(1, 'retry'); r.model.frame(T.TUNING.holdMs - 1);
  assert.deepEqual(r.take(), []);
  r.model.frame(T.TUNING.holdMs + 1); r.model.frame(T.TUNING.holdMs + 500);
  assert.deepEqual(r.take(), ['+KeyR', '-KeyR'], 'fires once');
  r.model.up(1);
  r.press(2, 'retry'); r.model.move(2, r.at('retry').x - 120, r.at('retry').y); r.model.frame(5000);
  assert.deepEqual(r.take(), [], 'sliding away cancels it');
});

check('a held swap presses again when the pilot reaches the pickup', () => {
  const r = rig('trials');
  r.press(1, 'replace'); r.take();
  r.model.repress('replace');
  assert.deepEqual(r.take(), ['-KeyE', '+KeyE']);
  r.model.up(1); r.take();
  r.model.repress('replace');
  assert.deepEqual(r.take(), []);
});

check('held codes are repeated like a real key, so a reset input state recovers', () => {
  const r = rig();
  r.stick(1, 40, 0); r.press(2, 'jump'); r.take();
  r.model.frame(0); r.take();
  r.model.frame(T.TUNING.repeatMs - 1);
  assert.deepEqual(r.take(), []);
  r.model.frame(T.TUNING.repeatMs + 1);
  assert.deepEqual(r.take().sort(), ['+ArrowRight*', '+Space*']);
});

check('Local 2P frame: holds stay, taps are read exactly once, a tap between two ticks is kept', () => {
  const r = rig();
  const names = f => Object.keys(f).filter(k => f[k]).sort();
  r.stick(1, 40, 0); r.press(2, 'jump');
  assert.deepEqual(names(r.model.takeSeat()), ['jump', 'jumpHeld', 'right']);
  assert.deepEqual(names(r.model.takeSeat()), ['jumpHeld', 'right'], 'the edge is one tick long');
  r.model.up(2); r.press(3, 'shield'); r.model.up(3);
  assert.deepEqual(names(r.model.takeSeat()), ['right', 'shield'], 'a tap shorter than a tick still counts');
  r.press(4, 'c'); r.press(5, 'v'); r.press(6, 'dash');
  assert.deepEqual(names(r.model.takeSeat()), ['bomb', 'dash', 'missile', 'right']);
  r.press(7, 'dash'); r.model.releaseAll();
  assert.deepEqual(names(r.model.takeSeat()), [], 'a release drops taps not read yet');
});

check('every action of both pages has a control, and it sends the code the game reads', () => {
  for (const profile of ['story', 'trials']) {
    const map = T.PROFILES[profile].controls, stick = ['left', 'right', 'up', 'down'];
    for (const action of K.PROFILES[profile].actions) {
      if (stick.includes(action.id) || action.id === 'pause') continue;
      const control = map.find(c => c.action === action.id);
      assert.ok(control, profile + ' ' + action.id);
      assert.equal(control.code, action.canonical, profile + ' ' + action.id);
    }
  }
});

check('layout: every screen, size, side and page keeps targets apart, big enough and inside the safe area', () => {
  const notch = { t: 0, r: 47, b: 21, l: 47 }, tall = { t: 47, r: 0, b: 34, l: 0 };
  for (const [w, h] of SCREENS) for (const insets of [NO_INSETS, h > w ? tall : notch]) for (const size of ['S', 'M', 'L'])
    for (const side of ['left', 'right']) for (const profile of ['story', 'trials']) {
      const screen = screenOf(w, h, insets), l = T.layout({ w, h, insets, screen, size, side, profile }), name = [w, h, size, side, profile, insets.b].join(' ');
      const spots = Object.entries(l.buttons).map(([id, b]) => ({ id, ...b }));
      spots.push({ id: 'pause', ...l.pause }, { id: 'stick', x: l.stick.rest.x, y: l.stick.rest.y, r: l.stick.r });
      for (const s of spots) {
        assert.ok(s.r * 2 >= 48, name + ': ' + s.id + ' is ' + s.r * 2);
        assert.ok(s.x - s.r >= insets.l && s.x + s.r <= w - insets.r && s.y - s.r >= insets.t && s.y + s.r <= h - insets.b, name + ': ' + s.id + ' is in the safe area');
      }
      for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
        const a = spots[i], b = spots[j], gap = Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
        assert.ok(gap >= 4, name + ': ' + a.id + ' and ' + b.id + ' are ' + gap.toFixed(1) + ' apart');
      }
      const sw = screen.r - screen.l, sh = screen.b - screen.t;
      const areas = { hearts: [0, 0, .2, .12], boss: [.3, .03, .7, .12], cue: [.2, .12, .8, .2] };
      for (const [area, [x0, y0, x1, y1]] of Object.entries(areas)) for (const s of spots) {
        const nx = Math.max(screen.l + x0 * sw, Math.min(s.x, screen.l + x1 * sw)), ny = Math.max(screen.t + y0 * sh, Math.min(s.y, screen.t + y1 * sh));
        assert.ok(Math.hypot(nx - s.x, ny - s.y) >= s.r - 1, name + ': ' + s.id + ' covers the ' + area);
      }
      for (const b of spots) if (b.id !== 'stick') assert.ok(!(b.x > l.stick.zone.l && b.x < l.stick.zone.r && b.y > l.stick.zone.t && b.y < l.stick.zone.b), name + ': ' + b.id + ' is outside the stick zone');
      if (h > w) assert.ok(spots.every(s => s.y - s.r >= screen.b || s.y + s.r <= screen.t), name + ': nothing over the picture in portrait');
    }
});

check('mirror: the stick moves to the right and the buttons to the left', () => {
  const a = place(), b = place({ side: 'right' });
  assert.ok(a.stick.rest.x < 422 && a.buttons.jump.x > 422);
  assert.equal(b.stick.rest.x, 844 - a.stick.rest.x);
  assert.equal(b.buttons.jump.x, 844 - a.buttons.jump.x);
  const r = rig('story', { side: 'right' });
  r.stick(1, 40, 0); r.press(2, 'jump');
  assert.deepEqual(r.take(), ['+ArrowRight', '+Space'], 'right is still right');
});

check('when the controls show: setting, device and Local 2P', () => {
  const on = o => T.shows({ mode: 'auto', input: '', coarse: false, touched: false, local: false, ...o });
  assert.equal(on({}), false, 'a desktop stays as it was');
  assert.equal(on({ coarse: true }), true, 'a phone shows them before the first touch');
  assert.equal(on({ input: 'touch' }), true);
  assert.equal(on({ coarse: true, input: 'keyboard', touched: true }), false, 'a keyboard hides them');
  assert.equal(on({ coarse: true, input: 'gamepad' }), false);
  assert.equal(on({ input: 'keyboard', touched: true, local: true }), true, 'Local 2P: player 2 on a keyboard leaves player 1 the buttons');
  assert.equal(on({ input: 'keyboard', local: true }), false, 'Local 2P without any touch is unchanged');
  assert.equal(on({ mode: 'on', input: 'keyboard' }), true);
  assert.equal(on({ mode: 'off', input: 'touch', coarse: true }), false);
});

check('settings: anything unknown falls back', () => {
  const d = { mode: 'auto', size: 'M', side: 'left' };
  for (const raw of [null, 'x', 7, [], {}, { mode: 'maybe', size: 'XL', side: 'up' }]) assert.deepEqual(J(T.normalizeSettings(raw)), d);
  assert.deepEqual(J(T.normalizeSettings({ mode: 'off', size: 'L', side: 'right', x: 1 })), { mode: 'off', size: 'L', side: 'right' });
});

check('labels fit the vehicle', () => {
  const s = o => J(T.specialLabels({ profile: 'story', ...o }));
  assert.deepEqual(s({}), ['MISSILE', 'BOMB']);
  assert.deepEqual(s({ naval: true, flying: true }), ['TORPEDO', 'MINE']);
  assert.deepEqual(s({ jet: true, flying: true }), ['MISSILE', 'CHARGE']);
  assert.deepEqual(s({ flying: true }), ['LASER', 'BALL']);
  const t = o => J(T.specialLabels({ profile: 'trials', ...o }));
  assert.deepEqual(t({}), ['BEAM', 'BALL']);
  assert.deepEqual(t({ naval: true, flying: true }), ['TORPEDO', 'MINE']);
  assert.deepEqual(t({ jet: true, flying: true }), ['MISSILE', 'HEAVY']);
});

check('the device behind an event (gamepad.js): touch and pen are touch, a mouse is not', () => {
  const D = ctx.SprotoGamepad.deviceOf;
  assert.equal(D({ type: 'pointerdown', pointerType: 'touch' }), 'touch');
  assert.equal(D({ type: 'pointerdown', pointerType: 'pen' }), 'touch');
  assert.equal(D({ type: 'pointerdown', pointerType: 'mouse' }), 'keyboard');
  assert.equal(D({ type: 'touchstart' }), 'touch');
  assert.equal(D({ type: 'keydown' }), 'keyboard');
});
// The browser driver of touch.js on a stand-in page: just enough DOM for one story screen.
function driverPage({ coarse = true, input = 'touch' } = {}) {
  const observers = [], listeners = [], sent = [], frames = [];
  const element = name => {
    const at = {}, el = { name, dataset: {}, children: [], classList: { toggle() {} }, lastChild: { textContent: '' },
      style: { setProperty(k, v) { this[k] = v; } }, append() {}, setAttribute() {}, addEventListener() {}, contains: () => false, closest: () => null,
      getBoundingClientRect: () => ({ left: 75, top: 0, right: 769, bottom: 390, width: 694 }),
      toggleAttribute(k, on) { at[k] = on; }, has: k => Boolean(at[k]) };
    let hidden = false;
    Object.defineProperty(el, 'hidden', { get: () => hidden, set(v) { if (v !== hidden) { hidden = v; changed(el, 'hidden'); } } });
    return el;
  };
  const changed = (el, attribute) => { for (const o of observers) if (o.el === el && o.filter.includes(attribute)) o.fn(); };
  const html = element('html'), overlay = element('overlay'), screen = element('screen'), pause = element('pause');
  const page = vm.createContext({
    PointerEvent: class {}, innerWidth: 844, innerHeight: 390, performance: { now: () => page.now }, now: 1000, setTimeout() {},
    KeyboardEvent: class { constructor(type, o) { Object.assign(this, o, { type }); } },
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(el, o) { observers.push({ el, filter: o.attributeFilter || [], fn: this.fn }); } },
    matchMedia: () => ({ matches: coarse }), localStorage: { getItem: () => null, setItem() {} },
    getComputedStyle: () => ({}), requestAnimationFrame: fn => frames.push(fn),
    addEventListener: (type, fn) => listeners.push([type, fn]),
    dispatchEvent(e) { sent.push((e.type === 'keydown' ? '+' : '-') + e.code + (e.repeat ? '*' : '')); page.fire(e.type, e); },
    fire(type, e) { for (const [t, fn] of listeners) if (t === type) fn({ type, target: null, preventDefault() {}, ...e }); },
    ArcadeGamepad: { playing: () => overlay.hidden, flying: () => false }
  });
  vm.runInContext(read('gamepad.js'), page, { filename: 'gamepad.js' });
  page.document = { currentScript: { dataset: { profile: 'story' } }, documentElement: html, body: element('body'), createElement: element, getElementById: () => null,
    querySelector: q => ({ '.overlay': overlay, '.screen': screen, '.pb-touch-pause': pause })[q] || null, addEventListener() {}, elementFromPoint: () => null };
  html.dataset.input = input;
  vm.runInContext(read('touch.js'), page, { filename: 'touch.js' });
  const T = page.ArcadeTouch;
  return {
    T, page, html, overlay, sent,
    device(v) { html.dataset.input = v; changed(html, 'data-input'); },
    run(n = 2) { while (n--) { page.now += 16; for (const fn of frames.splice(0)) fn(); } },
    idle: () => !frames.length,
    finger(type, id, x, y) { page.fire(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, button: 0 }); }
  };
}

check('Local 2P started by player 2: the run itself brings player 1 the buttons', () => {
  for (const device of ['gamepad', 'keyboard']) {
    const p = driverPage();
    p.device(device);
    p.run(4);
    assert.ok(!p.T.active() && p.idle(), 'nothing runs on the menu after ' + device);
    // begin() in game.js: the menu goes and both seats exist before observers hear of it.
    Object.assign(p.page, { players: [{}, {}], coopConfig: { kind: 'local' } });
    p.overlay.hidden = true;
    p.run();
    assert.equal(p.T.state().playing, true, device + ': the buttons are up');
    assert.ok(p.T.seatFrame(), 'and player 1 can be read');
    const { rest } = p.T.state().layout.stick;
    p.finger('pointerdown', 1, rest.x, rest.y);
    p.finger('pointermove', 1, rest.x + 40, rest.y);
    assert.equal(p.T.seatFrame().right, true, 'the first touch already plays');
  }
  // Solo with a controller stays as it was.
  const solo = driverPage();
  solo.device('gamepad');
  solo.run(4);
  solo.overlay.hidden = true;
  assert.ok(solo.idle() && !solo.T.state().playing);
});

check('a key held as play begins is still held after touch presses and releases the same direction', () => {
  const p = driverPage(), { page, sent } = p;
  p.T.setMode('on');
  p.run();
  page.fire('keydown', { code: 'ArrowRight' });
  p.overlay.hidden = true;
  p.run();
  const { rest } = p.T.state().layout.stick, push = () => { p.finger('pointerdown', 1, rest.x, rest.y); p.finger('pointermove', 1, rest.x + 40, rest.y); };
  push();
  p.finger('pointerup', 1, rest.x + 40, rest.y);
  assert.deepEqual(sent.splice(0), ['+ArrowRight'], 'touch does not let go of the key');
  page.fire('keyup', { code: 'ArrowRight' });
  push();
  p.finger('pointerup', 1, rest.x + 40, rest.y);
  assert.deepEqual(sent.splice(0), ['+ArrowRight', '-ArrowRight'], 'once the key is up, touch does');
  // macOS: a key let go while Cmd is down never reports it.
  page.fire('keydown', { code: 'ArrowRight' });
  page.fire('keydown', { code: 'MetaLeft' });
  page.fire('keyup', { code: 'MetaLeft' });
  push();
  p.finger('pointerup', 1, rest.x + 40, rest.y);
  assert.deepEqual(sent.splice(0), ['+ArrowRight', '-ArrowRight']);
});

console.log(`PASS ${checks} touch control checks`);
