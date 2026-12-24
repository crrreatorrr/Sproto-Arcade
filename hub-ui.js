/* Story mode's hub bar: sign-in state, account, Tickets, the Breakwater Coin, The Remote, Sign in and
 * Return to hub. Repaints the Sproto locks when progress or Relics change. Classic script, after
 * game.js. menus.js handles the Sign in button (data-menu="signin"): it asks first during a run. */
(function () {
  'use strict';
  const hub = window.ArcadeHub;
  const bar = document.getElementById('hub-bar');
  const status = document.getElementById('hub-status');
  const signIn = document.getElementById('hub-signin');
  const back = document.getElementById('hub-return');
  if (!hub || !bar || !status || !signIn || !back) return;
  back.addEventListener('click', () => hub.exit());

  /** Bold text. Account names are chosen by players, so the bar is built from text, never from HTML. */
  const bold = (text) => {
    const b = document.createElement('b');
    b.textContent = text;
    return b;
  };

  /** The parts of the line, each a list of strings and bold elements. */
  function parts(state) {
    // False once this browser refused to store the progress. The store repaints this line on every change.
    const kept = hub.progress.persistent();
    if (state.status === 'connecting') return [['Hub: signing in…']];
    if (state.status === 'error') return [[`Hub: offline (sign-in failed). ${kept ? 'Progress is saved on this device.' : 'This browser does not keep progress.'}`]];
    if (state.status === 'ended') {
      const text = hub.endedText();
      return text ? [[text]] : [[bold('Hub session ended')], ['new clears are kept in this browser for your account'], ['Return to hub and open Sproto Arcade again to send them']];
    }
    // Without a way to sign in (file://, no hub, an older SDK) the bar stays away, as always.
    if (state.status !== 'online') {
      if (!hub.canSignIn()) return [];
      return [['Not signed in'], ...(kept ? [['progress is saved on this device']] : [['this browser does not keep progress'],
        // Signing in leaves this page, so it saves nothing that is already won here.
        [hub.unsaved() ? 'what you won here is lost when you leave, also to sign in' : 'sign in first, and your account keeps it']])];
    }
    const { account } = state;
    const line = [];
    if (account?.guest) line.push([bold('Hub'), ' guest'], ['create an account to keep your progress on every device']);
    else line.push([bold('Hub'), ' signed in', ...(account?.name ? [' as ', bold(window.ArcadeItems?.nameLine() || account.name)] : [])], ['progress saves to your account']);
    if (typeof state.tickets === 'number') line.push(['Tickets ', bold(String(state.tickets)), ` (+${hub.TICKETS_PER_CLEAR} per clear)`]);
    line.push(state.relics.includes(hub.RELIC) ? ['Breakwater Coin ', bold('owned')] : ['Beat Fat Head Dave for the Breakwater Coin']);
    return line;
  }

  const paint = (state) => {
    const line = parts(state);
    for (const extra of [state.goal, state.message]) if (extra) line.push([bold(extra)]);
    bar.hidden = !line.length;
    status.replaceChildren(...line.flatMap((part, i) => (i ? [' · ', ...part] : part)));
    const guest = state.status === 'online' && Boolean(state.account?.guest);
    signIn.hidden = !hub.canSignIn() || state.status === 'connecting' || (state.status === 'online' && !guest);
    signIn.textContent = guest ? 'Create account' : 'Sign in';
    back.hidden = !(hub.connected() || hub.sessionEnded());
    if (typeof window.paintSprotoLocks === 'function') window.paintSprotoLocks();
  };
  hub.onChange(paint);
  window.ArcadeItems?.onChange(() => paint(hub.state)); // the worn title, and its answer that comes later
})();
