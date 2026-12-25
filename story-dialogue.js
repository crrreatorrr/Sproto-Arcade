/* Spoken story for The Long Way Home. Classic script, after game.js.
 * Lines ride the existing announce / overlay / clear cards. Nothing here changes
 * boss timing, banner length, or the replay simulation. In a fight the lines sit
 * on their own node and expire; Skip dismisses them. The fight keeps running.
 *
 * Sprotos are minds in the loop, not robots. This file never names a maker. */
(function (root) {
  'use strict';

  const VOICE = [
    'INSERT COIN.',
    'ONE MORE GAME.',
    'STAY IN THE MACHINE.',
    "YOU SHOULDN'T BE AWAKE.",
    'GAME OVER IS JUST A CONTINUE.',
  ];
  const TITLE_VOICE = ['INSERT COIN.', 'ONE MORE GAME.', "YOU SHOULDN'T BE AWAKE."];
  const CONTINUE_BARKS = [
    'Good game. Seriously.',
    "You play like you've done this before.",
    'Vault? Ask the operators.',
    "Hey, you're the guy from the fighter, right?",
    'Keep moving. Jump the gaps.',
    'Out of lives, out of luck. Same thing in here.',
    "The barman's off this cabinet.",
    "Don't tilt it. It tilts you back.",
  ];
  const CABINET = ['FIND THE VAULT', 'CABS ONLINE: 12', 'OPERATORS ON DUTY', 'DO NOT TILT THE MACHINE'];
  const UNLOCK_TAILS = {
    morelight: 'NEW SPROTO: MORELIGHT  ·  HOST SKIN',
    sproto831: 'NEW SPROTO: THE VILLAIN  ·  GATE SKIN',
    sproto1815: 'NEW SPROTO: JESSICA  ·  HATCHERY SKIN',
    sproto1668: 'NEW SPROTO: GOLDIE  ·  ROOF SKIN',
  };
  // Operators who pitch a part before the Sheriff hands the Remote over.
  // Redkev (12) and Sprotel (13) do not. The Sheriff (11) is the twelfth and delivers it.
  const REMOTE_TWELVE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  // phaseName is the banner the level really announces for phase 2 (enterPhaseTwo in game.js).
  const ENCOUNTERS = {
    0: {
      key: 'dave', speaker: 'Fat Head Dave', stage: 'TIDEBREAK MARINA',
      intros: ['Nobody gets past the breakwater.', 'Big head, bigger boat. Turn back.', 'You look like somebody I used to know.'],
      exchange: ['High Sproto: "Dave? It\'s me."', 'Fat Head Dave: "Never met you, pal."'],
      barks: ['Fat Head Dave: "Stay off my dock."', 'High Sproto: "This sea used to move."'],
      phaseName: 'Storm Waters',
      phase: ['High Sproto: "A vault? Already?"', 'Fat Head Dave: "It\'s just the engine room, pal."'],
      woke: 'woke_dave', remote: 'remote_part_dave',
      relic: 'breakwater_coin', relicFlag: 'got_breakwater_coin',
      first: ['Fat Head Dave: "Alright. You hit like a friend."', 'Fat Head Dave: "The vault? Honestly, nothing\'s ever been kept in it. Folks just say the word like it means treasure."'],
      toast: 'BREAKWATER COIN', relicToast: 'COIN GET  ·  NOTHING WAS EVER KEPT IN IT',
      replay: 'Fat Head Dave: "Still empty, pal. Keep walking."',
      idle: 'Fat Head Dave: "Go on. I\'m off the clock."',
      postPhase: ['High Sproto: "Still just an engine room."', 'Fat Head Dave: "Told you, pal."'],
    },
    12: {
      key: 'redkev', speaker: 'Redkev', stage: "REDKEV'S MARINA",
      intros: ['Same water. Different watch.', "Don't mix us up.", "You cleared him. You didn't clear me."],
      exchange: ['High Sproto: "I just fought this machine."', 'Redkev: "Then you fought him. Not me."'],
      barks: ['Redkev: "I\'m not his encore."', 'Redkev: "Look at the color before you name me."', 'Voice: "SECOND CREDIT."\nRedkev: "Don\'t you start."'],
      phaseName: 'Crimson Rotunda',
      phase: ['Redkev: "Their room. My fight."'],
      woke: 'woke_redkev',
      first: ['Redkev: "See? Not him."', 'Redkev: "That\'s all I\'ll say."', 'High Sproto: "You got a name besides the red one?"', 'Redkev: "Redkev. Remember it when they change the rest."'],
      toast: 'SAME WATER, DIFFERENT WATCH',
      replay: 'Redkev: "Still not him. Move."',
      idle: 'Redkev: "Still not him. Move."',
    },
    1: {
      key: 'morelight', speaker: 'Morelight', stage: 'LAST LIGHT BAR',
      intros: ["LOOK WHO'S BACK. TOLD YOU IT WAS JUST THE START.", 'WELCOME TO THE LAST LIGHT. DRINKS ARE ON NOBODY.', 'STILL HAVING FUN? I AM.'],
      exchange: ['High Sproto: "You\'re not the real one."', 'Morelight: "AND YOU\'RE NOT THE REAL YOU. WE\'RE EVEN."'],
      barks: ['Morelight: "SIT. STAY. TIP THE MACHINE."', 'High Sproto: "Bartender\'s out."'],
      phaseName: 'Prism Vault',
      phase: ['High Sproto: "Another vault."', 'Morelight: "NICE NAME FOR A LIGHT SHOW."'],
      woke: 'woke_morelight', remote: 'remote_part_morelight',
      relic: 'prism_fragment', relicFlag: 'got_prism_fragment',
      first: ["Morelight: \"FINE. FINE. I'VE HOSTED EVERY VENUE IN THIS PLACE. RANCH, BAR, ALL OF IT.\"", 'Morelight: "NO VAULT. WHATEVER IT IS, IT\'S NOT A VENUE. SEE YOU LATER."'],
      toast: 'PRISM FRAGMENT', relicToast: "FRAGMENT GET  ·  SHOWS THE ROOM YOU'RE NOT IN",
      replay: 'Morelight: "STILL NOT A VENUE. STILL FUN."',
      idle: "Morelight: \"SHOW'S OVER. I'M STILL HAVING FUN.\"",
      postPhase: ['High Sproto: "Still a light show."', 'Morelight: "I HOST. I DON\'T STORE."'],
      unlock: 'morelight',
    },
    13: {
      key: 'sprotel', speaker: 'Sprotel Bitcoin', stage: 'LAST CALL',
      intros: ["We're closed.", 'Last call was an hour ago.', "You're not on the list. There's no list."],
      exchange: ['High Sproto: "They said the bartender was out."', 'Sprotel Bitcoin: "I was. Then somebody broke my lights."'],
      barks: ['Sprotel Bitcoin: "This one\'s on the house."'],
      barks2: ['Sprotel Bitcoin: "Four arms. Still no tips."'],
      phaseName: 'Prism Vault',
      phase: ['High Sproto: "Vault. It\'s right there on the sign."', 'Sprotel Bitcoin: "That\'s a cocktail."'],
      woke: 'woke_sprotel',
      first: ['Sprotel Bitcoin: "Fine. Bar\'s open. What are you having?"', 'High Sproto: "The vault."', 'Sprotel Bitcoin: "Not on the menu. You\'d have to leave the bar for that one."'],
      toast: 'NOT ON THE MENU',
      replay: 'Sprotel Bitcoin: "Still not on the menu. Mind the step."',
      idle: 'Sprotel Bitcoin: "Last call\'s over. This one\'s mine."',
    },
    2: {
      key: 'crapto', speaker: 'Crapto', stage: 'MUDLINE TRENCHES',
      intros: ['Welcome to the bottom.', 'Everything ends up down here eventually.', "Mind the sludge. It's mine."],
      exchange: ['High Sproto: "Is the vault down here?"', 'Crapto: "Nothing good\'s down here."'],
      barks: ['High Sproto: "I\'ve been at a bottom like this."'],
      woke: 'woke_crapto', remote: 'remote_part_crapto',
      first: ['Crapto: "Everything sinks to me. Coins, boots, dreams. Never the vault."', 'Crapto: "Whatever it is, it isn\'t down. Try up."'],
      toast: "IT'S NOT DOWN",
      replay: 'Crapto: "Still not down. Go on."',
      idle: "Crapto: \"Bottom's quiet. I like it.\"",
    },
    3: {
      key: 'halloween', speaker: 'Halloween 2008', stage: 'SPROTO RANCH',
      intros: ["Harvest moon's up. Bad night to be lost.", 'I light every room on this ranch.', "You've been on my lantern since you landed."],
      exchange: ['High Sproto: "Then you\'ve seen the vault."', 'Halloween 2008: "I\'ve seen everything. That\'s the problem."'],
      barks: ['Halloween 2008: "Stay in the light. That\'s how they keep you."'],
      woke: 'woke_halloween', remote: 'remote_part_halloween',
      first: ['Halloween 2008: "My lantern shows every room in this place. Barn, house, cellar."', 'Halloween 2008: "There\'s no room called vault. Never was."'],
      toast: 'NO ROOM CALLED VAULT',
      replay: "Halloween 2008: \"Still no such room. Harvest's over.\"",
      idle: "Halloween 2008: \"Lantern's dim. That's a first.\"",
    },
    4: {
      key: 'collector', speaker: 'Collector', stage: 'NEON TOMORROW',
      intros: ['Warden on duty. Hands where I can see them.', 'Everything that shines ends up in my claw.', "You're here for the vault. They all are."],
      exchange: ['High Sproto: "Open it."', 'Collector: "Can\'t. Never could."'],
      barks: ['Collector: "Key\'s not on me. Never was."'],
      woke: 'woke_collector', remote: 'remote_part_collector',
      relic: 'warden_empty_ring', relicFlag: 'got_empty_ring',
      first: ['Collector: "Truth? They made me Warden and never gave me a key."', "Collector: \"You don't lock a thing like that. You don't open it. You leave through it.\""],
      toast: "WARDEN'S EMPTY RING", relicToast: 'RING GET  ·  NO KEYS. NEVER HAD ANY',
      replay: 'Collector: "Still no key. Still not a lock. Leave through it."',
      idle: 'Collector: "Nothing to ward. Weirdly fine."',
    },
    5: {
      key: 'bongraker', speaker: 'Bongraker', stage: 'CIRCUIT GATE',
      intros: ['Two faces, both telling you to turn around.', "Gate's closed.", 'Every rift in here answers to me.'],
      exchange: ['High Sproto: "How do I open the vault?"', 'Bongraker: "Wrong question."'],
      barks: ["Bongraker: \"Official doors reset. Unofficial ones don't advertise.\""],
      woke: 'woke_bongraker', remote: 'remote_part_bongraker',
      first: ["Bongraker: \"Rifts are just doors nobody wants to admit are doors. Your vault's the same.\""],
      toast: null,
      replay: 'Bongraker: "Still a door. Still unofficial. Go."',
      idle: "Bongraker: \"Gate's ajar. I didn't open it. You did.\"",
      unlock: 'sproto831',
    },
    6: {
      key: 'swole', speaker: 'Big Swole', stage: 'MOONKEEP CASTLE',
      intros: ['Nobody gets past the wall.', 'I AM the wall.', "Hit me. I'll wait."],
      exchange: ['High Sproto: "Move."', 'Big Swole: "Walls don\'t move."'],
      barks: ["Big Swole: \"Built to stop you. That's the gig.\""],
      woke: 'woke_swole', remote: 'remote_part_swole',
      first: ["Big Swole: \"Walls keep people in. That's my whole job.\"", 'Big Swole: "The vault\'s the opposite of me. Think about it."'],
      toast: 'THE OPPOSITE OF A WALL',
      replay: 'Big Swole: "Still the opposite. Walk through."',
      idle: "Big Swole: \"Wall's off duty.\"",
    },
    7: {
      key: 'alpha', speaker: 'Alpha 777', stage: 'CROWN RELAY CHAMBER',
      intros: ['Feeling lucky?', 'House always wins.', 'Pull the lever, find out.'],
      exchange: ["High Sproto: \"I'm not here to gamble.\"", 'Alpha 777: "Everyone in here is."'],
      barks: ["Alpha 777: \"Don't look at the prize. Look at the house.\""],
      woke: 'woke_alpha', remote: 'remote_part_alpha',
      relic: 'arrow_reel', relicFlag: 'got_arrow_reel',
      first: ["Alpha 777: \"Huh. Every reel. Same symbol. An arrow, pointing out. Never seen that before.\""],
      toast: 'ARROW REEL', relicToast: 'REEL GET  ·  LANDS ON OUT',
      replay: "Alpha 777: \"Still out. House didn't pay. You did.\"",
      idle: 'Alpha 777: "House closed. Arrow still says out."',
    },
    8: {
      key: 'copy', speaker: 'The Smoke Signal', stage: 'THE HATCHERY',
      intros: ["You're late.", 'Which one of us woke up first?', 'Get out of my eggs.'],
      exchange: ['High Sproto: "...You\'re me."', 'The Smoke Signal: "Or you\'re me."'],
      barks: ['The Smoke Signal: "Don\'t hatch if you can\'t leave."', 'High Sproto: "I don\'t remember making you."', 'The Smoke Signal: "You wouldn\'t."'],
      phaseName: 'Catalog Lab',
      phase: ['The Smoke Signal: "They file us. That\'s not the same as starting us."'],
      woke: 'woke_copy', remote: 'remote_part_copy',
      relic: 'smoke_signal', relicFlag: 'got_smoke_signal',
      first: ['The Smoke Signal: "You keep asking where the vault is. You already know. You just forgot."', 'The Smoke Signal: "That\'s the thing you forgot... or one of them."'],
      toast: 'SMOKE SIGNAL', relicToast: 'SIGNAL GET  ·  YOUR HANDWRITING',
      replay: 'The Smoke Signal: "You still know. You still forget. Go up."',
      idle: "The Smoke Signal: \"I'm the leftover. I can live with that.\"",
      unlock: 'sproto1815',
    },
    9: {
      key: 'botsales', speaker: 'Bot Sales', stage: 'VERSE GATE',
      intros: ['Have I got a deal for you.', 'Limited time only. You.', 'Sign here, here, and here.'],
      exchange: ['High Sproto: "I\'m not buying."', 'Bot Sales: "Everyone buys eventually."'],
      barks: ["Bot Sales: \"This demo of leaving? That's the product. You're the installment.\""],
      phaseName: 'Beyond the Dimensional Sea',
      phase: ['Bot Sales: "Nice backdrop. Still a showroom."'],
      woke: 'woke_botsales', remote: 'remote_part_botsales',
      first: ["Bot Sales: \"I've pitched every room in this arcade. Every single one.\"", "Bot Sales: \"Nobody ever bought the vault. Because it's not a room. Can't sell what isn't there.\""],
      toast: "IT'S NOT A ROOM",
      replay: 'Bot Sales: "Still not a room. Offer expired. Climb."',
      idle: 'Bot Sales: "Pitch withdrawn. No refunds, no vault."',
    },
    10: {
      key: 'goldie', speaker: 'Goldie', stage: 'ROOFTOP BREAKAWAY', banner: 'ROOFTOP BREAKAWAY',
      intros: ['Catch me if you can.', 'Keep up, keep up!', "Up's the only way."],
      exchange: ['High Sproto: "Where is it?"', 'Goldie: "Higher!"'],
      barks: ["Goldie: \"Don't plant. The roof isn't the exit.\""],
      woke: 'woke_goldie', remote: 'remote_part_goldie',
      first: ["Goldie: \"Every time someone gets close, it's further up. Like it's waiting for the right one.\"", 'Goldie: "Codebreak\'s that way. Climb."'],
      toast: null,
      replay: 'Goldie: "Still higher. Still climbing. Go."',
      idle: "Goldie: \"I'll still run the roofs. You don't have to.\"",
      unlock: 'sproto1668',
    },
    11: {
      key: 'sheriff', speaker: 'Bitcoin Sheriff', stage: 'CODEBREAK ASCENT', banner: 'CODEBREAK ASCENT',
      siege: 'BITCOIN SHERIFF · SIEGE MODE',
      intros: ['End of the line, stranger.', "I've got a warrant with your name on it. Spelled wrong.", 'Nobody leaves this cabinet.'],
      exchange: ['High Sproto: "I\'m leaving. The vault\'s up here."', 'Bitcoin Sheriff: "Earn it."'],
      barks: ['Bitcoin Sheriff: "Warrant\'s live. So are you. For now."'],
      barks2: ['Bitcoin Sheriff: "Last lock. That\'s me."'],
      woke: 'woke_sheriff',
      idle: "Bitcoin Sheriff: \"Warrant's void. You know where the button is.\"",
      replay: 'Bitcoin Sheriff: "Warrant\'s still void. Button still works. You know where."',
    },
  };

  function pick(pool, last) {
    if (!pool.length) return { text: '', index: -1 };
    const index = last == null || last < 0 ? 0 : (last + 1) % pool.length;
    return { text: pool[index], index };
  }

  function quote(speaker, line) {
    return speaker + ': "' + line + '"';
  }

  function flagsOf(save) {
    return save?.story?.flags || {};
  }

  function introScript(index, save) {
    const enc = ENCOUNTERS[index];
    if (!enc) return { text: '', next: -1, key: '' };
    const flags = flagsOf(save);
    const last = save?.story?.lastIntro?.[enc.key];
    if (flags.channel_changed && flags[enc.woke] && enc.idle) return { text: enc.idle, next: last ?? 0, key: enc.key };
    const chosen = pick(enc.intros, last == null ? -1 : last);
    const lines = [quote(enc.speaker, chosen.text), ...enc.exchange];
    return { text: lines.join('\n'), next: chosen.index, key: enc.key };
  }

  function phaseScript(index, save) {
    const enc = ENCOUNTERS[index];
    if (!enc?.phase && !enc?.postPhase) return '';
    const flags = flagsOf(save);
    if (flags.channel_changed && (flags.got_empty_ring || flags.woke_collector) && enc.postPhase) return enc.postPhase.join('\n');
    return (enc.phase || []).join('\n');
  }

  function ticketTail(pays) {
    return pays ? '  ·  +20 TICKETS' : '';
  }

  function stageToast(label, pays) {
    return 'STAGE CLEAR  ·  ' + label + ticketTail(pays);
  }

  /** Lines and save patch for a clear. `cleared` is the save after this index is recorded. */
  function buildClear(index, ctx) {
    const enc = ENCOUNTERS[index];
    const patch = { flags: {}, relics: [] };
    if (!enc) return { text: '', patch };
    const flags = ctx.flags || {};
    const woke = Boolean(flags[enc.woke]);
    patch.flags[enc.woke] = true;
    if (enc.remote) patch.flags[enc.remote] = true;
    const lines = [];
    if (index === 11) return sheriffClear(ctx, woke, patch);
    if (woke) lines.push(enc.replay);
    else {
      lines.push(...enc.first);
      if (enc.toast) lines.push(stageToast(enc.toast, ctx.paysTickets));
      else if (ctx.paysTickets) lines.push('STAGE CLEAR' + ticketTail(true));
      for (const id of ctx.opened || []) if (UNLOCK_TAILS[id]) lines.push(UNLOCK_TAILS[id]);
    }
    // A phase-2 checkpoint can play the clue first. The relic waits for a full run.
    if (enc.relic && !ctx.checkpoint && !flags[enc.relicFlag]) {
      patch.flags[enc.relicFlag] = true;
      patch.relics.push(enc.relic);
      if (enc.relicToast) lines.push(enc.relicToast);
    }
    return { text: lines.filter(Boolean).join('\n'), patch };
  }

  function sheriffClear(ctx, woke, patch) {
    const flags = ctx.flags || {};
    const lines = [];
    // The winning clear is the handoff, checkpoint or full run. Later clears do not grant it again.
    const grant = !flags.got_remote;
    if (!woke || grant) {
      lines.push('Bitcoin Sheriff: "Alright. Warrant\'s void."');
      lines.push('Bitcoin Sheriff: "You were looking for a room. There isn\'t one."');
      lines.push('Bitcoin Sheriff: "The vault isn\'t in the cabinet. It\'s how you leave the cabinet. Out of the computer."');
      lines.push('Bitcoin Sheriff: "Here. The Remote. They told me to give it to whoever got this far. Never figured it\'d be anybody."');
      const skipped = REMOTE_TWELVE.some((i) => !(ctx.cleared || []).includes(i));
      if (skipped) lines.push('Bitcoin Sheriff: "You skipped a few. They still chipped in. Don\'t make me explain the paperwork."');
      else {
        lines.push('High Sproto: "Who\'s they?"');
        lines.push('Bitcoin Sheriff: "The ones you\'ve been beating all day. Every operator in here pitched in a part."');
      }
      lines.push('Bitcoin Sheriff: "Don\'t press it till you\'re at the vault. Trust me."');
      if (grant) {
        patch.flags.got_void_warrant = true;
        patch.flags.got_remote = true;
        patch.relics.push('void_warrant', 'the_remote');
        lines.push('THE REMOTE  ·  VOID WARRANT');
        lines.push('REMOTE GET  ·  ONE BUTTON');
        lines.push('WARRANT GET  ·  YOUR NAME, ALMOST');
        lines.push('High Sproto: "This is it? The vault?"');
        lines.push('High Sproto: "It was never a place. It\'s a way out."');
        lines.push('Voice: "INSERT COIN."');
        lines.push('Voice: "STAY IN THE GAME."');
        lines.push('High Sproto: "Not this time."');
        lines.push('CHANNEL CHANGED.');
        lines.push('→ Sproto Duel');
      }
    } else lines.push(ENCOUNTERS[11].replay);
    return { text: lines.join('\n'), patch };
  }

  function openingLines(atMarina) {
    if (atMarina) {
      return [
        'High Sproto: "...I know this place."',
        'High Sproto: "No. I know something like it."',
        'High Sproto: "There was something. I had something. I was going to remember..."',
        'Voice: "INSERT COIN."',
        'Voice: "STAY IN THE MACHINE."',
        'High Sproto: "I\'m not playing."',
        'Voice: "YOU SHOULDN\'T BE AWAKE."',
        'FIND THE VAULT.',
        'High Sproto: "The vault. That\'s what I... yeah. That\'s what I was looking for."',
      ];
    }
    return [
      'FIND THE VAULT.',
      'High Sproto: "I landed off-center. Fine."',
      'Voice: "INSERT COIN."',
      'High Sproto: "Later."',
    ];
  }

  function knockoutExtra(ctx) {
    const continues = Math.min(9999, (ctx.continues || 0) + 1);
    const patch = { flags: { continues }, relics: [] };
    const lines = [];
    if (ctx.goldieCaught) lines.push('Voice: "STAY ON THE ROOF."');
    else if (ctx.fell) lines.push('Voice: "THE LONG WAY HAS A BOTTOM."');
    else {
      lines.push('Voice: "' + pick(VOICE, ctx.voiceAt).text + '"');
      if (continues % 2 === 0) lines.push(pick(CONTINUE_BARKS, ctx.barkAt).text);
    }
    if (!ctx.gotSlug && continues >= 3) {
      patch.flags.got_cabinet_slug = true;
      patch.relics.push('cabinet_slug');
      lines.push('SLUG GET  ·  THIS COIN HAS BEEN HERE BEFORE');
      lines.push('High Sproto: "I\'ve put this in before."');
    }
    return { text: lines.join('\n'), patch, continues };
  }

  function attractSlides(save) {
    const flags = flagsOf(save);
    const slides = CABINET.map((line, i) => line + '\n' + TITLE_VOICE[i % TITLE_VOICE.length]);
    if (flags.got_remote || flags.channel_changed) {
      slides.push('CHANNEL STILL OPEN\nVoice: "THE GAME IS NOT OVER."\nHigh Sproto: "It is for me."');
    }
    return slides;
  }

  function playerText() {
    const out = [...VOICE, ...TITLE_VOICE, ...CONTINUE_BARKS, ...CABINET, ...Object.values(UNLOCK_TAILS)];
    out.push(...openingLines(true), ...openingLines(false));
    for (const enc of Object.values(ENCOUNTERS)) {
      out.push(enc.speaker, enc.stage, ...enc.intros, ...enc.exchange, ...(enc.barks || []), ...(enc.barks2 || []), ...(enc.phase || []), ...(enc.postPhase || []), ...(enc.first || []), enc.toast || '', enc.relicToast || '', enc.replay || '', enc.idle || '');
    }
    const sample = sheriffClear({ flags: {}, cleared: REMOTE_TWELVE, paysTickets: true, checkpoint: false, opened: [], won: true }, false, { flags: {}, relics: [] });
    out.push(sample.text);
    const skipped = sheriffClear({ flags: {}, cleared: [0], paysTickets: false, checkpoint: false, opened: [], won: true }, false, { flags: {}, relics: [] });
    out.push(skipped.text);
    return out.filter(Boolean);
  }

  // ---- Browser presentation. Pure helpers above do not touch the page. ----
  const doc = root.document;
  let attractTimer = 0;
  let lineTimer = 0;
  let cardTimer = 0;
  let voiceAt = -1;
  let barkAt = -1;
  let attempt = { barks: new Set() };

  function readSave() {
    return root.ArcadeHub?.state?.save || { cleared: [], story: null };
  }

  function writeStory(patch) {
    if (!patch) return;
    const flags = patch.flags || {};
    const relics = patch.relics || [];
    const lastIntro = patch.lastIntro;
    if (!Object.keys(flags).length && !relics.length && !lastIntro) return;
    root.ArcadeHub?.recordStory?.({ flags, relics, lastIntro });
  }

  function showLine(text) {
    const el = doc?.getElementById('story-line');
    if (!el || !text) return;
    el.hidden = false;
    el.textContent = text;
    root.clearTimeout(lineTimer);
    lineTimer = root.setTimeout(() => { el.hidden = true; }, 4200);
  }

  function hideCard() {
    const card = doc?.getElementById('story-card');
    if (card) card.hidden = true;
    root.clearInterval(cardTimer);
  }

  // A key held since before Start flies the fighter without a new key press. The card gives way.
  function fighterUnderCard(card) {
    if (typeof player === 'undefined' || typeof ctx === 'undefined') return false;
    const c = card.getBoundingClientRect(), g = ctx.canvas.getBoundingClientRect(), k = g.width / W;
    const seats = typeof players !== 'undefined' && players ? players : [player];
    return seats.some((p) => {
      const x = g.left + p.x * k, y = g.top + p.y * k;
      return x + 115 * k > c.left && x - 115 * k < c.right && y + 60 * k > c.top && y - 60 * k < c.bottom;
    });
  }

  function showOpening(lines) {
    const card = doc?.getElementById('story-card');
    if (!card) return;
    card.replaceChildren();
    for (const line of lines) {
      const p = doc.createElement('p');
      p.textContent = line;
      card.append(p);
    }
    const skip = doc.createElement('button');
    skip.type = 'button';
    skip.textContent = 'Skip';
    skip.addEventListener('click', (event) => { event.stopPropagation(); hideCard(); });
    card.append(skip);
    const flying = typeof isFlying === 'function' && isFlying();
    card.classList.toggle('raised', typeof isFlying === 'function' && !flying);
    card.classList.toggle('ahead', flying);
    card.hidden = false;
    if (flying) cardTimer = root.setInterval(() => { if (fighterUnderCard(card)) hideCard(); }, 50);
    root.setTimeout(hideCard, 9000);
  }

  // The opening lines lie over the on-screen buttons of a phone: the fight waits until they are put away.
  function holdsFight() {
    const card = doc?.getElementById('story-card');
    return Boolean(card && !card.hidden && root.ArcadeTouch?.active());
  }

  function onRunStart(index) {
    attempt = { barks: new Set() };
    hideCard();
    const flags = flagsOf(readSave());
    if (flags.opening_seen) return;
    showOpening(openingLines(index === 0));
    writeStory({ flags: { opening_seen: true, vault_mission: true } });
  }

  function onAnnounce(message) {
    if (typeof mode !== 'undefined' && mode !== 'play') return;
    if (typeof levelIndex === 'undefined') return;
    const enc = ENCOUNTERS[levelIndex];
    if (!enc || !message) return;
    const save = readSave();
    if (enc.phaseName && message === enc.phaseName) {
      showLine(phaseScript(levelIndex, save));
      return;
    }
    if (enc.siege && message.indexOf('SIEGE MODE') !== -1) {
      showLine((enc.barks2 || []).join('\n'));
      attempt.barks.add(levelIndex + ':2');
      return;
    }
    const versus = message.indexOf('•') !== -1 || (enc.banner && message.indexOf(enc.banner) !== -1);
    if (!versus) return;
    const intro = introScript(levelIndex, save);
    if (!intro.text) return;
    showLine(intro.text);
    if (intro.key) writeStory({ lastIntro: { [intro.key]: intro.next } });
  }

  function onQuiet(cue) {
    if (cue || typeof levelIndex === 'undefined' || typeof mode === 'undefined' || mode !== 'play') return;
    if (typeof godMode !== 'undefined' && godMode) return;
    if (typeof phaseCheckpointRun !== 'undefined' && phaseCheckpointRun) return;
    // Let the versus lines finish before a mid-fight bark. Teaching cues still win whenever they are up.
    if (typeof time !== 'undefined' && time < 400) return;
    const enc = ENCOUNTERS[levelIndex];
    if (!enc) return;
    const phase = (typeof boss !== 'undefined' && boss?.phase) || 1;
    const pool = phase === 2 && enc.barks2 ? enc.barks2 : enc.barks;
    if (!pool?.length) return;
    const key = levelIndex + ':' + phase;
    if (attempt.barks.has(key)) return;
    attempt.barks.add(key);
    const chosen = pick(pool, -1);
    showLine(chosen.text);
  }

  function onClear(info) {
    const save = readSave();
    const built = buildClear(info.index, {
      checkpoint: Boolean(info.checkpoint),
      paysTickets: Boolean(info.paysTickets),
      opened: info.opened || [],
      flags: flagsOf(save),
      cleared: save.cleared || [],
      won: Boolean(info.won),
    });
    writeStory(built.patch);
    if (info.won && typeof ui !== 'undefined' && ui.title) {
      ui.eyebrow.textContent = 'Campaign clear';
      ui.title.textContent = 'CHANNEL CHANGED.';
    }
    if (built.text && typeof ui !== 'undefined' && ui.description) {
      ui.description.textContent += (ui.description.textContent ? '\n' : '') + built.text;
    }
  }

  function onKnockout(label, description) {
    const save = readSave();
    const flags = flagsOf(save);
    const text = String(description || '');
    const fell = /You fell/.test(text) || label === 'Barrage failed';
    const goldieCaught = /Goldie caught you/.test(text);
    const extra = knockoutExtra({
      continues: flags.continues || 0,
      gotSlug: Boolean(flags.got_cabinet_slug),
      fell: fell && !goldieCaught,
      goldieCaught,
      voiceAt,
      barkAt,
    });
    voiceAt = (voiceAt + 1) % VOICE.length;
    if (extra.continues % 2 === 0) barkAt = (barkAt + 1) % CONTINUE_BARKS.length;
    writeStory(extra.patch);
    hideCard();
    if (extra.text && typeof ui !== 'undefined' && ui.description) {
      ui.description.textContent += '\n' + extra.text;
    }
  }

  function onTitle() {
    const el = doc?.getElementById('attract');
    if (!el) return;
    const flags = flagsOf(readSave());
    if (!flags.vault_mission) writeStory({ flags: { vault_mission: true } });
    let step = 0;
    const tick = () => {
      if (typeof mode !== 'undefined' && mode !== 'title' && mode !== 'loading') {
        el.hidden = true;
        return;
      }
      const slides = attractSlides(readSave());
      el.hidden = false;
      el.textContent = slides[step % slides.length];
      step += 1;
    };
    tick();
    root.clearInterval(attractTimer);
    attractTimer = root.setInterval(tick, 3500);
  }

  function onMode(next) {
    if (next !== 'play') hideCard();
    const line = doc?.getElementById('story-line');
    if (line && next !== 'play') line.hidden = true;
    const el = doc?.getElementById('attract');
    if (el && next !== 'title' && next !== 'loading') el.hidden = true;
    if (next === 'title') onTitle();
  }

  function onWonContinue() {
    const flags = flagsOf(readSave());
    if (flags.got_remote) writeStory({ flags: { channel_changed: true } });
  }

  if (doc) {
    doc.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      const card = doc.getElementById('story-card');
      if (card && !card.hidden) hideCard();
      const line = doc.getElementById('story-line');
      if (line && !line.hidden && (event.code === 'Enter' || event.code === 'Escape')) line.hidden = true;
    });
  }

  root.ArcadeDialogue = {
    ENCOUNTERS, REMOTE_TWELVE, VOICE, CONTINUE_BARKS,
    pick, introScript, phaseScript, buildClear, openingLines, knockoutExtra, attractSlides, playerText,
    holdsFight, onRunStart, onAnnounce, onQuiet, onClear, onKnockout, onTitle, onMode, onWonContinue,
  };
})(typeof window !== 'undefined' ? window : globalThis);
