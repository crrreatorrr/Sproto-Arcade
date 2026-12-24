/* The hub's shared items in story mode (items.js, hub-link.js, hub-ui.js): what is listed, worn and drawn,
 * and what happens when the hub is slow, refuses or has gone. Runs the real scripts in a vm "browser".
 * First against a stand-in for the item calls (qa/items-stub.cjs), which works on any vendored SDK; then
 * against SDK 0.17 and its mock hub, when they are vendored or named by ARCADE_HUB_SDK and ARCADE_HUB_MOCK.
 * What it looks like is in qa/items-browser.mjs and qa/phone-browser.mjs. Node only. */
'use strict';
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const { installItemsHub } = require(path.join(root, 'qa/items-stub.cjs'));
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const vendored = path.join(root, 'vendor/hub-sdk/dist');
const SDK_FILE = process.env.ARCADE_HUB_SDK || path.join(vendored, 'hub-sdk.iife.js');
const MOCK_FILE = process.env.ARCADE_HUB_MOCK || path.join(vendored, 'hub-mock.iife.js');
const SDK = read('vendor/hub-sdk/dist/hub-sdk.iife.js');
const SCRIPTS = ['story-progress.js', 'hub-link.js', 'items.js', 'hub-ui.js'].map((file) => [file, read(file)]);
const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((ok) => setImmediate(ok)); };
const plain = (v) => JSON.parse(JSON.stringify(v));

/** As much of a document as the panel and the hub bar use. */
function dom() {
  const doc = { activeElement: null };
  class El {
    constructor(tag) { Object.assign(this, { tagName: tag.toUpperCase(), children: [], dataset: {}, attributes: {}, own: '', hidden: false, className: '', innerHTML: '', listeners: {}, parent: null }); }
    get textContent() { return this.own + this.children.map((c) => c.textContent).join(' '); }
    set textContent(text) { this.children = []; this.own = String(text); }
    get isConnected() { return this === doc.page || Boolean(this.parent?.isConnected); }
    get firstElementChild() { return this.children[0] ?? null; }
    get lastElementChild() { return this.children.at(-1) ?? null; }
    append(...nodes) { for (let n of nodes) { if (typeof n === 'string') { const text = n; n = new El('#text'); n.own = text; } n.parent = this; this.children.push(n); } }
    replaceChildren(...nodes) { for (const c of this.children) c.parent = null; this.children = []; this.append(...nodes); }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    contains(node) { for (let n = node; n; n = n.parent) if (n === this) return true; return false; }
    all() { return this.children.flatMap((c) => [c, ...c.all()]); }
    querySelectorAll(what) { return this.all().filter((e) => (what === '[data-item]' ? e.dataset.item : e.tagName === what.toUpperCase())); }
    querySelector(tag) { return this.querySelectorAll(tag)[0] ?? null; }
    focus(how) { doc.activeElement = this; this.marked = how?.focusVisible !== false; }
    matches(what) { return what === ':focus-visible' && doc.activeElement === this && this.marked; }
    click() { for (const fn of this.listeners.click ?? []) fn({ target: this }); }
  }
  const ids = Object.fromEntries(['hub-bar', 'hub-status', 'hub-signin', 'hub-return'].map((id) => [id, new El('div')]));
  doc.page = new El('main');
  return Object.assign(doc, { createElement: (tag) => new El(tag), createElementNS: (ns, tag) => new El(tag), getElementById: (id) => ids[id] ?? null });
}

/** One story page. `sdk` puts the hub's side in place after the SDK script. */
async function page(sdk, { source = SDK } = {}) {
  const local = new Map(), document = dom(), pictures = [];
  const storage = { getItem: (k) => local.get(k) ?? null, setItem: (k, v) => { local.set(k, String(v)); }, removeItem: (k) => { local.delete(k); } };
  class Image { constructor() { pictures.push(this); this.naturalWidth = 160; this.naturalHeight = 40; } decode() { return new Promise((ok, no) => { this.ok = ok; this.no = no; }); } }
  const context = vm.createContext({ console: { ...console, warn() {} }, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, performance, TextEncoder, TextDecoder, URL, URLSearchParams, atob, btoa,
    localStorage: storage, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, document, Image, crypto: globalThis.crypto,
    location: { hostname: 'localhost', host: 'localhost', protocol: 'http:', port: '', pathname: '/legacy.html', search: '', hash: '' }, addEventListener() {} });
  context.window = context.self = context;
  vm.runInContext(source + ';window.HubSDK=HubSDK;', context, { filename: 'hub-sdk.iife.js' });
  await sdk?.(context);
  for (const [file, code] of SCRIPTS) vm.runInContext(code, context, { filename: file });
  await context.ArcadeHub.ready; await settle();
  const I = context.ArcadeItems, tab = document.createElement('div');
  document.page.append(tab);
  const buttons = () => tab.querySelectorAll('button');
  return {
    I, tab, buttons, document, pictures, local, context, hub: context.ArcadeHub, state: context.__items,
    text: () => tab.textContent.replace(/\s+/g, ' ').trim(),
    /** The hub bar as HTML, whether hub-ui.js writes HTML or builds elements. */
    bar() {
      const el = document.getElementById('hub-status'), safe = (text) => text.replace(/[<&>]/g, (c) => `&#${c.charCodeAt(0)};`);
      return el.innerHTML || el.children.map((c) => (c.tagName === 'B' ? `<b>${safe(c.textContent)}</b>` : safe(c.textContent))).join('');
    },
    async open() { I.mount(tab); await settle(); return this.text(); },
    async press(label) {
      const found = buttons().find((b) => b.attributes['aria-label'] === label || b.textContent === label);
      assert.ok(found, 'no button "' + label + '" in: ' + buttons().map((b) => b.attributes['aria-label'] || b.textContent).join(', '));
      found.click(); await settle(); return this.text();
    },
    labels: () => buttons().map((b) => b.attributes['aria-label'] || b.textContent),
    /** The buttons of the items, without the way back to the hub's sign-in. */
    itemButtons: () => buttons().filter((b) => b.dataset.menu !== 'signin').length,
    /** Approves test art for a look, and lets its picture arrive once a frame has asked for it. */
    art(id, art) { I.LOOKS[id].art = art; },
    async arrive() { for (const p of pictures) p.ok?.(); await settle(); },
  };
}
const visit = (options) => page((context) => installItemsHub(context, options));
const calls = (p, kind) => p.state.calls.filter(([name]) => name === kind);
const BOTH = ['pet_scrapjaw', 'racer_racing_stripes'];
const PET = 'data:pet', STRIPES = { boat: 'data:boat', saucer: 'data:saucer', jet: 'data:jet' };
/** A canvas that notes what is drawn. */
const canvas = () => { const drawn = []; return { drawn, drawImage: (...a) => { drawn.push(a); } }; };

const parts = {
  /** The list: what has a use here, this game's own rewards, and nothing else. */
  async list() {
    const p = await visit({ own: ['pet_scrapjaw', 'arc_the_remote', 'test_retired_pet', 'pet_mecha', 'test_elsewhere'], worn: { pet: 'pet_scrapjaw' } });
    p.I.mount(p.tab);
    assert.match(p.text(), /^Loading your items…$/, 'not an empty list while it loads');
    await settle();
    const text = p.text();
    for (const line of ['Scrapjaw Follows you. Not drawn in this game yet.', 'Racing Stripes Win an online race in Sproto Racer. Locked', 'The Remote You won it here. Owned', 'Breakwater Coin Beat the first story boss at Tidebreak Marina. Locked', 'Retired Pet Follows you.', 'Only you see these. They do not change a fight.'])
      assert.ok(text.includes(line), line + ' in: ' + text);
    assert.doesNotMatch(text, /Adult|Unreleased|Elsewhere|Mecha/, 'nothing 18+, unreleased or without a use');
    assert.deepEqual(p.labels(), ['Retired Pet: put on', 'Scrapjaw: take off'], 'only what is owned and used here has a button');
    const none = await visit({});
    assert.doesNotMatch(await none.open(), /Retired/, 'a retired item is only listed for its owner');
    assert.deepEqual(none.labels(), [], 'an account with nothing but the starters has a list, and no button');
    assert.doesNotMatch(none.text(), /Starter|could not be loaded/);
    // Rows without a button and the words below are stops for the arrow keys and the controller, or the list never scrolls.
    const stops = () => none.tab.querySelectorAll('[data-item]');
    assert.deepEqual(stops().map((el) => el.dataset.item), ['pet_scrapjaw', 'racer_racing_stripes', 'breakwater_coin', 'arc_the_remote', 'looks']);
    assert.ok(stops().every((el) => el.tabIndex === -1), 'not for the Tab key, which goes from button to button');
    stops()[2].focus();
    none.state.own = ['breakwater_coin'];
    await none.I.load();
    assert.equal(none.document.activeElement.dataset.item, 'breakwater_coin');
    assert.ok(none.tab.contains(none.document.activeElement) && none.document.activeElement.marked, 'and a repaint keeps the place and its mark');
    stops()[2].focus({ focusVisible: false });
    await none.I.load();
    assert.equal(none.document.activeElement.marked, false, 'no mark where a finger or a mouse was');
    const yes = await visit({ matureOk: true, own: ['test_adult_pet'] });
    assert.match(await yes.open(), /Adult Pet Follows you\./, 'the 18+ item is there for a player who said yes');
  },

  /** On and off, one change at a time, kept by the hub and never in the save. */
  async wear() {
    const p = await visit({ own: BOTH });
    await p.open();
    assert.match(await p.press('Scrapjaw: put on'), /^Scrapjaw is on\./);
    assert.deepEqual(plain(calls(p, 'equip').at(-1)[1]), { target: 'sproto-arcade', slot: 'pet', itemId: 'pet_scrapjaw' });
    assert.ok(p.labels().includes('Scrapjaw: take off'));
    await p.press('Racing Stripes: put on');
    assert.match(await p.press('Scrapjaw: take off'), /^Scrapjaw is off\./);
    assert.equal(calls(p, 'equip').at(-1)[1].itemId, null, 'an empty slot, on purpose');
    assert.deepEqual(p.labels(), ['Scrapjaw: put on', 'Racing Stripes: take off']);
    // The place of the keyboard and the controller survives the repaint.
    const at = p.buttons()[1]; at.focus(); await p.press('Racing Stripes: take off');
    assert.equal(p.document.activeElement.attributes['aria-label'], 'Racing Stripes: put on');
    assert.ok(p.tab.contains(p.document.activeElement));
    // While one change is on its way, a second press does nothing.
    p.state.equip = 'hang';
    const before = calls(p, 'equip').length;
    assert.match(await p.press('Scrapjaw: put on'), /Saving…/);
    await p.press('Racing Stripes: put on');
    assert.equal(calls(p, 'equip').length, before + 1);
    p.hub.recordLocalClear(1); await p.hub.progress.flush();
    assert.ok(p.state.saves.length, 'the clear was saved');
    assert.doesNotMatch(JSON.stringify([...p.local]) + p.state.saves, /scrapjaw|stripes|duelist|worn|own"/i, 'shared items stay out of the save');
  },

  /** A list that did not come is never shown as an empty one, and the last good one stays. */
  async failures() {
    // 'unowned': the catalog came, but nothing owned. Every account has the starters, so the hub could not read it.
    for (const kind of ['offline', 'timeout', 'inventory_unavailable', 'empty', 'unowned']) {
      const p = await visit({ own: BOTH, read: kind });
      assert.equal(await p.open(), p.context.HubSDK.ITEM_TEXT.failed + ' Try again', kind);
      p.state.read = 'ok';
      assert.match(await p.press('Try again'), /Scrapjaw/, kind);
      p.state.read = kind;
      const text = await p.open();
      assert.match(text, /^The hub did not answer\. This is your last list\. Try again Scrapjaw/, kind);
      assert.ok(p.labels().includes('Scrapjaw: put on'));
    }
    // Twice at once is one request, and an answer for a closed tab or another account changes no panel.
    const p = await visit({ own: BOTH, read: 'hang' });
    await p.open(); await p.open();
    assert.equal(calls(p, 'get').length, 1);
    assert.equal(p.text(), 'Loading your items…');
  },

  /** Both kinds of refusal have the SDK's words, and change nothing on the player. */
  async refusals() {
    const p = await visit({ own: BOTH });
    await p.open();
    const { equipText } = p.context.HubSDK, lines = new Set();
    for (const equip of [{ reason: 'stale_seq' }, { reason: 'not_owned' }, { reason: 'bad_slot' }, { reason: 'no_session' }, 'rate_limited', 'unsupported', 'offline', 'toString']) {
      p.state.equip = equip;
      const line = equipText(equip.reason ? { ok: false, ...equip } : { code: equip }), text = await p.press('Scrapjaw: put on');
      assert.ok(line && text.startsWith(line + ' '), line + ' in: ' + text);
      lines.add(line);
      assert.ok(p.labels().includes('Scrapjaw: put on'), 'still off after ' + JSON.stringify(equip));
    }
    assert.equal(lines.size, 7, 'one line for each, and one for everything unknown');
    // Lost on the way back: the hub has it on, and the list that is read next says so.
    p.state.equip = 'timeout'; p.state.worn.pet = 'pet_scrapjaw';
    await p.press('Scrapjaw: put on');
    assert.ok(p.labels().includes('Scrapjaw: take off'));
    // Changed on another screen: "here is what is saved now" is only said of a list that was read after that.
    const words = equipText({ ok: false, reason: 'stale_seq' });
    for (const [read, line] of [['ok', words + ' Scrapjaw'], ['offline', 'The hub did not answer. This is your last list. Try again Scrapjaw'], ['session_closed', 'Your hub session has ended.'], ['hang', 'Scrapjaw']]) {
      const q = await visit({ own: BOTH });
      await q.open();
      Object.assign(q.state, { equip: { reason: 'stale_seq' }, read, worn: { pet: 'pet_scrapjaw' } }); // the other screen put it on
      const text = await q.press('Scrapjaw: put on');
      assert.ok(text.startsWith(line), read + ': ' + text);
      assert.equal(text.includes(words), read === 'ok', read);
      if (read === 'ok') assert.ok(q.labels().includes('Scrapjaw: take off'));
      if (read === 'hang') assert.match(text, /Saving…/, 'nothing else can be changed on the old list meanwhile');
      if (read !== 'offline') continue;
      assert.ok(q.labels().includes('Scrapjaw: put on'), 'the old list');
      q.state.read = 'ok';
      assert.match(await q.press('Try again'), /^Scrapjaw/);
      assert.ok(q.labels().includes('Scrapjaw: take off'), 'and the new one once the hub answers');
    }
  },

  /** Nobody signed in, an old SDK, an old hub, a session that is over, a guest. */
  async sessions() {
    const alone = await visit({ init: 'none' });
    // Where the hub link can sign in there is a button for it; menus.js does the rest.
    assert.equal(await alone.open(), 'Sign in to see your items. Sign in');
    assert.equal(alone.buttons()[0].dataset.menu, 'signin');
    assert.equal(alone.I.available(), true);
    // Where it cannot (file://, no hub) there is no way to do what the tab would ask for: no tab.
    alone.hub.canSignIn = () => false;
    assert.equal(alone.I.available(), false);
    assert.equal(calls(alone, 'get').length, 0);

    const older = await page(null);
    if (!older.context.HubSDK.usableHere) assert.equal(older.I.available(), false, 'no Items tab on an SDK without items');
    assert.equal(older.I.nameLine(), '');
    const hub = await visit({ features: [], worn: { pet: 'pet_scrapjaw' } });
    hub.art('pet_scrapjaw', { pet: PET });
    assert.equal(hub.I.available(), false, 'no Items tab on a hub without items');
    assert.equal(await hub.open(), 'This hub has no items yet.');
    hub.I.drawPet(canvas(), { x: 300, y: 500 }, 1, 632, 72);
    assert.equal(hub.pictures.length, 0);
    assert.match(hub.bar(), /signed in as <b>Kenji<\/b>/);

    const over = await visit({ own: BOTH, worn: { pet: 'pet_scrapjaw' } });
    await over.open();
    over.state.ended = true;
    const reads = calls(over, 'get').length;
    assert.match(await over.open(), /^Your hub session has ended\. Sign in again to use your items\. Sign in Scrapjaw .* Worn Racing Stripes .* Owned/);
    assert.deepEqual(over.labels(), ['Sign in'], 'nothing else to press');
    assert.equal(calls(over, 'get').length, reads, 'and nothing to ask');
    // The hub refuses first, before the SDK has noticed.
    for (const how of ['read', 'equip']) {
      const p = await visit({ own: BOTH });
      await p.open();
      p.state[how] = 'session_closed';
      const text = how === 'read' ? await p.open() : await p.press('Scrapjaw: put on');
      assert.match(text, /^Your hub session has ended/, how);
      assert.equal(p.itemButtons(), 0);
    }

    const guest = await visit({ guest: true, own: ['pet_scrapjaw'] });
    const text = await guest.open();
    assert.match(text, /Scrapjaw Follows you\./);
    assert.doesNotMatch(text, /Racing Stripes/, 'nothing a guest cannot win');
    assert.doesNotMatch(guest.bar(), / as </, 'a guest has no name');
  },

  /** Another account on the same page starts from its own answers. */
  async accounts() {
    const p = await visit({ own: BOTH, worn: { pet: 'pet_scrapjaw', title: 'fighter_duelist_title' } });
    await p.open();
    let give; p.hub.sdk.getInventory = () => new Promise((ok) => { give = ok; });
    p.I.mount(p.tab); await settle();
    const late = { defs: new Map(p.state.defs.map((d) => [d.id, d])), items: [{ id: 'pet_starter' }, { id: 'pet_scrapjaw' }], shown: { pet: 'pet_scrapjaw' }, matureOk: true };
    Object.defineProperty(p.context.ArcadeHub, 'init', { value: { playerId: 'p2', account: { name: 'Mara', guest: false, matureOk: false }, worn: {} } });
    assert.equal(p.I.nameLine(), 'Mara');
    give(late); await settle();
    p.art('pet_scrapjaw', { pet: PET });
    const g = canvas(); p.I.drawPet(g, { x: 300, y: 500 }, 1, 632, 72); await p.arrive(); p.I.drawPet(g, { x: 300, y: 500 }, 2, 632, 72);
    assert.equal(p.pictures.length, 0, "the first account's pet is gone");
    p.hub.sdk.getInventory = async () => { throw Error('down'); };
    assert.match(await p.open(), /^Your items could not be loaded/, "never the first account's list");
  },

  /** The title: text beside the name, escaped, and only once its words are known. */
  async title() {
    const p = await visit({ name: 'A<b>&', worn: { title: 'fighter_duelist_title' }, own: ['fighter_duelist_title'] });
    assert.match(p.bar(), /signed in as <b>A&#60;b&#62;&#38; · Duelist<\/b> · progress/);
    assert.equal(calls(p, 'get').length, 1);
    assert.match(await p.open(), /Title: Duelist\. Titles are chosen in the plaza\./);
    assert.ok(!p.labels().some((label) => /Duelist/.test(label)), 'no button: it is chosen in the plaza');
    const down = await visit({ worn: { title: 'fighter_duelist_title' }, read: 'offline' });
    assert.match(down.bar(), /signed in as <b>Kenji<\/b>/);
    down.hub.noteRelics(['a', 'b']); down.hub.noteRelics(['c']); await settle();
    assert.equal(calls(down, 'get').length, 1, 'asked once, not at every repaint');
    down.state.read = 'ok'; await down.I.load();
    assert.match(down.bar(), /Kenji · Duelist/, 'the bar hears of it when it comes');
    const minor = await visit({ worn: { title: 'test_adult_title' }, own: ['test_adult_title'] });
    assert.doesNotMatch(minor.bar() + await minor.open(), /Adult/);
    const plainName = await visit({});
    assert.equal(calls(plainName, 'get').length, 0, 'nothing worn: nothing asked before the tab is opened');
  },

  /** The looks: from init() alone, only with approved art, only in their slot, and never 18+ by accident. */
  async looks() {
    const worn = { pet: 'pet_scrapjaw', vehicle: 'racer_racing_stripes' }, player = { x: 300, y: 500 };
    const p = await visit({ own: BOTH, worn }), g = canvas();
    const frame = (q = p) => { q.I.drawPet(g, player, 10, 632, 72); return ['boat', 'saucer', 'jet'].map((v) => q.I.stripes(v)); };
    assert.deepEqual(frame(), [null, null, null]);
    assert.equal(p.pictures.length + g.drawn.length, 0, 'without approved art: nothing drawn, nothing downloaded');
    for (const look of Object.values(p.I.LOOKS)) assert.equal(look.art, null, 'no art is approved yet');
    p.art('pet_scrapjaw', { pet: PET }); p.art('racer_racing_stripes', STRIPES);
    assert.deepEqual(plain(frame()), [null, null, null], 'a picture on its way holds up no frame');
    frame(); frame();
    assert.deepEqual(p.pictures.map((i) => i.src), ['data:pet', 'data:boat', 'data:saucer', 'data:jet'], 'each is asked for once');
    await p.arrive();
    assert.deepEqual(frame().map((i) => i.src), ['data:boat', 'data:saucer', 'data:jet']);
    assert.equal(g.drawn.length, 1);
    assert.equal(calls(p, 'get').length, 0, 'all of it from init()');
    await p.open(); await p.press('Racing Stripes: take off');
    assert.deepEqual(frame(), [null, null, null]);

    const wrong = await visit({ worn: { pet: 'racer_racing_stripes', vehicle: 'pet_scrapjaw' } });
    wrong.art('pet_scrapjaw', { pet: PET, boat: PET }); wrong.art('racer_racing_stripes', { ...STRIPES, pet: PET });
    frame(wrong); assert.equal(wrong.pictures.length, 0, 'an item in a slot that is not its own');
    // An 18+ look, if one ever comes: held back before the catalog is here, by the table; after it, by its row.
    const minor = await visit({ worn: { pet: 'test_adult_pet' }, own: ['test_adult_pet'] });
    minor.I.LOOKS.test_adult_pet = { slot: 'pet', mature: true, art: { pet: PET } };
    frame(minor); assert.equal(minor.pictures.length, 0);
    minor.I.LOOKS.test_adult_pet.mature = false; await minor.I.load();
    frame(minor); assert.equal(minor.pictures.length, 0);
    minor.state.matureOk = true; await minor.I.load();
    frame(minor); assert.equal(minor.pictures.length, 1);
    // A picture that will not load is left out, and asked for once.
    const broken = await visit({ worn });
    broken.art('pet_scrapjaw', { pet: PET }); g.drawn.length = 0;
    frame(broken); broken.pictures[0].no(Error('404')); await settle(); frame(broken);
    assert.deepEqual([broken.pictures.length, g.drawn.length], [1, 0]);
  },

  /** The pet follows the picture: it reads the player, never writes, and gives the same frame for the same tick. */
  async pet() {
    const p = await visit({ worn: { pet: 'pet_scrapjaw' } }), g = canvas();
    p.art('pet_scrapjaw', { pet: PET });
    const player = Object.freeze({ x: 400, y: 500 });
    p.I.drawPet(g, player, 0, 632, 72); await p.arrive();
    const at = (who, tick, floor = 632) => { g.drawn.length = 0; p.I.drawPet(g, who, tick, floor, 72); const [, sx, , w, h, x, y] = g.drawn[0]; return { cell: sx / w, x: x + w / 2, foot: y + h }; };
    assert.deepEqual(at(player, 0), { cell: 0, x: 328, foot: 632 }, 'at rest behind its Sproto, on the ground');
    const moving = { x: 400, y: 500 };
    at(moving, 100); moving.x = 600;
    const first = at(moving, 101), again = at(moving, 101);
    assert.ok(first.x > 328 && first.x < 528 && first.cell > 0, 'it runs after: ' + JSON.stringify(first));
    assert.deepEqual(again, first, 'a paused picture stands still');
    let last = first; for (let t = 102; t < 160; t++) { const now = at(moving, t); assert.ok(now.x >= last.x); last = now; }
    assert.deepEqual(last, { cell: 0, x: 528, foot: 632 }, 'and arrives');
    assert.deepEqual(moving, { x: 600, y: 500 });
    assert.equal(at({ x: 10, y: 500 }, 160).x, 20, 'never outside the picture');
    assert.equal(at(moving, 200).x, 528); moving.x = 700;
    assert.equal(at(moving, 150).x, 628, 'when time goes back it is simply there');
    assert.equal(at({ x: 500, y: 500 }, 151).x, 428, 'a new run starts beside the player');
    at(moving, 5);
    moving.y = 300; assert.ok(at(moving, 10, null).foot < 632, "on roofs and in the air it keeps to the player's height");
    p.I.drawPet(g, undefined, 1, 632, 72);
  },

  /** Machine Trials and the simulation know nothing of it. */
  async apart() {
    assert.doesNotMatch(read('index.html'), /src="items\.js/);
    assert.match(read('legacy.html'), /src="items\.js\?v=[0-9a-f]{12}"/);
    const order = ['src="hub-link.js', 'src="items.js', 'src="hub-ui.js', 'src="pixel-bar.js'].map((s) => read('legacy.html').indexOf(s));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    for (const file of ['rework.js', 'dist/arcade-sim.server.js', 'runtime/story/replay.js', 'runtime/story/server-entry.js', 'story-progress.js', 'coop-net.js'])
      assert.doesNotMatch(read(file), /ArcadeItems|ownStripes|drawOwnPet|pet_scrapjaw|racing_stripes/, file);
    // Trials draw the same boat and jet: their calls must not pass the stripes.
    const trials = read('rework.js');
    assert.equal(trials.match(/ArcadeSpeedboat\.drawBoat\(/g).length, 1);
    assert.doesNotMatch(trials, /stripes/i);
    assert.doesNotMatch(read('items.js'), /Math\.random|SimMath|ArcadeProgress|localStorage|sessionStorage|recordStory|\bbegin\(/);
  },

  /** With the real SDK 0.17 and its mock hub: the same answers, refusals and errors as the hub gives. */
  async sdk017() {
    const source = fs.existsSync(SDK_FILE) ? fs.readFileSync(SDK_FILE, 'utf8') : '';
    if (!source.includes('usableHere')) return 'SKIPPED: the vendored hub SDK has no items yet (0.17.0 does; or name ARCADE_HUB_SDK and ARCADE_HUB_MOCK)';
    assert.ok(fs.existsSync(MOCK_FILE), 'the hub SDK is here but its mock hub is not: ' + MOCK_FILE); // never skipped in silence again
    const realm = vm.createContext({ console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, performance, TextEncoder, TextDecoder, URL, URLSearchParams, atob, btoa, crypto: globalThis.crypto });
    realm.window = realm.self = realm;
    vm.runInContext(source + ';window.HubSDK=HubSDK;', realm); vm.runInContext(fs.readFileSync(MOCK_FILE, 'utf8') + ';window.HubSDKMock=HubSDKMock;', realm);
    const mock = (options) => realm.HubSDKMock.createMockHub({ player: { name: 'Kenji' }, ...options });
    /** The next page of this player's device, straight from the plaza. `stored` is what this browser holds already. */
    const enter = (hub, stored = {}) => page(async (context) => {
      for (const [key, value] of Object.entries(stored)) context.localStorage.setItem(key, value);
      const hash = await hub.enter('sproto-arcade'), tab = hub.page('sproto-arcade', { hash });
      context.location.hash = hash;
      context.HubSDK = { ...realm.HubSDK, createHubSdk: (options) => realm.HubSDK.createHubSdk({ ...options, ...tab.env, visit: tab.visit }) };
    }, { source: 'const HubSDK=null' });
    const look = async (p) => {
      p.art('pet_scrapjaw', { pet: PET }); p.art('racer_racing_stripes', STRIPES);
      const g = canvas(), frame = () => { g.drawn.length = 0; p.I.drawPet(g, { x: 300, y: 500 }, 1, 632, 72); return [g.drawn.length === 1, Boolean(p.I.stripes('boat'))]; };
      frame(); await p.arrive(); return frame();
    };

    const hub = mock(), me = hub.player();
    for (const id of [...BOTH, 'fighter_duelist_title', 'pb_gavel']) me.give(id);
    const first = await enter(hub);
    assert.equal(first.hub.state.status, 'online');
    assert.match(first.bar(), /signed in as <b>Kenji<\/b>/);
    assert.deepEqual(await look(first), [false, false]);
    const text = await first.open();
    for (const line of ['Scrapjaw Follows you.', 'Racing Stripes Stripes on your vehicle.', 'The Remote Finish the campaign in Sproto Arcade. Locked', 'Breakwater Coin', 'Title: Duelist. Titles are chosen in the plaza.'])
      assert.ok(text.includes(line), line + ' in: ' + text);
    assert.doesNotMatch(text, /Gavel|Mecha|Wizard|Speed Trail/);
    await first.press('Scrapjaw: put on'); await first.press('Racing Stripes: put on');
    assert.deepEqual(await look(first), [true, true]);

    // The next visit wears it from the first answer. The title comes from the plaza.
    await hub.plaza().rpc('loadout.equip', { v: 1, target: 'hub', slot: 'title', itemId: 'fighter_duelist_title', seq: hub.now() });
    const next = await enter(hub);
    assert.deepEqual(await look(next), [true, true]);
    assert.match(next.bar(), /signed in as <b>Kenji · Duelist<\/b>/);
    await next.open(); await next.press('Scrapjaw: take off');
    assert.deepEqual(await look(await enter(hub)), [false, true], 'off stays off');

    // What the hub's own failures look like.
    hub.fail('inventory.get', 'offline', 2); // for the title, then for the tab
    const p = await enter(hub);
    assert.equal(await p.open(), realm.HubSDK.ITEM_TEXT.failed + ' Try again');
    assert.match(await p.press('Try again'), /Scrapjaw/);
    hub.fail('inventory.get', 'timeout');
    assert.match(await p.open(), /^The hub did not answer\. This is your last list\. Try again Scrapjaw/);
    const read = p.hub.sdk.getInventory;
    p.hub.sdk.getInventory = async () => ({ ...(await read.call(p.hub.sdk)), items: [] });
    assert.match(await p.open(), /^The hub did not answer\. This is your last list\. Try again Scrapjaw/, 'a catalog without anything owned');
    p.hub.sdk.getInventory = read;
    await p.open();
    hub.fail('loadout.equip', 'offline');
    assert.ok((await p.press('Scrapjaw: put on')).startsWith(realm.HubSDK.equipText(new TypeError('Failed to fetch')) + ' '), p.text());
    assert.ok(p.labels().includes('Scrapjaw: put on'));
    // Another screen changes the same row, with a later clock. What is saved now is only said once it is read.
    const elsewhere = (itemId, later) => hub.plaza().rpc('loadout.equip', { v: 1, target: 'sproto-arcade', slot: 'pet', itemId, seq: hub.now() + later });
    await p.open();
    await elsewhere('pet_scrapjaw', 60_000); hub.fail('inventory.get', 'offline');
    assert.match(await p.press('Scrapjaw: put on'), /^The hub did not answer\. This is your last list\. Try again Scrapjaw/);
    await p.press('Try again');
    assert.ok(p.labels().includes('Scrapjaw: take off'));
    await elsewhere(null, 120_000);
    assert.ok((await p.press('Scrapjaw: take off')).startsWith(realm.HubSDK.equipText({ ok: false, reason: 'stale_seq' }) + ' Scrapjaw'), p.text());
    assert.ok(p.labels().includes('Scrapjaw: put on'));
    // The player opens another game: this session is over.
    await hub.enter('sproto', { confirm: true });
    assert.ok((await p.press('Scrapjaw: put on')).startsWith(realm.HubSDK.equipText({ code: 'session_closed' }) + ' '), p.text());
    assert.equal(p.itemButtons(), 0);
    assert.match(await p.open(), /^Your hub session has ended.*Scrapjaw/, 'the last list stays, to look at');

    // The visit's first answer is lost, and the import question asks again: the tab comes then, and so does what is worn.
    const slow = mock();
    for (const id of BOTH) slow.player().give(id);
    await slow.plaza().rpc('loadout.equip', { v: 1, target: 'sproto-arcade', slot: 'pet', itemId: 'pet_scrapjaw', seq: slow.now() });
    slow.fail('profile.get', 'offline', 1);
    const late = await enter(slow, { 'sproto-arcade-story-v1': JSON.stringify({ v: 1, cleared: [1] }) });
    for (let i = 0; i < 20 && !late.hub.state.importOffer; i++) await settle();
    assert.ok(late.hub.state.importOffer, 'the import question has asked');
    assert.equal(late.I.available(), true, 'the Items tab came with a later answer');
    await settle();
    assert.deepEqual(await look(late), [true, false], 'and what is worn');

    // A guest, and a hub from before the items.
    const guests = mock({ player: { guest: true } }); guests.player().give('pet_scrapjaw');
    const guest = await enter(guests);
    assert.match(await guest.open(), /Scrapjaw/); assert.doesNotMatch(guest.text(), /Racing Stripes/);
    await guest.press('Scrapjaw: put on'); assert.deepEqual(await look(guest), [true, false]);
    // After a sign-out the SDK keeps no session, and no longer knows what the hub can do. The tab stays and says how to go on.
    for (const [who, at] of [['a guest', guests], ['a player', hub]]) {
      const gone = await enter(at);
      assert.equal(gone.I.available(), true, who);
      await at.plaza().rpc('account.sign_out');
      gone.hub.reportHubClear(1, false, null); // the page hears of it
      await settle();
      assert.equal(gone.hub.sessionEnded(), true, who);
      assert.equal(gone.I.available(), true, who + ' still has the Items tab after a sign-out');
      assert.match(await gone.open(), /^Your hub session has ended\. Sign in again to use your items\./, who);
    }
    const old = await enter(mock({ features: [] }));
    assert.equal(old.hub.state.status, 'online'); assert.equal(old.I.available(), false); assert.deepEqual(await look(old), [false, false]);
    return '';
  },
};

(async () => {
  for (const name of Object.keys(parts)) console.log(name + ': ' + (await parts[name]() || 'ok'));
})().catch((e) => { console.error(e); process.exitCode = 1; });
