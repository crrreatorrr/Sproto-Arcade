/* Story mode progress: cleared levels, unlocked Sprotos and best results. Classic script, no DOM
 * or network. The rules live here; hub-link.js keeps the save in the hub SDK's progress store
 * (MODEL below), which owns the localStorage keys and the cloud save. Copies merge as a union and
 * keep the better record, so a stale copy never removes progress. */
(function (root) {
  'use strict';
  const STORAGE_KEY = 'sproto-arcade-story-v1';
  const LEVEL_COUNT = 14;

  // Every Sproto not listed here is open from the start, as before this change.
  // Each locked Sproto opens by clearing one level or by owning one Relic from another hub game.
  const UNLOCKS = {
    morelight: { level: 1, relics: ['tinubu_crown', 'tidebreaker_belt'] },
    sproto831: { level: 5, relics: ['genesis_shard'] },
    sproto1815: { level: 8, relics: ['hpos10i_core'] },
    sproto1668: { level: 10, relics: ['cones_tip'] },
  };
  const RELIC_GAMES = {
    hpos10i_core: 'HPOS10I',
    genesis_shard: "The People's Bitcoin",
    cones_tip: 'NOBU',
    tinubu_crown: 'Sproto Duel',
    tidebreaker_belt: 'Sproto Fighter',
  };
  const RELIC_NAMES = {
    hpos10i_core: 'HPOS10I Core',
    genesis_shard: 'Genesis Block Shard',
    cones_tip: "Cone's Tip",
    tinubu_crown: "Archmage's Crown",
    tidebreaker_belt: 'Tidebreaker Belt',
  };

  // Save revision 2. v:1 saves (cleared / unlocked / best) still load. Story flags and the
  // relics this cabinet hands out live under `story` and are omitted when a save has none.
  // The storage key stays sproto-arcade-story-v1 so an old file is the same file.
  const STORY_REVISION = 2;
  const STORY_FLAGS = [
    'opening_seen', 'vault_mission', 'got_cabinet_slug',
    'woke_dave', 'woke_redkev', 'woke_morelight', 'woke_sprotel', 'woke_crapto', 'woke_halloween', 'woke_collector',
    'woke_bongraker', 'woke_swole', 'woke_alpha', 'woke_copy', 'woke_botsales', 'woke_goldie', 'woke_sheriff',
    'remote_part_dave', 'remote_part_morelight', 'remote_part_crapto', 'remote_part_halloween',
    'remote_part_collector', 'remote_part_bongraker', 'remote_part_swole', 'remote_part_alpha',
    'remote_part_copy', 'remote_part_botsales', 'remote_part_goldie',
    'got_breakwater_coin', 'got_prism_fragment', 'got_empty_ring', 'got_arrow_reel', 'got_smoke_signal',
    'got_void_warrant', 'got_remote', 'channel_changed',
  ];
  const STORY_RELICS = ['arrow_reel', 'breakwater_coin', 'cabinet_slug', 'prism_fragment', 'smoke_signal', 'the_remote', 'void_warrant', 'warden_empty_ring'];
  const INTRO_KEYS = ['dave', 'redkev', 'morelight', 'sprotel', 'crapto', 'halloween', 'collector', 'bongraker', 'swole', 'alpha', 'copy', 'botsales', 'goldie', 'sheriff'];

  function empty() {
    return { v: STORY_REVISION, cleared: [], unlocked: [], updatedAt: 0 };
  }

  function cleanStory(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const src = raw.flags && typeof raw.flags === 'object' && !Array.isArray(raw.flags) ? raw.flags : {};
    const flags = {};
    for (const key of STORY_FLAGS) if (src[key] === true) flags[key] = true;
    if (Number.isInteger(src.continues) && src.continues > 0) flags.continues = Math.min(src.continues, 9999);
    const relics = [...new Set((Array.isArray(raw.relics) ? raw.relics : []).filter((id) => STORY_RELICS.includes(id)))].sort();
    const lastIntro = {};
    if (raw.lastIntro && typeof raw.lastIntro === 'object' && !Array.isArray(raw.lastIntro)) {
      for (const key of INTRO_KEYS) {
        const value = raw.lastIntro[key];
        if (Number.isInteger(value) && value >= 0 && value < 8) lastIntro[key] = value;
      }
    }
    if (!Object.keys(flags).length && !relics.length && !Object.keys(lastIntro).length) return null;
    const out = {};
    if (Object.keys(flags).length) out.flags = flags;
    if (relics.length) out.relics = relics;
    if (Object.keys(lastIntro).length) out.lastIntro = lastIntro;
    return out;
  }

  /** Union of two story blocks. Booleans stick once set, continues keeps the higher count,
   * relics union, and the later save wins each intro cursor it actually stored. */
  function mergeStory(a, b, aTime = 0, bTime = 0) {
    const newer = bTime >= aTime ? b : a;
    const older = newer === b ? a : b;
    const flags = {};
    for (const key of STORY_FLAGS) {
      if (a?.flags?.[key] || b?.flags?.[key]) flags[key] = true;
    }
    const continues = Math.max(a?.flags?.continues || 0, b?.flags?.continues || 0);
    if (continues > 0) flags.continues = continues;
    const relics = [...new Set([...(a?.relics || []), ...(b?.relics || [])])];
    const lastIntro = { ...(older?.lastIntro || {}), ...(newer?.lastIntro || {}) };
    return cleanStory({ flags, relics, lastIntro });
  }

  /** Accepts anything (old saves, cloud data, junk) and returns a clean save. */
  function normalize(raw) {
    const out = empty();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    if (Array.isArray(raw.cleared)) {
      out.cleared = [...new Set(raw.cleared.filter((n) => Number.isInteger(n) && n >= 0 && n < LEVEL_COUNT))].sort((a, b) => a - b);
    }
    if (Array.isArray(raw.unlocked)) {
      out.unlocked = [...new Set(raw.unlocked.filter((id) => typeof id === 'string' && Object.hasOwn(UNLOCKS, id)))].sort();
    }
    out.updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0;
    // Optional: best full-run result per level index. Saves written before ranks existed have no
    // `best`, and a save with no valid entry is written without the key.
    if (raw.best && typeof raw.best === 'object' && !Array.isArray(raw.best)) {
      const best = {};
      for (let level = 0; level < LEVEL_COUNT; level++) {
        const entry = cleanBest(raw.best[level]);
        if (entry) best[level] = entry;
      }
      if (Object.keys(best).length) out.best = best;
    }
    // Optional: best two-seat co-op result per level index, kept apart from solo records.
    if (raw.coopBest && typeof raw.coopBest === 'object' && !Array.isArray(raw.coopBest)) {
      const coopBest = {};
      for (let level = 0; level < LEVEL_COUNT; level++) {
        const entry = cleanBest(raw.coopBest[level]);
        if (entry) coopBest[level] = entry;
      }
      if (Object.keys(coopBest).length) out.coopBest = coopBest;
    }
    const story = cleanStory(raw.story);
    if (story) out.story = story;
    return out;
  }

  // Ranks a full run can earn, best first. Rank C (a clear after a phase-2 checkpoint retry) is
  // shown on the clear screen but never stored.
  const RANKS = ['S', 'A', 'B'];
  const MAX_TICKS = 108000;

  function cleanBest(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const { ticks, hits, rank } = entry;
    if (!Number.isInteger(ticks) || ticks < 1 || ticks > MAX_TICKS) return null;
    if (!Number.isInteger(hits) || hits < 0 || hits > 999) return null;
    if (!RANKS.includes(rank)) return null;
    return { ticks, hits, rank };
  }

  /** True when `a` beats `b`: the better rank, then the lower time, then fewer hits. */
  function betterBest(a, b) {
    if (!b) return Boolean(a);
    if (!a) return false;
    const ra = RANKS.indexOf(a.rank), rb = RANKS.indexOf(b.rank);
    if (ra !== rb) return ra < rb;
    if (a.ticks !== b.ticks) return a.ticks < b.ticks;
    return a.hits < b.hits;
  }

  /**
   * Rank of a clear. S: no hits and at or under par. A: at most two hits and at or under
   * 1.15 x par. B: any other full run. C: a clear after a phase-2 checkpoint retry.
   * `par` is in ticks (story-par.js); without one, time does not limit the rank.
   */
  function rankFor({ ticks, hits, par = Infinity, checkpoint = false }) {
    if (checkpoint) return 'C';
    const limit = Number.isFinite(par) && par > 0 ? par : Infinity;
    if (hits === 0 && ticks <= limit) return 'S';
    if (hits <= 2 && ticks * 100 <= limit * 115) return 'A';
    return 'B';
  }

  /** Records a full-run result if it beats the stored one. Returns the save, the stored best and whether it changed. */
  function recordBest(save, level, result, now = 0) {
    const next = normalize(save), entry = cleanBest(result);
    if (!entry || !Number.isInteger(level) || level < 0 || level >= LEVEL_COUNT) return { save: next, best: next.best?.[level] ?? null, improved: false };
    const current = next.best?.[level] ?? null;
    if (!betterBest(entry, current)) return { save: next, best: current, improved: false };
    next.best = { ...(next.best || {}), [level]: entry };
    next.updatedAt = Math.max(next.updatedAt, now);
    return { save: normalize(next), best: entry, improved: true };
  }

  /** Records a two-seat co-op result in coopBest if it beats the stored one (same rules as recordBest). */
  function recordCoopBest(save, level, result, now = 0) {
    const next = normalize(save), entry = cleanBest(result);
    if (!entry || !Number.isInteger(level) || level < 0 || level >= LEVEL_COUNT) return { save: next, best: next.coopBest?.[level] ?? null, improved: false };
    const current = next.coopBest?.[level] ?? null;
    if (!betterBest(entry, current)) return { save: next, best: current, improved: false };
    next.coopBest = { ...(next.coopBest || {}), [level]: entry };
    next.updatedAt = Math.max(next.updatedAt, now);
    return { save: normalize(next), best: entry, improved: true };
  }
  function mergeBest(x, y, key) {
    const out = {};
    for (let level = 0; level < LEVEL_COUNT; level++) {
      const p = x[key]?.[level], q = y[key]?.[level];
      if (p || q) out[level] = betterBest(q, p) ? q : p;
    }
    return out;
  }
  function merge(a, b) {
    const x = normalize(a), y = normalize(b);
    // Per level, keep the better result: rank first, then time.
    // Story flags union. A v:1 save has no story block and merges as empty.
    return normalize({
      v: STORY_REVISION,
      cleared: [...x.cleared, ...y.cleared],
      unlocked: [...x.unlocked, ...y.unlocked],
      updatedAt: Math.max(x.updatedAt, y.updatedAt),
      best: mergeBest(x, y, 'best'),
      coopBest: mergeBest(x, y, 'coopBest'),
      story: mergeStory(x.story, y.story, x.updatedAt, y.updatedAt),
    });
  }

  function same(a, b) {
    const x = normalize(a), y = normalize(b);
    return x.cleared.join() === y.cleared.join() && x.unlocked.join() === y.unlocked.join() &&
      JSON.stringify(x.best || {}) === JSON.stringify(y.best || {}) &&
      JSON.stringify(x.coopBest || {}) === JSON.stringify(y.coopBest || {}) &&
      JSON.stringify(x.story || {}) === JSON.stringify(y.story || {});
  }

  /**
   * The one-time import (hub SDK `import`, hub docs/contracts/sign-in-import.md section 5): the
   * account's save with this device's progress added, or null when the device has nothing new.
   * It takes cleared levels, opened Sprotos, best results, story flags, continues and the story's
   * own props. All of it is progress: the save holds no Tickets, hub Relics, items or "already paid"
   * marks, and `normalize` drops any key it does not know. The account keeps every intro it has
   * reached and its own time stamp, so an import never looks newer than what the account played.
   *
   * What the game notes by itself is no reason to ask: an account has one import, and a look at the
   * title screen must not use it up. It comes along with something earned.
   */
  function importFrom(device, account) {
    const theirs = normalize(account), ours = normalize(device);
    if (ours.story) delete ours.story.lastIntro;
    const next = merge({ ...ours, updatedAt: 0 }, theirs);
    return same(earned(next), earned(theirs)) ? null : next;
  }

  /** A save without what story-dialogue.js notes for a title screen, a first start or a knockout. */
  function earned(save) {
    const out = normalize(save);
    for (const flag of ['vault_mission', 'opening_seen', 'continues']) delete out.story?.flags?.[flag];
    return normalize(out);
  }

  /** What the import adds, in short lines for the question ("3 levels"). */
  function importSummary(device, account) {
    const theirs = normalize(account), next = importFrom(device, account);
    if (!next) return [];
    const lines = [], line = (n, one, many) => { if (n > 0) lines.push(`${n} ${n === 1 ? one : many}`); };
    const newer = (key) => Object.keys(next[key] || {}).filter((level) => JSON.stringify(next[key][level]) !== JSON.stringify(theirs[key]?.[level])).length;
    line(next.cleared.length - theirs.cleared.length, 'level', 'levels');
    line(next.unlocked.length - theirs.unlocked.length, 'Sproto', 'Sprotos');
    line(newer('best') + newer('coopBest'), 'best result', 'best results');
    if (JSON.stringify(earned(next).story || {}) !== JSON.stringify(earned(theirs).story || {})) lines.push('story progress');
    return lines;
  }

  /** Merges story flags, relics and intro cursors into a save. Unknown keys are dropped.
   * Returns the normalized save. A patch that changes nothing leaves updatedAt alone. */
  function recordStory(save, patch, now = 0) {
    const next = normalize(save);
    const story = mergeStory(next.story, cleanStory(patch), next.updatedAt, now || next.updatedAt);
    const candidate = normalize({ ...next, story, updatedAt: now || next.updatedAt });
    if (same(next, candidate)) return next;
    candidate.updatedAt = Math.max(next.updatedAt, now);
    return normalize(candidate);
  }

  /** Records a clear and any Sproto it opens. Returns the new save and the ids newly unlocked. */
  function recordClear(save, level, now = 0) {
    const next = normalize(save);
    const opened = [];
    if (!Number.isInteger(level) || level < 0 || level >= LEVEL_COUNT) return { save: next, opened };
    if (!next.cleared.includes(level)) next.cleared.push(level);
    for (const [id, rule] of Object.entries(UNLOCKS)) {
      if (rule.level === level && !next.unlocked.includes(id)) {
        next.unlocked.push(id);
        opened.push(id);
      }
    }
    next.updatedAt = Math.max(next.updatedAt, now);
    return { save: normalize(next), opened };
  }

  /** Sproto ids open for this save and Relic list. `all` opens everything (review links). */
  function isUnlocked(id, save, relics = [], all = false) {
    const rule = UNLOCKS[id];
    if (!rule || all) return true;
    if (normalize(save).unlocked.includes(id)) return true;
    return rule.relics.some((relic) => relics.includes(relic));
  }

  function lockReason(id, levels) {
    const rule = UNLOCKS[id];
    if (!rule) return '';
    const level = levels?.[rule.level]?.title ?? `level ${rule.level + 1}`;
    const relics = rule.relics.map((r) => `${RELIC_NAMES[r]} (${RELIC_GAMES[r]})`).join(' or ');
    return `Clear ${level}, or own the ${relics} in the hub`;
  }

  /** Reads a save kept under `key` (default: the device save). The progress store owns these keys;
   * hub-link.js only reads them to migrate older per-player saves. */
  function load(storage, key = STORAGE_KEY) {
    try {
      return normalize(JSON.parse(storage?.getItem(key) ?? 'null'));
    } catch {
      return empty();
    }
  }

  function store(storage, save, key = STORAGE_KEY) {
    try {
      storage?.setItem(key, JSON.stringify(normalize(save)));
    } catch {
      // Private windows and file:// can refuse storage. Progress then lasts for this visit.
    }
  }

  /** Where builds before the hub progress store kept each player's copy. Migrated into that
   * player's account on their next hub visit (hub-link.js), then removed. */
  const legacyPlayerKey = (playerId) => `${STORAGE_KEY}:${playerId}`;

  /**
   * The save as a hub SDK ProgressModel. `merge` unions clears and unlocks, keeps the better
   * result per level (a total order: rank, then time, then hits) and the later updatedAt, so it is
   * commutative, associative and idempotent. The cloud form is the save itself, the same shape the
   * cloud save has always had, so existing accounts load unchanged.
   */
  const MODEL = { empty, normalize, merge };
  const IMPORT = { from: importFrom, summary: importSummary };

  root.ArcadeProgress = { STORAGE_KEY, legacyPlayerKey, MODEL, IMPORT, LEVEL_COUNT, UNLOCKS, STORY_REVISION, STORY_FLAGS, STORY_RELICS, empty, normalize, merge, same, recordClear, recordStory, recordBest, recordCoopBest, rankFor, betterBest, RANKS, isUnlocked, lockReason, load, store };
})(typeof window !== 'undefined' ? window : globalThis);
