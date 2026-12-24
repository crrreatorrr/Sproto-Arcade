/* The hub's shared items in story mode (hub SDK 0.17 `items.v1`): the Items tab in Settings, the worn
 * title beside the player's name, and the looks game.js draws. Classic script, story page only:
 * Machine Trials never loads it.
 *
 * A look changes the picture and nothing else. Nothing here writes to the simulation, uses its random
 * numbers or its asset lists, or goes into the save: what the player owns and wears is asked from the
 * hub on every visit, and no level waits for the answer. */
(function (root) {
  'use strict';
  const GAME = 'sproto-arcade';

  /* What this game can draw, by item id; names and texts come from the hub's catalog. `art` stays null
   * until the owner has approved the pictures: until then nothing is drawn in play and nothing is
   * downloaded. Then it names them, as literal paths (tools/build-web.mjs finds files that way):
   *   pet_scrapjaw          { pet: 'art/items/….png' }: one row of PET_CELLS cells, facing right, feet on
   *                         the lower edge, one art pixel per canvas pixel. Cell 0 stands, the rest run.
   *   racer_racing_stripes  { boat, saucer, jet }: only the stripes, on a clear ground. `boat` has the
   *                         cells of art/ocean/speedboat.png, `saucer` the size of
   *                         player/higgsfield/saucer/cockpit-front (clear over the window), and `jet`
   *                         the 98 x 44 of the hull in moonkeep-jet.js.
   * An 18+ look needs `mature: true`, so that it is held back before the catalog is here. */
  const LOOKS = {
    pet_scrapjaw: { slot: 'pet', art: null },
    racer_racing_stripes: { slot: 'vehicle', art: null },
  };
  const PET_CELLS = 4;

  const listeners = new Set();
  let visit = null; // init() of the session these answers belong to
  let able = false; // its hub knows items, once the SDK said so. After a sign-out it cannot say it any more
  let worn = {}; // slot -> item id, `title` included
  let bag = null; // the last good inventory
  let failed = false, over = false, reading = null;
  let saving = null, said = '';

  const hub = () => root.ArcadeHub || null;
  const sdk = () => hub()?.sdk || null;
  const supported = () => sdk()?.supports?.('items.v1') === true;
  // The hub can refuse a call with `session_closed` a moment before the page hears that its session is over.
  const ended = () => over || hub()?.sessionEnded?.() === true;
  const noteEnd = (e) => { if (e?.code === 'session_closed') over = true; };
  function changed() {
    for (const fn of listeners) fn();
  }

  /** Follows the hub link: another visit starts from what its own init() says, never from the last one's. */
  function follow() {
    const now = hub()?.init || null;
    if (now === visit) {
      // The visit's first answer was lost, and a later one says it. What is worn comes with the list then.
      if (visit && !able && supported()) {
        able = true;
        load();
      }
      return;
    }
    visit = now;
    able = Boolean(now) && supported();
    worn = able ? { ...now.worn } : {};
    bag = null;
    failed = over = false;
    reading = null;
    saving = null;
    said = '';
  }
  /** Whether an answer that was asked for in visit `mine` still concerns the player who is here now. */
  function still(mine) {
    follow();
    return visit === mine;
  }

  /** Reads the inventory; asked twice at once it is one request. The last good copy stays when a read
   * fails. Without a session the SDK answers with an empty catalog: that is no inventory either.
   * Resolves with true when the list is what the hub has now. */
  function load() {
    follow();
    if (!visit || !supported() || ended()) return Promise.resolve();
    if (reading) return reading;
    const mine = visit;
    const job = Promise.resolve()
      .then(() => sdk().getInventory())
      .then((got) => {
        if (!still(mine)) return;
        // Every account has the starters: a catalog with nothing owned means that the hub could not read what is.
        if (!got?.defs?.size || !got.items?.length) throw Error('no inventory');
        bag = got;
        failed = false;
        worn = { ...got.shown }; // the SDK never answers with something older than the last change
      })
      .catch((e) => {
        if (!still(mine)) return;
        failed = true;
        noteEnd(e);
      })
      .then(() => {
        if (!still(mine)) return;
        reading = null;
        changed();
        return !failed;
      });
    reading = job;
    return job;
  }

  const adult = () => (bag ? bag.matureOk : visit?.account?.matureOk) === true;
  const useOf = (def) => root.HubSDK?.usableHere?.(def, GAME, false) || null;
  const owns = (id) => bag.items.some((item) => item.id === id);

  // ---- What is worn, for the pictures and the hub bar.

  /** The pictures of the look in `slot`, or null: nothing worn, not drawn by this game, or no art yet. */
  function artIn(slot) {
    follow();
    const id = worn[slot], look = id ? LOOKS[id] : null;
    if (!look?.art || look.slot !== slot) return null;
    const def = bag?.defs.get(id);
    if ((def ? def.mature : look.mature) && !adult()) return null;
    if (def && useOf(def)?.slot !== slot) return null;
    return look.art;
  }
  const pictures = new Map();
  /** A look's picture once it is decoded, null before. Asked for by the first frame that needs it, apart
   * from the pictures a level waits for. One that fails is left out for this visit to the page. */
  function pictureOf(path) {
    if (!path) return null;
    if (!pictures.has(path)) {
      pictures.set(path, null);
      const image = new root.Image();
      image.src = path;
      image.decode().then(() => pictures.set(path, image), () => {});
    }
    return pictures.get(path);
  }
  /** The stripes to lay over `vehicle` ('boat', 'saucer' or 'jet'), or null. */
  const stripes = (vehicle) => pictureOf(artIn('vehicle')?.[vehicle]);

  /* The pet runs after its Sproto. Where it is follows from the picture alone, so it lives here and not in
   * the simulation: a replay, a co-op partner and the hub's check never see it. */
  const pet = { of: null, tick: 0, x: 0, y: 0 };
  /** Draws the pet for `player` at `tick`. game.js calls it before the boss, so that everything that
   * matters in a fight is painted over it. `floor` is the ground, or null where the pet keeps to the
   * player's own height (roofs, ledges, the air); `behind` is how far back it stays. */
  function drawPet(ctx, player, tick, floor, behind) {
    const image = player && pictureOf(artIn('pet')?.pet);
    if (!image) return;
    const w = image.naturalWidth / PET_CELLS, h = image.naturalHeight;
    const x = Math.max(w / 2, player.x - behind), y = floor ?? player.y, ticks = tick - pet.tick;
    // A new run, a phase that moved the player, or a page that was away: it is simply there again.
    if (pet.of !== player || ticks < 0 || ticks > 60 || Math.abs(x - pet.x) > 400) Object.assign(pet, { of: player, x, y });
    const lag = 0.86 ** ticks;
    pet.x = x + (pet.x - x) * lag;
    pet.y = y + (pet.y - y) * lag;
    pet.tick = tick;
    const cell = Math.abs(x - pet.x) < 2 ? 0 : 1 + (Math.floor(tick / 6) % (PET_CELLS - 1));
    ctx.drawImage(image, cell * w, 0, w, h, Math.round(pet.x - w / 2), Math.round(pet.y - h), w, h);
  }

  /** The worn title as text. It is chosen in the plaza; its words come with the inventory, in the background. */
  function title() {
    follow();
    if (!worn.title) return '';
    if (!bag) {
      if (!failed) load();
      return '';
    }
    const def = bag.defs.get(worn.title);
    return def && (!def.mature || adult()) ? def.name : '';
  }
  /** "Kenji · Duelist" for the hub bar, or '' when the hub gives no name. Plain text, not HTML. */
  function nameLine() {
    const words = title(), name = visit?.account?.name || '';
    return name && words ? name + ' · ' + words : name;
  }

  // ---- The Items tab (pixel-bar.js opens it).
  /* The SDK has the words that every game shares: HubSDK.ITEM_TEXT for the list and its rows, and
   * HubSDK.equipText for whatever equipItem answered or rejected with. Read when they are shown, because
   * the tab is only there on an SDK that has them. These are the game's own. */
  const TEXT = {
    signIn: 'Sign in to see your items.',
    old: 'The hub did not answer. This is your last list.',
    ended: 'Your hub session has ended. Sign in again to use your items.',
    none: 'This hub has no items yet.',
    looks: 'Only you see these. They do not change a fight.',
    noArt: ' Not drawn in this game yet.',
  };

  const WON_HERE = ['relic', 'trophy']; // not what comes with a Relic
  /** What has a use here, then what is won here. The plaza lists everything else. */
  function rows() {
    if (!bag) return [];
    const guest = visit?.account?.guest === true;
    return [...bag.defs.values()]
      .map((def) => ({ def, use: useOf(def), mine: owns(def.id) }))
      .filter(({ def, use, mine }) => (use || (def.sourceGame === GAME && WON_HERE.includes(def.type))) && (!def.mature || adult()) &&
        def.status !== 'unreleased' && (mine || (def.status === 'live' && !(guest && def.signedInOnly))))
      .sort((a, b) => !a.use - !b.use || b.mine - a.mine || a.def.sort - b.def.sort);
  }
  function titles() {
    const names = [...bag.defs.values()].filter((def) => def.type === 'title' && owns(def.id) && (!def.mature || adult())).map((def) => def.name);
    return names.length ? (names.length > 1 ? 'Titles: ' : 'Title: ') + names.join(', ') + '. Titles are chosen in the plaza.' : '';
  }

  /** Puts a row's item on, or takes it off. The hub decides; the picture follows its answer. */
  function wear({ def, use }) {
    if (saving || !use?.slot) return;
    const mine = visit, slot = use.slot, off = worn[slot] === def.id;
    saving = def.id;
    said = '';
    changed();
    Promise.resolve()
      .then(() => sdk().equipItem({ target: GAME, slot, itemId: off ? null : def.id }))
      .then((answer) => {
        if (!still(mine)) return;
        if (!answer?.ok) {
          const words = root.HubSDK.equipText(answer), read = load();
          if (answer?.reason !== 'stale_seq') {
            said = words;
            return;
          }
          // Changed elsewhere: these words call the list what is saved now, so they wait for that list.
          // When it does not come, the line about the old list stands there alone.
          return read.then((fresh) => {
            if (fresh && still(mine)) said = words;
          });
        }
        worn = { ...worn, [slot]: off ? null : def.id };
        said = def.name + (off ? ' is off.' : ' is on.');
      })
      .catch((e) => {
        if (!still(mine)) return;
        said = root.HubSDK.equipText(e);
        noteEnd(e);
        load(); // the answer may be all that was lost
      })
      .then(() => {
        if (!still(mine)) return;
        saving = null;
        changed();
      });
  }

  // Plain signs for the kind of thing, not pictures of the items: those need the owner's approval too.
  const SIGNS = {
    pet: 'M2 3h3v3H2zM11 3h3v3h-3zM6 1h4v3H6zM4 7h8v2h2v4h-3v1H5v-1H2V9h2z',
    vehicle: 'M1 12h3L9 3H6zM6 12h3l5-9h-3zM11 12h2l2-4h-2z',
    trophy: 'M4 1h8v2h3v4h-3v2h-3v3h2v2H5v-2h2V9H4V7H1V3h3zM2 4v2h2V4zM12 4v2h2V4z',
    other: 'M7 1h2v2h2v2h2v2h2v2h-2v2h-2v2H9v2H7v-2H5v-2H3V9H1V7h2V5h2V3h2z',
  };
  const SVG = 'http://www.w3.org/2000/svg';
  function sign(kind) {
    const svg = document.createElementNS(SVG, 'svg'), path = document.createElementNS(SVG, 'path');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', SIGNS[kind] || SIGNS.other);
    path.setAttribute('fill-rule', 'evenodd');
    svg.append(path);
    return svg;
  }
  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }
  function button(act, text, press) {
    const el = element('button', '', text);
    el.type = 'button';
    el.dataset.item = act;
    if (press) el.addEventListener('click', press);
    return el;
  }

  /** A stop for the arrow keys and the controller, so that a list without buttons scrolls too. */
  function stop(id, el) {
    el.tabIndex = -1;
    el.dataset.item = id;
    return el;
  }

  /** The one line about the state of the list, and its button: { text, act?, press?, menu? }. */
  function state() {
    const s = hub()?.state?.status, words = root.HubSDK.ITEM_TEXT;
    // menus.js handles data-menu="signin" and asks first during a run. Only where the hub link can sign in.
    const signIn = hub()?.canSignIn?.() === true ? { act: 'Sign in', menu: 'signin' } : {};
    if (ended()) return { text: TEXT.ended, ...signIn };
    if (s === 'connecting') return { text: words.loading };
    if (!visit) return { text: TEXT.signIn, ...signIn };
    if (!supported()) return { text: TEXT.none };
    const again = { act: 'Try again', press: () => { failed = false; load(); changed(); } };
    if (!bag) return failed ? { text: words.failed, ...again } : { text: words.loading };
    return failed ? { text: TEXT.old, ...again } : { text: '' };
  }
  function row(item, readOnly) {
    const { def, use, mine } = item, on = !!use?.slot && worn[use.slot] === def.id;
    const li = element('li', 'pb-item'), words = element('span', 'pb-item-words'), say = root.HubSDK.ITEM_TEXT;
    li.dataset.owned = String(mine);
    if (on) li.dataset.on = '';
    const text = !mine ? def.howTo : !use ? 'You won it here.' : use.text + (LOOKS[def.id]?.art ? '' : TEXT.noArt);
    words.append(element('strong', '', def.name), element('small', '', text));
    li.append(sign(use?.slot || def.type), words);
    if (!mine || !use?.slot || readOnly) {
      li.append(element('span', 'pb-item-state', !mine ? say.locked : on ? say.worn : say.owned));
      stop(def.id, li);
    } else {
      const b = button(def.id, saving === def.id ? 'Saving…' : on ? 'Take off' : 'Put on', () => wear(item));
      b.setAttribute('aria-label', def.name + (on ? ': take off' : ': put on'));
      li.append(b);
    }
    return li;
  }

  let panel = null;
  function paint() {
    if (!panel?.isConnected) {
      panel = null;
      return;
    }
    follow();
    const line = state(), list = rows();
    // A repaint keeps the keyboard's and the controller's place, and its mark where there was one.
    const focused = document.activeElement, at = panel.contains(focused) ? focused.dataset.item : '';
    const marked = Boolean(at) && focused.matches(':focus-visible');
    const status = panel.firstElementChild, body = panel.lastElementChild;
    const text = said || line.text;
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !text;
    body.replaceChildren();
    if (line.act) {
      const b = button('again', line.act, line.press);
      if (line.menu) b.dataset.menu = line.menu;
      body.append(b);
    }
    if (list.length) {
      const ul = element('ul', 'pb-items');
      ul.append(...list.map((item) => row(item, ended())));
      body.append(ul);
      const named = titles();
      if (named) body.append(stop('titles', element('p', '', named)));
      body.append(stop('looks', element('p', 'pb-items-note', TEXT.looks)));
    }
    const stops = at ? [...body.querySelectorAll('[data-item]')] : [];
    (stops.find((el) => el.dataset.item === at) || stops[0])?.focus({ preventScroll: true, focusVisible: marked });
  }
  /** Fills the Items tab and reads the list again. An answer that comes after the tab was closed only
   * updates what is known. */
  function mount(el) {
    if (!el) return;
    const status = element('p', 'pb-items-status');
    status.setAttribute('role', 'status');
    panel = element('div', 'pb-items-panel');
    panel.append(status, element('div', 'pb-items-body'));
    el.replaceChildren(panel);
    said = '';
    load();
    paint();
  }
  /** The tab needs an SDK that knows items, and a hub that does once the player is signed in. It stays when
   * the session ends: then it says so and offers Sign in. Before that it is there where the page can sign in:
   * not from file://, where it could only ask for something that is not possible. */
  function available() {
    follow();
    return typeof root.HubSDK?.usableHere === 'function' && (visit ? able : hub()?.canSignIn?.() === true);
  }

  listeners.add(paint);
  root.ArcadeItems = {
    LOOKS,
    available,
    mount,
    load,
    title,
    nameLine,
    stripes,
    drawPet,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  hub()?.onChange?.(() => {
    follow(); // at once, while the session is there to be asked
    paint();
  });
})(window);
