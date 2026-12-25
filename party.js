/* Friends and party trips (hub SDK 0.17 `friends.v1` and `party.v1`). Classic script for both pages, after
 * menus.js (whose panels it uses), with data-profile="story" (legacy.html, also after hub-link.js, coop-net.js and
 * game.js) or "trials" (index.html, after feedback-link.js).
 *
 *  - The heartbeat: friends see "in Sproto Arcade".
 *  - The trip card, "Your party is going to …": on a menu only, never over a level or an online run. Go leaves
 *    the way the Hub option does, which saves first. Stay here gives the seat back.
 *  - The arrival, story only: a player who came with a party goes into its co-op room before the title menu takes
 *    input. HELLO starts the run (docs/COOP.md), so it goes out when the player has picked a Sproto and presses
 *    Ready. A page loaded again during the run gets START at once and goes on.
 *
 * A page without a hub visit does nothing here, and waits for nothing. While the hub has not switched
 * parties on, its first answer opens the title menu and nobody reads a word about them. The rules are the hub's
 * (docs/contracts/social-travel.md there). Names and codes from the hub go on the page as text, or as words of our own. */
(function (root) {
  'use strict';
  const GAME = 'sproto-arcade';
  const GAMES = { hpos10i: 'HPOS10I', nobu: 'NOBU: Saviour Dog', 'peoples-bitcoin': 'The People\'s Bitcoin', sproto: 'Sproto Duel',
    'sproto-fighter': 'Sproto Fighter', 'sproto-coop-battle': 'Sproto Coop Battle', 'sproto-open-world': 'Sproto Open World', 'sproto-racer': 'Sproto Racer' };
  // The trip whose run this tab has finished or left: the hub leads every page load back to it.
  const OVER_KEY = 'sproto-arcade-party-over-v1';
  // The title menu is held from the first moment. Only a wait that somebody can notice gets a line and a button.
  const SHOW_WAIT_MS = 1500;
  const OUT_OF_DATE = 'This page is out of date. Reload it to join your party.';

  /** Our words for the hub's codes. `reload` marks the ones a new page can mend. The codes are never shown. */
  const TEXT = {
    version_mismatch: { text: OUT_OF_DATE, reload: true },
    room_failed: { text: 'The hub could not open a room for your party.', reload: true },
    room_ended: { text: 'Your party\'s run is over.' },
    match_ended: { text: 'Your party\'s run is over.' },
    match_not_found: { text: 'Your party\'s run is over.' },
    ended: { text: 'Your party\'s run is over.' },
    party_too_small: { text: 'Nobody else from your party is coming, so there is no shared run.' },
    removed: { text: 'You are not in this party any more.' },
    not_in_roster: { text: 'You have no place in this run any more.' },
    started: { text: 'Your party\'s run began without you.' },
    full: { text: 'Your party\'s room is full.' },
    dropped: { text: 'You were away too long, so the run went on without you.' },
    game_unavailable: { text: 'Shared runs are closed at the moment.' },
    already_in_match: { text: 'Your last match has not closed yet, so you could not join.' },
    timeout: { text: 'Your party\'s room did not answer in time.' },
    lobby_timeout: { text: 'Not everyone was ready in time, so the run did not start.' },
    peer_left: { text: 'The other player is not coming, so the run did not start.' },
    load_timeout: { text: 'The level took too long to load, so the run did not start.' },
    server_shutdown: { text: 'The hub is starting again, so the run did not start.' },
    kicked: { text: 'Your party\'s run is open in another tab or on another device.' },
    rejoin_failed: { text: 'The connection to your party\'s room was lost.', reload: true },
    level: { text: 'The level could not load, so the run did not start.', reload: true },
  };
  const NO_ROOM = { text: 'You could not join your party\'s run.' };
  // The visit is over: the hub bar says so, and there is nothing to add about a party.
  const SILENT = ['session_closed', 'session_superseded', 'unauthorized', 'no_session'];
  const words = (code) => (Object.prototype.hasOwnProperty.call(TEXT, code) ? TEXT[code] : NO_ROOM);
  const bare = (error) => String(error?.code ?? '').replace(/^match_rejected:/, '');
  const quietly = (promise) => void Promise.resolve(promise).catch(() => {});

  /**
   * The way of one page load into the party's room. `view` shows what it is told (below); `page` is
   * {transport(), hooks, loaded(), leaveRun(), store, fromHub}. No clock and no document here, so runtime/fixtures/party.test.js runs it.
   */
  function createArrival({ H, net, social, me, view, page }) {
    let alone = false, finished = false, played = false, said = false, met = false;
    let trip = null, session = null;
    const store = {
      get: () => { try { return page.store?.getItem(OVER_KEY) ?? null; } catch { return null; } },
      set: (id) => { try { page.store?.setItem(OVER_KEY, id); } catch { /* storage refused: the next page load asks the hub again */ } },
      clear: () => { try { page.store?.removeItem(OVER_KEY); } catch { /* storage refused */ } },
    };
    // From the plaza again, for example with its Rejoin: that is a new wish.
    if (page.fromHub) store.clear();
    const over = () => { if (trip?.travelId) store.set(trip.travelId); };
    const partner = () => trip?.seats?.find((seat) => seat.userId !== me)?.name || 'your partner';

    // The SDK asks through this same object, so what the hub answers is heard here first.
    const ask = social.arrival;
    social.arrival = async (versions) => {
      let answer;
      try {
        answer = await ask(versions);
      } catch (e) {
        // Only a player with a seat gets these.
        if (['version_mismatch', 'room_failed', 'game_unavailable'].includes(e?.code)) trip ??= {};
        throw e;
      }
      if (!answer || answer.state === 'solo' || answer.travelId === store.get()) return answer?.state === 'solo' ? answer : null;
      trip = answer;
      if (alone) {
        decline();
        return null;
      }
      if (answer.state !== 'ended') view.wait('Joining your party…');
      return answer;
    };

    function decline() {
      if (!trip?.travelId) return;
      over();
      // The others need not wait. Whoever has reported to be in the room keeps the seat, and that is refused.
      quietly(social.party.stay(trip.travelId));
    }
    function leaveRoom() {
      const s = session;
      session = null;
      s?.close();
      page.leaveRun();
    }
    /** The button that every view before the run has. */
    function playAlone() {
      if (alone || finished) return;
      alone = finished = true;
      leaveRoom();
      decline();
      view.close();
    }
    function end(text, reload = false) {
      finished = true;
      leaveRoom();
      if (!reload) over();
      view.notice(text, reload);
    }
    function stop(code) {
      if (finished) return;
      if (SILENT.includes(code)) {
        finished = true;
        leaveRoom();
        return view.close();
      }
      const { text, reload } = words(code);
      end(text, reload);
    }

    function show(state) {
      if (finished) return;
      if (state.phase === 'cancelled') return stop(state.reason);
      if (state.phase === 'error') return stop(state.reason || 'level');
      // Settled before this page was back in the run: its result screen never comes, so the end is said here.
      if (state.phase === 'done') {
        const o = state.outcome;
        return end(`${words('ended').text} ${o?.status === 'clear' && !o.reason ? net.describeOutcome(o) : 'No rewards for this run.'}`);
      }
      if (state.phase === 'play') {
        finished = played = true;
        return view.close();
      }
      if (state.phase === 'loading') return view.loading('Loading the level…');
      if (state.phase === 'ready') return view.loading(`Waiting for ${partner()}…`);
      // The hub says who is here right after the join.
      if (state.phase !== 'lobby' || !state.seats.length) return;
      const here = state.seats.filter((seat) => seat?.present !== false).length > 1;
      met ||= here;
      view.lobby({ said, level: state.level, partner: partner(), here, left: met && !here, ready: !said && state.seats.some((seat) => seat?.pilot) });
    }

    async function join({ matchId }) {
      // After a lost connection the SDK tries again by itself, also when the player has gone on alone meanwhile.
      if (finished) throw new H.HubSdkError('match_ended', 'the player went on alone');
      const transport = page.transport();
      // Without a session there is no way in, and trying again would not find one.
      if (!transport) throw new H.HubSdkError('session_closed', 'no hub session');
      session?.close();
      const base = page.hooks;
      const mine = session = net.createSession({
        transport,
        hooks: {
          ...base,
          async start(info) {
            await page.loaded();
            if (session !== mine) throw Error('the player has left');
            return base.start(info);
          },
          outcome: (o) => { over(); (played ? base.outcome : base.settled)(o); },
          // Before the run these are said here (outcome: in show()). Later the page's own result screen says them.
          cancel: (c) => { if (played) { over(); base.cancel(c); } },
          lost: (text) => { if (played) base.lost(mine.state.reason === 'kicked' ? words('kicked').text : text); },
        },
      });
      // The game closes it when the player leaves the run. A lost connection has changed the phase by then.
      const close = mine.close;
      mine.close = () => {
        if (played && mine.state.phase === 'play') over();
        close();
      };
      mine.onChange((state) => { if (session === mine) show(state); });
      try {
        await mine.joinMatch(matchId);
      } catch (e) {
        mine.close();
        if (session === mine) session = null;
        // The room was over before this page was in it. The SDK asks the hub again then; as `ended` the seat would be gone.
        throw bare(e) === 'ended' ? new H.HubSdkError('match_ended', 'the room is over') : e;
      }
      // Play alone meanwhile. Nothing is reported about this: decline() has told the hub.
      if (alone) {
        mine.close();
        throw new H.HubSdkError('match_ended', 'the player went on alone');
      }
    }

    return {
      playAlone,
      /** The player is ready: says HELLO, once. */
      ready() {
        if (finished || said || session?.state.phase !== 'lobby') return;
        said = true;
        session.sayReady();
        show(session.state);
      },
      /** Resolves when the hub has answered and the player is in the room, or not. */
      async run() {
        const { result, code } = await H.runPartyArrival(social, { versions: { v: String(net.V) }, join });
        if (finished || result === 'joined') return result;
        // Nobody spoke of a trip: a failed question is no news for a player who came alone.
        if (result === 'failed' && trip) {
          stop(code);
          return result;
        }
        finished = true;
        view.close();
        return result;
      },
    };
  }

  /**
   * The card for a trip of the party from here. `menu.free()` says whether a card may open now; look() is called
   * whenever that can have changed.
   */
  function createTrips({ social, me, view, menu, leave, failed }) {
    const stayed = new Set();
    let trip = null, later = '';
    const mine = (party) => {
      const travel = party?.travel;
      // A held seat is one for somebody who has not gone yet. This page's own trip is `entered` or `joined`.
      return travel?.seats?.some((seat) => seat.userId === me && seat.state === 'held') && !stayed.has(travel.travelId) ? travel : null;
    };
    function look() {
      const open = view.shown();
      if (open && (open !== trip?.travelId || menu.running())) view.close();
      if (trip && later !== trip.travelId && !view.shown() && menu.free()) {
        const where = trip.game === GAME ? 'Your party is starting a run in Sproto Arcade.' : `Your party is going to ${GAMES[trip.game] ?? 'another game'}.`;
        view.show(trip.travelId, menu.risky() ? `${where} This run ends if you go.` : where, menu.risky());
      }
    }
    social.onParty((party) => {
      trip = mine(party);
      look();
    });
    return {
      look,
      waiting: () => Boolean(trip && later !== trip.travelId && !view.shown()),
      go() {
        view.close();
        leave();
      },
      stay() {
        const id = trip?.travelId;
        view.close();
        if (!id) return;
        stayed.add(id);
        trip = null;
        social.party.stay(id).catch((e) => {
          // The trip is over, or the seat is: nothing is left to give back.
          if (['not_on_travel', 'travel_closed'].includes(e?.code) || SILENT.includes(e?.code)) return;
          stayed.delete(id);
          trip = mine(social.party.current);
          failed();
          look();
        });
      },
      /** Not now: the next menu asks again. */
      later() {
        later = trip?.travelId ?? '';
        view.close();
      },
      menuChanged() {
        later = '';
        look();
      },
    };
  }

  const api = { createArrival, createTrips, words };
  root.ArcadeParty = api;
  if (typeof module === 'object' && module.exports) module.exports = api;

  // ------------------------------------------------------------------ the pages
  const doc = root.document;
  const profile = doc?.currentScript?.dataset?.profile;
  const menus = root.ArcadeMenus, H = root.HubSDK;
  if (!/^(story|trials)$/.test(profile ?? '') || !menus?.panel || !H?.socialFromSdk || !H.runPartyArrival) return;
  const story = profile === 'story';
  const hub = story ? root.ArcadeHub : null;
  const overlay = doc.querySelector(story ? '.overlay' : '#curtain');
  const attempt = (fn, fallback) => { try { return fn() ?? fallback; } catch { return fallback; } };
  const DEAF_MS = 500, MASH_MS = 350, CHECK_MS = 400;
  const { make, button, cell } = menus.panel;

  /** A panel that opens by itself: no press that was meant for something else counts, and each one makes it wait a little longer. */
  function ownPanel(id, title) {
    const { el, card } = make(id, 'menu-confirm', title);
    const text = cell('p', '', { id: `${id}-text`, role: 'status', 'aria-live': 'polite' });
    el.setAttribute('aria-describedby', text.id);
    let open = false, deafUntil = 0, turnedUntil = 0;
    return {
      el, card, text,
      heading: card.querySelector('h2'),
      get open() { return open; },
      /** Other buttons have come up, and the focus has moved. */
      turn: () => { turnedUntil = performance.now() + DEAF_MS; },
      /** `same`: the button was here before the turn with the same meaning, so whoever points at it means it. */
      press: (act, same = false) => (e) => {
        const now = performance.now(), wait = same && e?.detail > 0 ? deafUntil : Math.max(deafUntil, turnedUntil);
        if (now < wait) deafUntil = Math.max(wait, now + MASH_MS);
        else act();
      },
      show(spec) {
        if (open) return;
        open = true;
        deafUntil = performance.now() + DEAF_MS;
        menus.panel.open(el, { ...spec, onClose: () => { open = false; } });
      },
      hide() {
        if (!open) return;
        open = false;
        menus.panel.close(menus.playing());
      },
    };
  }

  // ---- The arrival's panel, over the held title menu.
  /* global mode, coopConfig, selectedSproto, loadInitialLevel, LEVELS */
  function arrivalView(actions) {
    let panel = null, timer = 0, parts = null;
    function build() {
      panel = ownPanel('party-panel', 'Your party');
      const level = cell('p', '', { id: 'party-level' });
      const pick = cell('div', undefined, { class: 'menu-panel-row', style: 'justify-content:center' });
      const label = cell('label');
      const pilot = cell('select', undefined, { id: 'party-pilot' });
      label.append(cell('span', 'Your Sproto'), pilot);
      pick.append(label);
      const row = cell('div', undefined, { class: 'menu-panel-actions' });
      const ready = button('Ready', { id: 'party-ready', class: 'primary' });
      const alone = button('Play alone', { id: 'party-alone' });
      const reload = button('Reload', { id: 'party-reload' });
      const ok = button('OK', { id: 'party-ok', class: 'primary' });
      row.append(ready, alone, reload, ok);
      panel.card.append(panel.text, level, pick, row);
      ready.addEventListener('click', panel.press(actions.ready));
      alone.addEventListener('click', panel.press(actions.alone, true));
      reload.addEventListener('click', panel.press(() => root.location.reload()));
      ok.addEventListener('click', panel.press(close));
      // The portraits on the title menu hold the choice. Locked Sprotos are not offered.
      pilot.addEventListener('change', () => portraits().find((p) => p.dataset.fighter === pilot.value)?.click());
      parts = { level, pick, pilot, row, ready, alone, reload, ok };
      hub.onChange(paintPilots);
    }
    const portraits = () => [...doc.querySelectorAll('#sproto-portraits [data-fighter]')].filter((p) => !p.disabled);
    function paintPilots() {
      const now = portraits(), { pilot } = parts;
      if (now.map((p) => p.dataset.fighter).join() !== [...pilot.options].map((o) => o.value).join()) pilot.replaceChildren(...now.map((p) => new Option(p.textContent.trim(), p.dataset.fighter)));
      const chosen = now.find((p) => p.getAttribute('aria-pressed') === 'true');
      if (chosen) pilot.value = chosen.dataset.fighter;
    }
    let view = '', first = 'alone';
    function to(name, text, primary, shown) {
      clearTimeout(timer);
      if (!panel) build();
      first = primary;
      panel.heading.textContent = name === 'hub' ? 'One moment' : 'Your party';
      for (const key of ['level', 'pick', 'ready', 'alone', 'reload', 'ok']) parts[key].hidden = !shown.includes(key);
      // Ready lies between the list and Play alone, so Down from the list cannot pass it by.
      parts.row.style.flexDirection = shown.includes('pick') ? 'column' : '';
      parts.row.style.alignItems = 'center';
      if (panel.text.textContent !== text) panel.text.textContent = text;
      const turned = name !== view;
      view = name;
      if (!panel.open) {
        panel.show({
          items: () => [parts.pilot, parts.ready, parts.alone, parts.reload, parts.ok],
          primary: () => parts[first],
          // B and Escape do not leave a room by accident. They go to the button that does.
          back: () => { if (parts.ok.hidden) parts.alone.focus(); else parts.ok.click(); },
        });
      }
      if (turned) {
        panel.turn();
        menus.panel.focus(parts[primary]);
      }
    }
    function close() {
      clearTimeout(timer);
      panel?.hide();
      menus.hold(false);
      actions.closed();
    }
    return {
      /** Nothing is known yet: the menu is held, and a line comes only when that takes long. */
      begin() {
        menus.hold(true);
        timer = setTimeout(() => to('hub', 'Connecting to the hub…', 'alone', ['alone']), SHOW_WAIT_MS);
      },
      wait: (text) => to('wait', text, 'alone', ['alone']),
      loading: (text) => to('loading', text, 'alone', ['level', 'alone']),
      lobby({ said, level, partner, here, left, ready }) {
        const title = attempt(() => LEVELS.find((l) => l.id === level).title, '');
        if (!panel) build();
        paintPilots();
        parts.level.textContent = title ? `Level ${level}: ${title}` : '';
        parts.pilot.disabled = said;
        // It keeps the focus: a second press on it does nothing, and Play alone would leave.
        parts.ready.textContent = said ? 'You are ready' : 'Ready';
        parts.ready.setAttribute('aria-disabled', String(said));
        const other = ready ? `${partner} is ready.` : here ? `${partner} is here.` : `Waiting for ${partner}.`;
        to('lobby', left ? `${partner} has left the room. Wait here, or play alone.` : said ? (here ? `Waiting until ${partner} is ready…` : `Waiting for ${partner}…`) : `${other} Pick your Sproto and press Ready.`, 'ready', ['level', 'pick', 'ready', 'alone']);
      },
      notice: (text, reload) => to('notice', text, reload ? 'reload' : 'ok', reload ? ['reload', 'ok'] : ['ok']),
      close,
    };
  }

  // ---- The trip card.
  function tripView(actions) {
    let panel = null, go = null, stay = null, shown = '';
    return {
      shown: () => (panel?.open ? shown : ''),
      show(id, text, risky) {
        if (!panel) {
          panel = ownPanel('party-trip', 'Your party');
          const row = cell('div', undefined, { class: 'menu-panel-actions' });
          go = button('Go', { id: 'party-go' });
          stay = button('Stay here', { id: 'party-stay' });
          row.append(go, stay);
          panel.card.append(panel.text, row);
          go.addEventListener('click', panel.press(actions.go));
          stay.addEventListener('click', panel.press(actions.stay));
        }
        shown = id;
        panel.text.textContent = text;
        const first = risky ? stay : go;
        go.classList.toggle('primary', first === go);
        stay.classList.toggle('primary', first === stay);
        panel.show({ items: () => [go, stay], primary: () => first, back: panel.press(actions.later) });
      },
      close() {
        shown = '';
        panel?.hide();
      },
    };
  }

  const online = () => story && attempt(() => coopConfig?.kind === 'online', false);
  let arriving = false;

  function followTrips(social, me) {
    const view = tripView({ go: () => trips.go(), stay: () => trips.stay(), later: () => trips.later() });
    let timer = 0;
    const running = () => overlay.hidden || menus.playing() || online();
    const trips = createTrips({
      social, me, view,
      menu: {
        running,
        risky: () => Boolean(menus.risky()),
        // Not over another window, not while a level is about to start, and after the arrival.
        free: () => !running() && !arriving && !menus.activePanel() && !root.ArcadeFeedback?.isOpen() && !doc.getElementById('start').disabled,
      },
      leave: () => void menus.goToHub(),
      failed: () => menus.toast('The hub did not hear that. Try again.'),
    });
    // Something else can be in the way on a menu: look again, only while a card waits there and somebody can see it.
    function again() {
      clearTimeout(timer);
      if (trips.waiting() && !running() && !doc.hidden) timer = setTimeout(() => { trips.look(); again(); }, CHECK_MS);
    }
    social.onParty(again);
    new MutationObserver(() => { trips.menuChanged(); again(); }).observe(overlay, { attributes: true, attributeFilter: ['hidden', 'data-mode'] });
    doc.addEventListener('visibilitychange', again);
    return again;
  }

  async function openStory() {
    // Known from the first line on: without a ticket or a session in this tab nothing here runs, and nothing waits.
    if (!hub?.visitStarting) return;
    arriving = true;
    let arrival = null, early = false, lookForTrips = () => {};
    const view = arrivalView({
      ready: () => arrival?.ready(),
      alone: () => { if (arrival) arrival.playAlone(); else { early = true; view.close(); } },
      closed: () => { arriving = false; lookForTrips(); },
    });
    view.begin();
    const social = (await hub.signedIn) ? H.socialFromSdk(hub.sdk) : null;
    if (!social) return view.close();
    social.start();
    const me = String(hub.init.playerId);
    lookForTrips = followTrips(social, me);
    const net = root.ArcadeCoopNet;
    arrival = createArrival({
      H, net, social, me, view,
      page: {
        fromHub: hub.fromHub,
        store: attempt(() => root.sessionStorage, null),
        transport: () => net.transport?.() ?? net.hubTransport({ once: true }),
        hooks: net.storyHooks({
          level: () => null,
          pilot: () => selectedSproto.id,
          start: (info) => root.ArcadeStoryCoop.startOnlineCoop(info),
        }),
        // A page that was just loaded again: the game loop begins with the first level's art.
        async loaded() {
          await loadInitialLevel();
          if (mode === 'loading') throw Error('the art did not load');
        },
        leaveRun: () => { if (online()) root.ArcadeStoryCoop.endOnlineCoop(); },
      },
    });
    if (early) arrival.playAlone();
    await arrival.run();
  }

  async function openTrials() {
    // Machine Trials only has the session that this tab already holds (feedback-link.js picks it up).
    const sdk = await root.ArcadeFeedback?.sdk();
    const social = sdk ? H.socialFromSdk(sdk) : null;
    if (!social) return;
    social.start();
    followTrips(social, sdk.getSession().playerId);
  }

  api.opened = (story ? openStory() : openTrials()).catch((e) => {
    console.warn('party unavailable', e);
    menus.hold(false);
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
