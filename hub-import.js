/* The import question: "Add progress from this device to <account>?" Classic script, story mode only,
 * after hub-link.js (which does the import), menus.js (whose panels it uses) and the page's markup.
 *
 * It opens by itself, so it must never catch a press meant for something else: it only opens on the
 * title menu, never during a run, a loading level, a co-op lobby or another window; it closes
 * without an answer when a run starts; and it ignores every key, button and tap for its first half
 * second. "Ask me later" has the focus and stores nothing, so the question comes back on a later visit.
 * The words are the hub SDK's (IMPORT_TEXT). The account name in them was chosen by a player, so
 * they go on the page as text, never as HTML. Without an offer (offline, file://, an older SDK, a
 * guest) this file does nothing but tell hub-link.js about the title menu. */
(function () {
  'use strict';
  const hub = window.ArcadeHub;
  const menus = window.ArcadeMenus;
  const words = window.HubSDK?.IMPORT_TEXT;
  const overlay = document.querySelector('.overlay');
  const start = document.getElementById('start');
  if (!hub?.atMenu || !menus?.panel || !overlay || !start) return;
  const DEAF_MS = 500;
  const CHECK_MS = 400;
  // The page starts on the title menu before game.js has named any mode.
  const atTitle = () => (overlay.dataset.mode ?? 'title') === 'title' && !overlay.hidden;
  const shown = (el) => Boolean(el && el.getClientRects().length);

  let panel = null; // built once
  let open = false;
  let openedAt = 0;
  let step = 'ask'; // ask | adding | done
  let earlyPress = false;
  let timer = 0;
  const deaf = () => performance.now() - openedAt < DEAF_MS;

  function build() {
    const { make, button, cell } = menus.panel;
    const { el, card } = make('hub-import', 'menu-confirm', 'Progress on this device');
    const text = cell('p', '', { id: 'hub-import-text', role: 'status', 'aria-live': 'polite' });
    el.setAttribute('aria-describedby', 'hub-import-text');
    const row = cell('div', undefined, { class: 'menu-panel-actions' });
    const yes = button(words.accept, { id: 'hub-import-yes' });
    const no = button(words.decline, { id: 'hub-import-no' });
    const later = button(words.later, { id: 'hub-import-later', class: 'primary' });
    row.append(yes, no, later);
    card.append(text, row);
    yes.addEventListener('click', () => void answer('accept'));
    no.addEventListener('click', () => void answer('decline'));
    later.addEventListener('click', close);
    return { el, text, yes, no, later };
  }

  function ask() {
    panel ??= build();
    step = 'ask';
    earlyPress = false;
    panel.text.textContent = words.question(hub.state.importOffer);
    panel.yes.hidden = panel.no.hidden = false;
    panel.later.textContent = words.later;
    open = true;
    openedAt = performance.now();
    menus.panel.open(panel.el, {
      items: () => [panel.yes, panel.no, panel.later],
      primary: () => panel.later,
      back: close,
      onClose: () => { open = false; },
    });
  }

  async function answer(choice) {
    if (step !== 'ask') return;
    step = 'adding';
    openedAt = performance.now(); // the second half of a double tap must not close the result
    panel.yes.hidden = panel.no.hidden = true;
    panel.later.textContent = 'OK';
    panel.later.focus();
    if (choice === 'accept') panel.text.textContent = 'Adding…';
    // The account is saved first, which can take a few seconds. Every press waits for the answer.
    panel.text.textContent = await hub.answerImport(choice);
    step = 'done';
  }

  /** Ask me later, B or Escape, and OK after an answer. */
  function close() {
    if (!open || step === 'adding' || deaf()) return;
    if (step === 'ask') void hub.answerImport('later');
    menus.closePanel();
  }

  function check() {
    if (open && !atTitle()) {
      // A run is starting. The offer stays, and the next title menu asks again.
      open = false;
      menus.panel.close(true);
    }
    const waiting = Boolean(words && hub.state.importOffer);
    if (waiting && !open && atTitle() && !start.disabled && !menus.activePanel() && !window.ArcadeFeedback?.isOpen() && !shown(document.getElementById('coop-lobby'))) ask();
    // Another window or a loading level may be in the way: look again, but only while there is something to ask.
    clearTimeout(timer);
    if (waiting && !open && atTitle()) timer = setTimeout(check, CHECK_MS);
  }

  const swallow = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  for (const type of ['keydown', 'keyup']) window.addEventListener(type, (e) => { if (open && deaf()) swallow(e); }, true);
  // A press that began too early does not count when it ends either.
  window.addEventListener('pointerdown', () => { earlyPress = open && deaf(); }, true);
  window.addEventListener('click', (e) => {
    if (open && (deaf() || earlyPress)) swallow(e);
    earlyPress = false;
  }, true);

  let title = false;
  new MutationObserver(() => {
    const now = atTitle();
    if (now && !title) hub.atMenu();
    title = now;
    check();
  }).observe(overlay, { attributes: true, attributeFilter: ['hidden', 'data-mode'] });
  title = atTitle();
  hub.onChange(check);
})();
