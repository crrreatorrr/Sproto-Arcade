/* The one-time import of progress made before sign-in (story-progress.js IMPORT, hub
 * docs/contracts/sign-in-import.md section 5), over many generated saves: the account keeps all it
 * had, nothing that is worth something elsewhere crosses, and a second run has nothing to add. */
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
require(path.resolve(__dirname, '../../story-progress.js'));
const P = globalThis.ArcadeProgress;
const { from, summary } = P.IMPORT;

let seed = 20261223;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const int = (n) => Math.floor(random() * n);
const some = (list, chance) => list.filter(() => random() < chance);
const levels = [...Array(P.LEVEL_COUNT).keys()];
const INTROS = ['dave', 'redkev', 'morelight', 'goldie', 'sheriff'];
function results(chance) {
  return Object.fromEntries(some(levels, chance).map((level) => [level, { ticks: 1 + int(20000), hits: int(6), rank: P.RANKS[int(3)] }]));
}
/** A save as a browser may hold it: any age, any part missing, and with things in it that do not belong. */
function save() {
  const chance = [0, 0.2, 0.6, 1][int(4)];
  const out = { v: 1 + int(2), cleared: some(levels, chance), unlocked: some(Object.keys(P.UNLOCKS), chance), updatedAt: int(3) * int(1e6) };
  if (random() < 0.6) out.best = results(chance);
  if (random() < 0.4) out.coopBest = results(chance);
  if (random() < 0.7) {
    out.story = {
      flags: { ...Object.fromEntries(some(P.STORY_FLAGS, chance).map((flag) => [flag, true])), continues: int(5) },
      relics: some(P.STORY_RELICS, chance), lastIntro: Object.fromEntries(some(INTROS, chance).map((boss) => [boss, int(8)])),
    };
  }
  if (random() < 0.5) Object.assign(out, { tickets: 9999, verse: 5, relics: ['genesis_shard'], items: ['pet_scrapjaw'], paid: true, claimed: [1], pending: [{ type: 'tickets', amount: 200, key: 'k' }], settings: { unlock_all: true } });
  return out;
}
const beats = (a, b) => !b || !P.betterBest(b, a);
const BY_ITSELF = ['opening_seen', 'vault_mission'];
const FIELDS = ['best', 'cleared', 'coopBest', 'story', 'unlocked', 'updatedAt', 'v'];

let added = 0, nothing = 0;
for (let i = 0; i < 5000; i++) {
  const device = save(), account = P.normalize(save()), before = JSON.stringify([device, account]);
  const next = from(device, account);
  assert.equal(JSON.stringify([device, account]), before, 'neither copy is changed');
  const d = P.normalize(device), result = next ?? account;
  // 1. Everything the account had, and what the device adds.
  for (const list of ['cleared', 'unlocked']) assert.deepEqual([...result[list]], [...new Set([...account[list], ...d[list]])].sort((a, b) => (list === 'cleared' ? a - b : a < b ? -1 : 1)), list);
  for (const kind of ['best', 'coopBest']) for (const level of levels) {
    const mine = account[kind]?.[level], theirs = d[kind]?.[level], now = result[kind]?.[level];
    assert.ok(beats(now, mine) && beats(now, theirs), `${kind} ${level}: never a worse result`);
    assert.ok([mine, theirs].some((entry) => JSON.stringify(entry) === JSON.stringify(now)), `${kind} ${level}: one of the two`);
  }
  // What the title screen, the first start and a knockout note by themselves comes along, but is no reason to ask.
  for (const flag of P.STORY_FLAGS) if (next || !BY_ITSELF.includes(flag)) assert.equal(result.story?.flags?.[flag] === true, Boolean(account.story?.flags?.[flag] || d.story?.flags?.[flag]), flag);
  if (next) assert.equal(result.story?.flags?.continues ?? 0, Math.max(account.story?.flags?.continues ?? 0, d.story?.flags?.continues ?? 0));
  assert.deepEqual([...(result.story?.relics ?? [])], P.STORY_RELICS.filter((id) => account.story?.relics?.includes(id) || d.story?.relics?.includes(id)));
  // The account's own place in the story and its own time, whichever copy is newer.
  assert.deepEqual(result.story?.lastIntro ?? {}, account.story?.lastIntro ?? {});
  assert.equal(result.updatedAt, account.updatedAt);
  // 2. Nothing else comes across.
  for (const field of Object.keys(result)) assert.ok(FIELDS.includes(field), 'unexpected ' + field);
  // 3. The store merges the result into the account; after that there is nothing left to add.
  const merged = P.MODEL.merge(account, result);
  assert.deepEqual(merged, P.normalize(result));
  assert.equal(from(device, merged), null, 'a second run gives null');
  assert.deepEqual(summary(device, merged), []);
  assert.equal(summary(device, account).length > 0, next !== null, 'the question names something exactly when there is something');
  if (next) added++; else nothing++;
}
assert.ok(added > 1000 && nothing > 300, `both outcomes are covered: ${added} added, ${nothing} nothing`);

const device = { cleared: [0, 1, 2], unlocked: ['morelight'], best: { 0: { ticks: 10, hits: 0, rank: 'S' } }, story: { flags: { got_remote: true } } };
assert.deepEqual(summary(device, P.empty()), ['3 levels', '1 Sproto', '1 best result', 'story progress']);
assert.deepEqual(summary(device, { cleared: [0, 1] }), ['1 level', '1 Sproto', '1 best result', 'story progress']);
assert.equal(from({ story: { lastIntro: { dave: 2 } }, updatedAt: 9 }, P.empty()), null, 'only a place in the story is nothing to ask about');
// Looking at the title screen, one start and two knockouts earn nothing: no question, or the account's only import is spent on it.
for (const flags of [{ vault_mission: true }, { vault_mission: true, opening_seen: true }, { vault_mission: true, opening_seen: true, continues: 2 }]) {
  for (const account of [P.empty(), { cleared: [3], story: { flags: { woke_sprotel: true } }, updatedAt: 4 }]) {
    assert.equal(from({ v: 2, cleared: [], unlocked: [], story: { flags, lastIntro: { dave: 0 } }, updatedAt: 9 }, account), null, JSON.stringify(flags));
    assert.deepEqual(summary({ story: { flags } }, account), []);
  }
  assert.deepEqual(summary({ cleared: [0], story: { flags } }, P.empty()), ['1 level'], 'nor does the question name it');
  assert.deepEqual({ ...from({ cleared: [0], story: { flags } }, P.empty()).story.flags }, flags, 'with something earned it comes along');
}
assert.deepEqual(summary({ story: { flags: { got_cabinet_slug: true }, relics: ['cabinet_slug'] } }, P.empty()), ['story progress'], 'the third knockout wins something');
assert.equal(P.lockReason('morelight').includes("Archmage's Crown (Sproto Duel)"), true, "the hub's name for tinubu_crown");
console.log(JSON.stringify({ status: 'passed', kind: 'story-import', saves: added + nothing, added, nothing }));
