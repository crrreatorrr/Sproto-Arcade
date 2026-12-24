/* The two cabinets share a front door. Each game still owns its setup fields,
 * progression, multiplayer lobby and simulation lifecycle. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const story = document.currentScript.dataset.profile === 'story';
  const curtain = story ? document.querySelector('.overlay') : $('curtain');
  const stage = $(story ? 'level-select' : 'stage');
  const query = new URLSearchParams(location.search);
  const bar = document.createElement('section');
  bar.className = 'pixel-bar';
  curtain.append(bar);
  const pauseButton = document.createElement('button');
  pauseButton.className='pb-touch-pause'; pauseButton.type='button'; pauseButton.textContent='Ⅱ';
  pauseButton.setAttribute('aria-label','Pause game');
  pauseButton.hidden=true; curtain.after(pauseButton);
  pauseButton.addEventListener('click',()=>{ if (story) pause(); else window.ArcadeApp.togglePause(); });
  const moved = new Map();
  let view = '', previousMode, returnView = 'home', returnScroll = 0, opener = '', section = 'Audio';

  function restore() {
    for (const [element, marker] of moved) marker.replaceWith(element);
    moved.clear();
  }
  function mount(id, slot) {
    const node = $(id), target = bar.querySelector('[data-slot="' + slot + '"]');
    if (!node || !target) return;
    const marker = document.createComment('pixel bar: ' + id);
    node.before(marker);
    moved.set(node, marker);
    target.append(node);
  }
  function button(action, label, attrs = '') {
    return '<button type="button" data-action="' + action + '" ' + attrs + '>' + label + '</button>';
  }
  function slot(name) { return '<span data-slot="' + name + '"></span>'; }
  function field(title, name) { return '<label>' + title + slot(name) + '</label>'; }
  function card(title, contents) {
    const mode = story ? 'Story Campaign' : 'Machine Trials';
    const context = view==='select' ? (story ? 'Campaign directory' : 'Encounter directory') :
      (view==='pause' || returnView==='pause' ? mode : 'Arcade cabinet');
    const art = story ? 'story' : 'trials';
    return '<section class="pb-cabinet" aria-label="' + title + '"><div class="pb-heading"><img alt="" src="art/pixel-bar/' + art + '.png">' +
      '<div><small>' + context + '</small><h2>' + title + '</h2></div></div>' + contents + '</section>';
  }
  // N N has no key on a touch screen, so Send feedback is on the bar's first page there too.
  const touchScreen = () => window.matchMedia('(pointer: coarse)').matches;
  // The sign and, beside or under it, story mode's hub line (hub-ui.js). It has a place of its own, never over a
  // button. Settings and How to play have none: they open from a menu that shows it.
  const brand = () => '<div class="pb-top"><div class="pb-sign" aria-label="Sproto Arcade">SPROTO <b>ARCADE</b></div>' +
    (['home','select','pause'].includes(view) ? '<div data-slot="hub"></div>' : '') + '</div>';
  function coaster(id, title, detail) {
    return button(id, '<img alt="" src="art/pixel-bar/' + id + '.png"><span><strong>' + title + '</strong><small>' + detail + '</small></span>', 'class="pb-coaster"');
  }
  function home() {
    return '<div class="pb-shelf"><div class="pb-coasters">' +
      coaster('story','Story Campaign','The Long Way Home') + coaster('trials','Machine Trials','Boss runs &amp; phase practice') +
      '</div><nav class="pb-links" aria-label="Bar menu">' + button('settings','Settings') +
      button('controls','Controls','data-menu="controls"') + button('hub','Return to Hub','data-menu="hub"') +
      (touchScreen() ? slot('feedback') : '') + '</nav></div>' +
      (story ? slot('attract') : '');
  }
  function selector() {
    const fields = story ? '<label>Pilot<select id="pb-fighter"></select></label>' + slot('players') :
      field('Entry','entry') + field('Pilot','pilot') + field('Seed','seed');
    return card(story ? 'Story Campaign' : 'Machine Trials',
      (story ? slot('attract') : '') +
      '<div class="pb-picker">' + button('prev','◀','aria-label="Previous encounter"') +
      '<div><small id="pb-position"></small><h3 id="pb-title"></h3></div>' +
      button('next','▶','aria-label="Next encounter"') + '</div><div class="pb-chips" aria-label="Nearby encounters"></div>' +
      '<div class="pb-fields">' + (story ? slot('stages') : field('All encounters','stages')) + fields + '</div><div class="pb-status">' +
      slot('records') + (story ? '' : slot('trial-note') + '<span id="pb-seed-error" role="alert"></span>') + '</div><div class="pb-actions">' + button('back','Back') + slot('load') + slot('launch') + '</div>');
  }
  function digestStage(o) {
    return (o?.textContent || '').split(/\s+[—–]\s+/)[0].replace(/^\s*\d+\s*[.·:–—-]\s*/, '');
  }
  function refreshSelector() {
    if (view !== 'select') return;
    const i = stage.selectedIndex, total = stage.options.length;
    $('pb-position').textContent = (story ? 'STAGE ' : 'MACHINE ') + (i + 1) + ' / ' + total;
    $('pb-title').textContent = digestStage(stage.options[i]) || 'Loading…';
    const chips = bar.querySelector('.pb-chips');
    const first = Math.max(0, Math.min(i - 1, total - 3));
    const focus = document.activeElement?.dataset?.index;
    chips.replaceChildren();
    for (let n = first; n < Math.min(total,first+3); n++) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.index = n; b.textContent = String(n+1).padStart(2,'0') + ' · ' + digestStage(stage.options[n]);
      b.setAttribute('aria-pressed', String(n===i)); chips.append(b);
    }
    if (focus !== undefined) chips.querySelector('[data-index="' + i + '"]')?.focus();
    if (story) {
      const pilots = [...document.querySelectorAll('#sproto-portraits [data-fighter]')];
      $('pb-fighter').replaceChildren(...pilots.map(p => {
        // The unlock in the list itself: the level to clear; the full rule (hub relics too) is the tooltip.
        const how = p.disabled ? p.title.split(', or ')[0] : '';
        const o = new Option(p.textContent.trim() + (p.disabled ? ' · locked' + (how ? ' · ' + how : '') : ''), p.dataset.fighter);
        o.disabled = p.disabled; o.title = p.title; o.selected = p.getAttribute('aria-pressed') === 'true'; return o;
      }));
    }
  }
  function pauseCard() {
    return card('Paused','<div class="pb-list">' + slot('resume') + button('settings','Settings') +
      button('controls','Controls','data-menu="controls"') + button('help','How to play') + slot('feedback') +
      button('end','End run…','data-menu="main"') + button('hub','Return to Hub…','data-menu="hub"') + '</div>');
  }
  function settings() {
    const tabs = ['Audio','Controls','Display',...(itemsHere() ? ['Items'] : [])].map(t => button('tab',t,'data-tab="' + t + '" aria-pressed="' + (t===section) + '"')).join('');
    let content = '';
    // Each row is a labelled group; the − and + buttons are ordinary focusable buttons (keyboard and
    // the gamepad's menu navigation reach them), and every change is read out by #pb-announce.
    if (section==='Audio') content = '<div class="pb-volume" role="group" aria-labelledby="pb-master-label"><span id="pb-master-label">Master volume</span>' +
      button('quieter','−','aria-label="Master volume down" aria-describedby="pb-level"') +
      '<meter id="pb-meter" min="0" max="1" aria-label="Master volume"></meter><output id="pb-level" for="pb-meter"></output>' +
      button('louder','+','aria-label="Master volume up" aria-describedby="pb-level"') + '</div>' +
      (mixer() ? mixRow('music','Music') + mixRow('sfx','Effects') : '') + button('mute','Mute audio','id="pb-mute"') +
      '<p id="pb-announce" class="pb-sr" role="status" aria-live="polite" aria-atomic="true"></p>';
    if (section==='Controls') content = '<div id="pb-touch-settings" class="pb-rows"></div>' + button('controls','Configure controls','data-menu="controls"') + (story ? '' : slot('dash'));
    if (section==='Display') content = (display() ? graphicsRow() : '') +
      (window.ArcadeMenus?.canFullscreen?.() === false ? '<p>This browser has no full screen. Turn the phone sideways for the largest picture.</p>' :
        button('fullscreen',document.fullscreenElement ? 'Full screen: On' : 'Full screen: Off','data-menu="fullscreen" aria-pressed="' + !!document.fullscreenElement + '"')) +
      '<p id="pb-announce" class="pb-sr" role="status" aria-live="polite" aria-atomic="true"></p>';
    if (section==='Items') content = '<div id="pb-items"></div>';
    return card('Settings','<div class="pb-tabs" aria-label="Settings sections">' + tabs + '</div><div class="pb-detail">' + content + '</div>' + button('back','Back'));
  }
  // Items from the player's other games (items.js): the story only, Machine Trials has none.
  const itemsHere = () => story && window.ArcadeItems?.available() === true;
  // Graphics (display.js): Auto, High or Low, applied at once.
  const display = () => window.ArcadeDisplay || null;
  function graphicsRow() {
    return '<div class="pb-tabs pb-graphics" role="group" aria-labelledby="pb-graphics-label"><span id="pb-graphics-label">Graphics</span>' +
      ['auto','high','low'].map(v => button('graphics',v[0].toUpperCase() + v.slice(1),'data-graphics-set="' + v + '" aria-describedby="pb-graphics-note"')).join('') +
      '</div><p id="pb-graphics-note"></p>';
  }
  function graphicsText() {
    const d = display();
    if (d.setting === 'high') return 'High: the full look.';
    if (d.setting === 'low') return 'Low: the scenery stands still, for a smoother game. Every enemy, shot and warning is still drawn.';
    return 'Auto: ' + (d.quality === 'low' ? 'Low here' + (d.stepped ? ', because High was too slow.' : ', to suit this phone.') : 'High here.');
  }
  function graphicsReadout() {
    if (!$('pb-graphics-note')) return;
    for (const b of bar.querySelectorAll('[data-graphics-set]')) b.setAttribute('aria-pressed',String(b.dataset.graphicsSet===display().setting));
    $('pb-graphics-note').textContent = graphicsText();
  }
  display()?.onChange(() => graphicsReadout());
  // Music and Effects levels (0–1, steps of 0.05) live in the sound engine (ArcadeSound.mix, stored
  // apart from the master volume); without the engine the rows are not drawn.
  const mixer = () => { try { return window.ArcadeSound?.mix || null; } catch { return null; } };
  const mixLevel = key => { const v = Number(mixer()?.[key]); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; };
  // The readout follows changes made anywhere: the legacy #audio-controls row, another tab (the
  // storage event in story-audio.js) or the engine itself.
  try { window.ArcadeAudio?.onChange?.(() => audioReadout()); } catch { /* readout still follows clicks */ }
  try { mixer()?.onChange?.(() => audioReadout()); } catch { /* readout still follows clicks */ }
  function mixRow(key, label) {
    return '<div class="pb-volume pb-mix" role="group" aria-labelledby="pb-' + key + '-label"><span id="pb-' + key + '-label">' + label + '</span>' +
      button(key + '-down','−','aria-label="' + label + ' volume down" aria-describedby="pb-' + key + '"') +
      '<meter id="pb-' + key + '-meter" min="0" max="1" aria-label="' + label + ' volume"></meter><output id="pb-' + key + '" for="pb-' + key + '-meter"></output>' +
      button(key + '-up','+','aria-label="' + label + ' volume up" aria-describedby="pb-' + key + '"') + '</div>';
  }
  // Screen readers hear the new value after each press (the outputs alone change silently).
  const LABELS = {master:'Master volume', music:'Music', sfx:'Effects'};
  function announce(key) {
    const el = $('pb-announce');
    if (!el) return;
    const a = window.ArcadeAudio;
    let text;
    if (key === 'graphics') text = graphicsText();
    else if (key === 'mute') text = a.muted ? 'Audio muted' : 'Audio on, master volume ' + Math.round(a.volume * 100) + '%';
    else text = LABELS[key] + ' ' + Math.round((key === 'master' ? a.volume : mixLevel(key)) * 100) + '%' + (a.muted ? ', audio muted' : '');
    // The same text twice in a row is still announced: clear first, then set a moment later.
    el.textContent = '';
    clearTimeout(announce.timer);
    announce.timer = setTimeout(() => { el.textContent = text; }, 60);
  }
  function stepMix(action) {
    const mix = mixer(), key = action.split('-')[0];
    if (!mix) return;
    const next = Math.max(0, Math.min(1, Math.round((mixLevel(key) + (action.endsWith('-up') ? .05 : -.05)) * 20) / 20));
    try { if (key === 'music') mix.setMusic(next); else mix.setSfx(next); } catch { /* the engine keeps its own value */ }
  }
  function audioReadout() {
    if (!$('pb-level')) return;
    const a = window.ArcadeAudio;
    $('pb-meter').value = a.volume;
    $('pb-level').value = Math.round(a.volume * 100) + '%';
    $('pb-mute').textContent = a.muted ? 'Unmute audio' : 'Mute audio';
    $('pb-mute').setAttribute('aria-pressed', String(a.muted));
    const mix = mixer();
    if (!mix) return;
    for (const key of ['music','sfx']) {
      if (!$('pb-' + key)) continue;
      $('pb-' + key + '-meter').value = mixLevel(key);
      $('pb-' + key).value = Math.round(mixLevel(key) * 100) + '%';
    }
  }
  // The on-screen buttons describe themselves (touch.js) while they are what the player uses.
  function helpText() {
    const touch = window.ArcadeTouch;
    return touch?.prompts?.() && touch.help?.() ||
      'Move with the arrow keys or WASD. Jump twice to reach high platforms. Dash through marked openings and shield incoming attacks.';
  }
  /** `scroll` is where a menu that comes back was left. Another menu starts at its top. */
  function show(next, focus, scroll = 0) {
    const turned = next !== view;
    restore();
    view = next;
    if (!view) { delete curtain.dataset.barView; bar.replaceChildren(); return; }
    curtain.dataset.barView = view;
    let html = '';
    if (view === 'home') html = home();
    if (view === 'select') html = selector();
    if (view === 'pause') html = pauseCard();
    if (view === 'settings') html = settings();
    if (view === 'help') html = card('How to play','<div class="pb-detail"><p id="pb-help"></p>' +
      button('controls','View active bindings','data-menu="controls"') + '</div>' + button('back','Back'));
    bar.innerHTML = brand() + html;
    mount('hub-bar','hub');
    if (view === 'help') $('pb-help').textContent = helpText();
    if (story && (view === 'home' || view === 'select')) mount('attract','attract');
    if (!story && view === 'select') mount('trial-note','trial-note');
    if (view === 'select') {
      mount(story ? 'story-level-field' : stage.id,'stages');
      mount('start','launch'); mount('load-status','load');
      if (story) {
        mount('coop-choice','players'); mount('cleared-count','records');
        $('pb-fighter').onchange = e => [...document.querySelectorAll('#sproto-portraits [data-fighter]')].find(p => p.dataset.fighter===e.target.value)?.click();
      } else {
        for (const id of ['entry','pilot','seed','records']) mount(id,id);
      }
      refreshSelector();
    }
    if (view==='pause' || (view==='settings' && returnView==='pause')) {
      const context = document.createElement('p');
      context.className='pb-context'; context.textContent=digestStage(stage.selectedOptions[0]);
      bar.querySelector('.pb-heading').after(context);
    }
    if (view==='pause') mount(story ? 'start' : 'resume','resume');
    if (view==='pause' || view==='home') mount('feedback-open','feedback');
    if (view==='settings') { if (section==='Controls') { mount('dash-key','dash'); window.ArcadeTouch?.mountSettings?.($('pb-touch-settings')); } if (section==='Items') window.ArcadeItems.mount($('pb-items')); audioReadout(); graphicsReadout(); }
    // Not where the last one was scrolled to, or where the game's own focus had scrolled it.
    if (turned) curtain.scrollTop = scroll;
    const target = focus ? bar.querySelector(focus) : null;
    target?.focus({preventScroll:true});
    // The browser would scroll as far as it can to show a button that is only partly in view. Move only for one that is not.
    if (turned && target) {
      const box = target.getBoundingClientRect(), frame = curtain.getBoundingClientRect(), middle = (box.top + box.bottom) / 2;
      if (middle < frame.top || middle > frame.bottom) target.scrollIntoView({block:'nearest'});
    }
  }
  function back() {
    if (view==='settings' || view==='help') show(returnView,'[data-action="' + opener + '"]',returnScroll);
    else if (view==='pause') $(story ? 'start' : 'resume').click();
    else if (view==='select') {
      // A Back press during a decode must not launch that run later.
      if (story) refreshTitleReadiness(); else window.ArcadeApp.mainMenu();
      show('home','[data-action="' + (story?'story':'trials') + '"]');
    }
  }
  function pick(index) {
    if (!stage.options.length) return;
    stage.selectedIndex = (index + stage.length) % stage.length;
    stage.dispatchEvent(new Event('change',{bubbles:true}));
  }
  bar.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.index !== undefined) { pick(Number(b.dataset.index)); return; }
    switch (b.dataset.action) {
      case 'story': case 'trials':
        if ((b.dataset.action==='story')===story) show('select','[data-action="next"]');
        else location.assign(story ? 'index.html?menu=trials' : 'legacy.html');
        break;
      case 'prev': pick(stage.selectedIndex - 1); break;
      case 'next': pick(stage.selectedIndex + 1); break;
      case 'settings': case 'help': returnView=view; returnScroll=curtain.scrollTop; opener=b.dataset.action; section='Audio'; show(opener,'button'); break;
      case 'tab': section=b.dataset.tab; show('settings','[data-tab="' + section + '"]'); break;
      case 'quieter': case 'louder': window.ArcadeAudio.setVolume(window.ArcadeAudio.volume + (b.dataset.action==='louder' ? .05 : -.05)); audioReadout(); announce('master'); break;
      case 'graphics': display().set(b.dataset.graphicsSet); graphicsReadout(); announce('graphics'); break;
      case 'mute': window.ArcadeAudio.setMuted(!window.ArcadeAudio.muted); audioReadout(); announce('mute'); break;
      case 'music-down': case 'music-up': case 'sfx-down': case 'sfx-up': stepMix(b.dataset.action); audioReadout(); announce(b.dataset.action.split('-')[0]); break;
      case 'back': back(); break;
    }
  });
  const items = () => [...bar.querySelectorAll('button,select,input,a[href],[data-item]')].filter(el=>!el.disabled && el.getClientRects().length);
  const primary = () => view==='select' ? $('start') : view==='pause' ? $(story?'start':'resume') : items().find(el=>el.dataset.action);
  window.ArcadeBarMenu = {panel:()=>view && !curtain.hidden && !curtain.inert ? {items,primary,back,start:()=>primary()?.click()} : null};
  window.addEventListener('keydown', e => {
    if (e.code!=='Escape' || !view || curtain.hidden || curtain.inert || window.ArcadeMenus?.activePanel() || window.ArcadeControls?.capturing || window.ArcadeFeedback?.isOpen() || e.defaultPrevented) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) back();
  },true);
  stage.addEventListener('change',refreshSelector);
  new MutationObserver(refreshSelector).observe(stage,{childList:true,subtree:true,characterData:true});
  if (story) new MutationObserver(refreshSelector).observe($('sproto-portraits'),{childList:true,subtree:true,attributes:true,attributeFilter:['aria-pressed','disabled']});
  function sync() {
    const mode = curtain.hidden ? 'play' : curtain.dataset.mode || 'title';
    pauseButton.hidden = mode!=='play' || (story && typeof coopConfig!=='undefined' && coopConfig?.kind==='online');
    if (mode===previousMode) return;
    const first = previousMode === undefined;
    previousMode = mode;
    if (mode==='paused') { show('pause','[data-slot="resume"] button'); return; }
    if (mode==='title' || mode==='menu') {
      const direct = story ? query.get('menu')!=='home' : query.has('stage') || query.has('phase') || query.get('menu')==='trials';
      show(first && direct ? 'select' : 'home');
    } else show('');
  }
  new MutationObserver(sync).observe(curtain,{attributes:true,attributeFilter:['hidden','data-mode']});
  sync();
})();
