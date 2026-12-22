/* Story dialogue (story-dialogue.js): lines, flags, relics. Node only. No page, no fight. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root, 'story-dialogue.js'), 'utf8'), ctx);
const D = ctx.ArcadeDialogue;
const plain = (v) => JSON.parse(JSON.stringify(v));
const save = (flags, cleared = []) => ({ cleared, story: { flags } });

const banned = /\begregore\b|\bmaker\b|\brobots?\b|find me|he is there|the printer/i;
for (const line of D.playerText()) {
  assert.doesNotMatch(line, banned, line);
}

const marina = D.openingLines(true).join('\n');
assert.match(marina, /I know this place/);
assert.match(marina, /FIND THE VAULT/);
assert.match(marina, /YOU SHOULDN'T BE AWAKE/);
const side = D.openingLines(false).join('\n');
assert.match(side, /off-center/);
assert.ok(side.length < marina.length);

const dave = D.buildClear(0, { flags: {}, cleared: [0], paysTickets: true, checkpoint: false, opened: [] });
assert.match(dave.text, /nothing's ever been kept in it/);
assert.match(dave.text, /COIN GET/);
assert.match(dave.text, /\+20 TICKETS/);
assert.equal(dave.patch.flags.woke_dave, true);
assert.equal(dave.patch.flags.remote_part_dave, true);
assert.deepEqual(plain(dave.patch.relics), ['breakwater_coin']);

const daveRetry = D.buildClear(0, { flags: { woke_dave: true, got_breakwater_coin: true }, cleared: [0], paysTickets: true, checkpoint: false, opened: [] });
assert.match(daveRetry.text, /Still empty, pal/);
assert.equal(daveRetry.patch.relics.length, 0);
assert.doesNotMatch(daveRetry.text, /COIN GET/);

const daveCheckpoint = D.buildClear(0, { flags: {}, cleared: [0], paysTickets: false, checkpoint: true, opened: [] });
assert.match(daveCheckpoint.text, /nothing's ever been kept in it/);
assert.equal(daveCheckpoint.patch.flags.remote_part_dave, true);
assert.deepEqual(plain(daveCheckpoint.patch.relics), [], 'the coin waits for a full run');
const daveAfter = D.buildClear(0, { flags: daveCheckpoint.patch.flags, cleared: [0], paysTickets: true, checkpoint: false, opened: [] });
assert.deepEqual(plain(daveAfter.patch.relics), ['breakwater_coin'], 'the full run still grants the coin');

const redkev = D.buildClear(12, { flags: {}, cleared: [0, 12], paysTickets: false, checkpoint: false, opened: [] });
assert.match(redkev.text, /Not him/);
assert.match(redkev.text, /Remember it when they change the rest/);
assert.equal(redkev.patch.flags.woke_redkev, true);
assert.equal(redkev.patch.flags.remote_part_redkev, undefined);
assert.equal(redkev.patch.relics.length, 0);
assert.doesNotMatch(redkev.text, /VAULT CLUE|REMOTE|COIN GET|nothing's ever been kept/i);
const redkevAgain = D.buildClear(12, { flags: { woke_redkev: true }, cleared: [12], paysTickets: false, checkpoint: false, opened: [] });
assert.equal(redkevAgain.text, 'Redkev: "Still not him. Move."');

// S-06: every campaign level speaks. Sprotel, like Redkev, holds no part of the Remote and no Relic.
const levelCount = 14;
assert.deepEqual(Object.keys(D.ENCOUNTERS).map(Number).sort((a, b) => a - b), Array.from({ length: levelCount }, (_, i) => i));
for (const [index, enc] of Object.entries(D.ENCOUNTERS)) {
  assert.ok(enc.intros.length >= 3 && enc.exchange.length === 2 && enc.barks.length && enc.idle && enc.replay, enc.speaker);
  assert.ok(D.introScript(Number(index), { story: {} }).text.startsWith(enc.speaker + ': "'), enc.speaker);
}
const sprotel = D.buildClear(13, { flags: {}, cleared: [1, 13], paysTickets: true, checkpoint: false, opened: [] });
assert.match(sprotel.text, /leave the bar/);
assert.match(sprotel.text, /STAGE CLEAR  ·  NOT ON THE MENU  ·  \+20 TICKETS/);
assert.deepEqual(plain(sprotel.patch), { flags: { woke_sprotel: true }, relics: [] });
assert.equal(D.buildClear(13, { flags: { woke_sprotel: true }, cleared: [13], paysTickets: false, checkpoint: false, opened: [] }).text, D.ENCOUNTERS[13].replay);
assert.match(D.phaseScript(13, { story: {} }), /That's a cocktail/);
assert.match(D.introScript(13, save({ channel_changed: true, woke_sprotel: true })).text, /Last call's over/);
// The save keeps what the lines write; an unknown flag or intro key would be dropped.
vm.runInContext(fs.readFileSync(path.join(root, 'story-progress.js'), 'utf8'), ctx);
for (const enc of Object.values(D.ENCOUNTERS)) {
  const kept = ctx.ArcadeProgress.recordStory(ctx.ArcadeProgress.empty(), { flags: { [enc.woke]: true }, lastIntro: { [enc.key]: 1 } }, 1).story;
  assert.deepEqual(plain(kept), { flags: { [enc.woke]: true }, lastIntro: { [enc.key]: 1 } }, enc.speaker);
}

const more = D.buildClear(1, { flags: {}, cleared: [1], paysTickets: false, checkpoint: false, opened: ['morelight'] });
assert.match(more.text, /NOT A VENUE/);
assert.match(more.text, /FRAGMENT GET/);
assert.match(more.text, /HOST SKIN/);
assert.deepEqual(plain(more.patch.relics), ['prism_fragment']);

const copy = D.buildClear(8, { flags: {}, cleared: [8], paysTickets: false, checkpoint: false, opened: ['sproto1815'] });
assert.match(copy.text, /You already know/);
assert.match(copy.text, /YOUR HANDWRITING/);
assert.equal(copy.patch.flags.woke_copy, true);
assert.equal(copy.patch.flags.remote_part_copy, true);

const twelve = D.REMOTE_TWELVE;
const sheriff = D.buildClear(11, { flags: {}, cleared: [...twelve, 11], paysTickets: false, checkpoint: false, opened: [], won: true });
assert.match(sheriff.text, /Out of the computer/);
assert.match(sheriff.text, /Every operator in here pitched in a part/);
assert.match(sheriff.text, /CHANNEL CHANGED/);
assert.match(sheriff.text, /Sproto Duel/);
assert.doesNotMatch(sheriff.text, /Redkev/);
assert.equal(sheriff.patch.flags.got_remote, true);
assert.equal(sheriff.patch.flags.got_void_warrant, true);
assert.deepEqual(plain(sheriff.patch.relics), ['void_warrant', 'the_remote']);
assert.equal(sheriff.patch.flags.remote_part_redkev, undefined);

const skipped = D.buildClear(11, { flags: {}, cleared: [11], paysTickets: false, checkpoint: true, opened: [], won: true });
assert.match(skipped.text, /You skipped a few/);
assert.doesNotMatch(skipped.text, /Who's they/);
assert.equal(skipped.patch.flags.got_remote, true, 'the winning clear hands over the Remote either way');

const again = D.buildClear(11, { flags: { woke_sheriff: true, got_remote: true, got_void_warrant: true }, cleared: [...twelve, 11], paysTickets: false, checkpoint: false, opened: [], won: true });
assert.match(again.text, /Button still works/);
assert.equal(again.patch.relics.length, 0);
assert.doesNotMatch(again.text, /That's all, Sproto/);

const intro = D.introScript(0, { story: {} });
assert.match(intro.text, /Fat Head Dave: "/);
assert.match(intro.text, /Never met you, pal/);
const nextIntro = D.introScript(0, { story: { lastIntro: { dave: intro.next } } });
assert.notEqual(nextIntro.text.split('\n')[0], intro.text.split('\n')[0], 'the next visit does not repeat the intro');
const idle = D.introScript(0, save({ channel_changed: true, woke_dave: true }));
assert.match(idle.text, /off the clock/);
const redkevIntro = D.introScript(12, { story: {} });
assert.match(redkevIntro.text, /Then you fought him/);
assert.equal(redkevIntro.text.split('\n').length, 3, 'one intro plus two lines');

assert.match(D.phaseScript(0, { story: {} }), /engine room/);
assert.match(D.phaseScript(0, save({ channel_changed: true, woke_collector: true })), /Still just an engine room/);
assert.match(D.phaseScript(12, { story: {} }), /Their room/);
assert.doesNotMatch(D.phaseScript(12, { story: {} }), /nothing's ever been kept/);
// The phase-2 lines wait for the banner their level announces, so each phaseName must be one of theirs.
const game = fs.readFileSync(path.join(root, 'game.js'), 'utf8');
const announced = /announce\(isNaval\(\)\?'([^']+)':LEVELS\[levelIndex\]\.id===13\?'([^']+)':PHASE_TWO_NAMES/.exec(game);
assert.equal(D.ENCOUNTERS[0].phaseName, announced[1], 'the marina is the naval level');
assert.equal(D.ENCOUNTERS[12].phaseName, announced[2]);
const names = /const PHASE_TWO_NAMES\s*=\s*\[([^\]]*)\]/.exec(fs.readFileSync(path.join(root, 'arena-effects.js'), 'utf8'))[1];
for (const [index, enc] of Object.entries(D.ENCOUNTERS)) if (enc.phaseName && index !== '0' && index !== '12') assert.ok(names.includes(enc.phaseName), enc.phaseName);

const ko = D.knockoutExtra({ continues: 0, voiceAt: -1, barkAt: -1 });
assert.match(ko.text, /INSERT COIN/);
assert.equal(ko.patch.flags.continues, 1);
assert.equal(ko.patch.flags.got_cabinet_slug, undefined);
const slug = D.knockoutExtra({ continues: 2, voiceAt: 1, barkAt: 0 });
assert.equal(slug.patch.flags.continues, 3);
assert.equal(slug.patch.flags.got_cabinet_slug, true);
assert.deepEqual(plain(slug.patch.relics), ['cabinet_slug']);
assert.match(slug.text, /I've put this in before/);
const roof = D.knockoutExtra({ continues: 0, goldieCaught: true, voiceAt: 0, barkAt: 0 });
assert.match(roof.text, /STAY ON THE ROOF/);
const fell = D.knockoutExtra({ continues: 4, fell: true, gotSlug: true, voiceAt: 0, barkAt: 0 });
assert.match(fell.text, /THE LONG WAY HAS A BOTTOM/);
assert.equal(fell.patch.flags.got_cabinet_slug, undefined);

const attract = D.attractSlides({ story: {} }).join('\n');
assert.match(attract, /CABS ONLINE: 12/);
assert.doesNotMatch(attract, /CABS ONLINE: 13/);
const after = D.attractSlides(save({ got_remote: true })).join('\n');
assert.match(after, /CHANNEL STILL OPEN/);
assert.match(after, /THE GAME IS NOT OVER/);

assert.equal(D.ENCOUNTERS[12].remote, undefined);
assert.equal(D.REMOTE_TWELVE.includes(12), false, 'Redkev is not one of the operators who pitch a part');
assert.equal(D.REMOTE_TWELVE.includes(11), false, 'the Sheriff delivers the Remote; he is not a prior part');
assert.equal(D.REMOTE_TWELVE.length, 11);

const legacy = fs.readFileSync(path.join(root, 'legacy.html'), 'utf8');
assert.match(legacy, /id="attract"/, 'the title crawl has a node');
assert.match(legacy, /id="story-level-field"/, 'Pixel Bar still mounts the campaign field');
assert.match(legacy, /All encounters/);
assert.ok(legacy.indexOf('src="game.js') < legacy.indexOf('src="story-dialogue.js') && legacy.indexOf('src="story-dialogue.js') < legacy.indexOf('src="pixel-bar.js'), 'dialogue sits between the game and the Pixel Bar');
assert.match(legacy, /src="redkev-gallery\.js\?v=/);
const trials = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert.match(trials, /id="trial-note"/);
assert.match(trials, /src="pixel-bar\.js\?v=/);
const bar = fs.readFileSync(path.join(root, 'pixel-bar.js'), 'utf8');
assert.match(bar, /mount\('attract'/);
assert.match(bar, /mount\('trial-note'/);

console.log(JSON.stringify({ status: 'passed', kind: 'story-dialogue', lines: D.playerText().length }));
