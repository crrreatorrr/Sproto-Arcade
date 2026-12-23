/* Server entry for dist/arcade-sim.server.js. NOT a standalone script: tools/build-server-sim.mjs
 * places it after runtime/story/sim-math.js, runtime/story/replay.js and the story simulation it
 * extracts from levels.js, arena-effects.js, codebreak.js and game.js, all inside one function
 * scope. It supplies no-op versions of the browser-only helpers the simulation calls (sound, HUD,
 * overlay, hub report) and the API the hub calls. Contract: docs/SERVER-SIM.md. */

// ---- Browser-only helpers, replaced by their simulation effect only.
function sound() {}
function refreshHud() {}
function showLevelControls() {}
function announce(message, frames) { banner = frames === undefined ? 110 : frames; }
function setOverlay(next) { mode = next; }
var ui = { notice: { hidden: true } };
var gameScreen = { classList: { add: function () {}, remove: function () {} } };
// game.js reports the clear to the hub here; the replay records the tick and end state instead.
var clearedAt = -1, clearedHash = '';
function clearLevel() {
  clearedAt = time;
  clearedHash = ArcadeReplay.hashState(simState());
  mode = nextCampaignLevel(levelIndex)<0 ? 'won' : 'clear';
}

// ---- API
var SIM_VERSION = typeof ARCADE_SIM_VERSION === 'string' ? ARCADE_SIM_VERSION : 'dev';
var PILOTS = playable.map(function (p) { return p.id; });
var SHIELD_WAIT_MAX = SHIELD_COOLDOWN;

function isInt(v, min, max) { return typeof v === 'number' && v === Math.floor(v) && v >= min && v <= max; }
function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

function levelInfo(level) {
  var index = -1;
  for (var i = 0; i < LEVELS.length; i++) if (LEVELS[i].id === level) index = i;
  return index < 0 ? null : { index: index, stage: LEVELS[index].id, bossId: STORY_BOSS_IDS[index] };
}

// ---- Replays. verifyClear runs a log in one call and replaySlice a few ticks at a time; both are
// replay() below, so the checks, the loop and the verdict exist once.
var inputFrames = [];
function frameFor(mask) { return inputFrames[mask] || (inputFrames[mask] = ArcadeReplay.frameOf(mask)); }

/** Why a log cannot be replayed, or ''. Notes what the log claims to be in `result`. */
function logError(log, result) {
  if (!isObject(log)) return 'log must be an object';
  if (typeof log.godMode === 'boolean') result.godMode = log.godMode;
  if (log.schema !== 1) return 'unknown log schema';
  if (log.simVersion !== SIM_VERSION) return 'sim version mismatch: log ' + String(log.simVersion).slice(0, 32) + ', server ' + SIM_VERSION;
  if (typeof log.godMode !== 'boolean') return 'godMode must be a boolean';
  if (!isInt(log.seed, 0, 4294967295)) return 'seed must be a uint32';
  var rules = log.rules, loadout = log.loadout, claimed = log.claimed;
  if (!isObject(rules) || rules.mode !== 'story') return 'unknown rules';
  var info = levelInfo(rules.level);
  if (!info) return 'unknown level';
  if (!isInt(rules.shieldWait, 0, SHIELD_WAIT_MAX)) return 'bad shieldWait';
  if (!isObject(loadout) || PILOTS.indexOf(loadout.pilot) < 0) return 'unknown pilot';
  if (!isInt(log.ticks, 1, ArcadeReplay.MAX_TICKS)) return 'bad ticks';
  if (!isObject(claimed) || (claimed.kind !== 'clear' && claimed.kind !== 'boss')) return 'claimed.kind must be clear or boss';
  result.kind = claimed.kind;
  result.stage = info.stage;
  if (claimed.kind === 'boss') result.bossId = info.bossId;
  return log.godMode ? 'god mode' : '';
}

/** Why an ended replay does not confirm its log, or ''. */
function verdictError(log, endHash) {
  var info = levelInfo(log.rules.level), claimed = log.claimed;
  if (clearedAt < 0) return mode === 'lost' ? 'player lost at tick ' + time : 'no clear within ' + time + ' ticks';
  if (clearedAt !== log.ticks) return 'cleared at tick ' + clearedAt + ' but the log runs ' + log.ticks + ' ticks';
  if (claimed.stage !== info.stage) return 'claimed stage disagrees with the replay';
  if (claimed.kind === 'boss' && claimed.bossId !== info.bossId) return 'claimed bossId disagrees with the replay';
  if (claimed.ticks !== clearedAt) return 'claimed ticks disagree with the replay';
  if (claimed.endHash !== undefined && claimed.endHash !== endHash) return 'claimed endHash disagrees with the replay';
  return '';
}

/** Runs at most maxTicks ticks of a log, from its start or from an opened cursor (openCursor).
 * -> {result, winner} when the replay is over, {place} when ticks are left. */
function replay(log, from, maxTicks) {
  var result = { ok: false, simVersion: SIM_VERSION, godMode: false, ticks: 0, endHash: ArcadeReplay.EMPTY_HASH }, winner = null;
  function end(error) {
    result.ok = !error;
    if (error) result.error = error;
    return { result: result, winner: winner };
  }
  try {
    var error = logError(log, result);
    if (error) return end(error);
    if (!from) {
      var decoded = ArcadeReplay.decodeInputs(log.inputs, log.ticks);
      if (decoded.error) return end(decoded.error);
    }
    // Everything the simulation carries is reset by resetRun or restored from the cursor, except
    // Codebreak's own projectile list, which only exists while that level runs.
    codeShots = [];
    seatFrames = null;
    clearedAt = -1;
    clearedHash = '';
    if (from) restoreSimState(from.state);
    else resetRun(levelInfo(log.rules.level).index, log.loadout.pilot, log.rules.shieldWait, log.seed);
    var inputs = ArcadeReplay.inputReader(log.inputs, from && from.place), stop = Math.min(log.ticks, time + maxTicks);
    while (time < stop && mode === 'play') {
      inputFrame = frameFor(inputs.next());
      update();
    }
    if (time < log.ticks && mode === 'play') return { place: inputs.place() };
    result.ticks = time;
    result.endHash = clearedAt >= 0 ? clearedHash : ArcadeReplay.hashState(simState());
    winner = clearedAt >= 0 ? 'player' : mode === 'lost' ? 'boss' : null;
    return end(verdictError(log, result.endHash));
  } catch (e) {
    return end('internal error: ' + String(e && e.message || e).slice(0, 120));
  }
}

/** Replays a story-mode log. Never throws; see docs/SERVER-SIM.md for every field. */
function verifyClear(log) { return replay(log, null, Infinity).result; }

// A cursor is one line of text, because Nakama turns objects kept between two steps into Go values
// and loses their property order: "ARS1:<sim version>:<seal>:<log key>:<input place>:<inputs><state JSON>".
// It repeats the log's inputs because the server's engine compares two texts for next to nothing but
// takes as long as several ticks to hash them; the log key is the few other fields that decide the
// fight, all of them bounded by logError. The claim is not in it: only the verdict at the end reads the
// claim, and nothing limits its size, so a slice must not spend time on it. The seal covers the rest, so a
// damaged cursor is noticed. None of it is a signature: a cursor must never leave the server.
var CURSOR_HEAD = /^ARS1:([0-9a-z]{1,16}):([0-9a-f]{8}):(([^:]{1,60}):(\d+)\.(\d+)\.(\d+):)/;
function logKey(log) { return [log.seed, log.rules.level, log.rules.shieldWait, log.loadout.pilot, log.ticks].join('.'); }
/** encodeSimValue's output with every number that this engine cannot print written as {$n:<its digits>},
 * which decodeSimValue reads. The goja of June 2025 misprints about one fraction in 10,000 by its last
 * bit (try String(0.7016570306969449)), which is enough to give a clear another end hash. */
function printable(v) {
  if (typeof v === 'number') {
    if (v === (v | 0) || Number(String(v)) === v) return v;
    for (var digits = 17; digits <= 21; digits++) if (Number(v.toPrecision(digits)) === v) return { $n: v.toPrecision(digits) };
    throw new Error('a number cannot be written down');
  }
  if (Array.isArray(v)) for (var i = 0; i < v.length; i++) v[i] = printable(v[i]);
  else if (v !== null && typeof v === 'object') printable(v.$o || v.$s || null);
  return v;
}
/** serializeSimState for one seat, exact in every engine. */
function cursorState() {
  var state = simState();
  state.cosmetic = cosmeticRandom.position();
  return JSON.stringify(printable(encodeSimValue(state)));
}
function sealCursor(log, place) {
  var about = logKey(log) + ':' + place.join('.') + ':', state = cursorState();
  return 'ARS1:' + SIM_VERSION + ':' + ArcadeReplay.sealText(about + state) + ':' + about + log.inputs + state;
}
/** -> {place, state}, or {error} for a cursor that does not continue `log`. */
function openCursor(log, cursor) {
  var head = typeof cursor === 'string' ? CURSOR_HEAD.exec(cursor) : null;
  if (!head) return { error: 'cursor is malformed' };
  if (head[1] !== SIM_VERSION) return { error: 'cursor is from sim version ' + head[1] + ', server ' + SIM_VERSION };
  if (logError(log, {}) || typeof log.inputs !== 'string') return { error: 'cursor belongs to a different log' };
  var start = head[0].length, split = start + log.inputs.length;
  if (cursor.slice(start, split) !== log.inputs || cursor.charAt(split) !== '{' || logKey(log) !== head[4]) return { error: 'cursor belongs to a different log' };
  var state = cursor.slice(split);
  if (ArcadeReplay.sealText(head[3] + state) !== head[2]) return { error: 'cursor is damaged' };
  return { place: [+head[5], +head[6], +head[7]], state: state };
}

/** One step of a replay: at most maxTicks ticks of `log`, from null (the start) or the cursor the last
 * step returned. -> {done:false, cursor, ticks}, or verifyClear's result with done:true and winner.
 * The answer depends on the arguments alone. Never throws; see docs/SERVER-SIM.md. */
function replaySlice(log, cursor, maxTicks) {
  function refuse(error) {
    return { ok: false, simVersion: SIM_VERSION, godMode: false, ticks: 0, endHash: ArcadeReplay.EMPTY_HASH, error: error, done: true, winner: null, refused: true };
  }
  try {
    if (!isInt(maxTicks, 1, ArcadeReplay.MAX_TICKS)) return refuse('maxTicks must be an integer from 1 to ' + ArcadeReplay.MAX_TICKS);
    var from = cursor === null ? null : openCursor(log, cursor);
    if (from && from.error) return refuse(from.error);
    var run = replay(log, from, maxTicks);
    if (run.place) return { done: false, cursor: sealCursor(log, run.place), ticks: time };
    run.result.done = true;
    run.result.winner = run.winner;
    return run.result;
  } catch (e) {
    return refuse('cursor cannot be used: ' + String(e && e.message || e).slice(0, 120));
  }
}

// ---- Two-seat co-op lockstep (docs/COOP.md). Both peers run this same simulation from the
// server-issued seed and feed it both seats' input frames each tick; OP_HASH compares hashState
// every 60 ticks. The hub does not replay co-op runs: it settles from the agreed result.
var coop = {
  /** Fresh two-seat run of `level` (a stage id). Returns false for a level co-op does not cover. */
  start: function (level, pilots, seed) {
    var info = levelInfo(level);
    if (!info || !coopLevel(info.index) || !Array.isArray(pilots) || pilots.length !== 2) return false;
    for (var i = 0; i < 2; i++) if (PILOTS.indexOf(pilots[i]) < 0) return false;
    codeShots = [];
    clearedAt = -1;
    clearedHash = '';
    resetRun(info.index, pilots[0], 0, seed >>> 0, { pilots: pilots.slice() });
    return true;
  },
  /** One tick with seat 0's and seat 1's input masks. Returns the mode after it. */
  step: function (mask0, mask1) {
    if (mode !== 'play') return mode;
    seatFrames = [frameFor(mask0), frameFor(mask1)];
    inputFrame = seatFrames[0];
    update();
    return mode;
  },
  dropSeat: function (slot) { dropSeat(slot); },
  hash: function () { return ArcadeReplay.hashState(simState()); },
  snapshot: function () { return serializeSimState(); },
  restore: function (text) { restoreSimState(text); },
  state: function () {
    return { mode: mode, tick: time, clearedAt: clearedAt, bossHp: boss ? boss.hp : 0, bossMax: boss ? boss.max : 0, phase: boss ? boss.phase : 0,
      seats: players ? players.map(function (p) { return { hp: p.hp, x: p.x, y: p.y, connected: p.connected !== false }; }) : [] };
  }
};

var api = {
  ARCADE_SIM_VERSION: SIM_VERSION,
  coop: coop,
  verifyClear: verifyClear,
  replaySlice: replaySlice,
  chunkLog: ArcadeReplay.chunkLog,
  joinChunks: ArcadeReplay.joinChunks,
  encodeInputs: ArcadeReplay.encodeInputs,
  decodeInputs: ArcadeReplay.decodeInputs,
  maskOf: ArcadeReplay.maskOf,
  EMPTY_HASH: ArcadeReplay.EMPTY_HASH,
  levels: LEVELS.map(function (level, i) { return { stage: level.id, bossId: STORY_BOSS_IDS[i], title: level.title }; })
};
