/* The check of an online co-op match, for check/<sim version>.js. NOT a standalone script:
 * tools/build-check.mjs places it after dist/arcade-sim.server.js, inside one function scope.
 * check(record) plays the match again from the inputs the hub passed on. The record, the answer and
 * its reasons: docs/COOP-CHECK.md. No page loads this. */
var FORMAT = 1, MAX_TICKS = 60 * 60 * 30, MAX_MASK = 1023;
// As in coop-net.js: no page sends a frame for the first ticks, and every page sends its hash this often.
var INPUT_DELAY = 4, HASH_EVERY = 60;

function isInt(v, min, max) { return typeof v === 'number' && v === Math.floor(v) && v >= min && v <= max; }
function isSeat(v) { return v === 0 || v === 1; }

/** [mask, ticks, mask, ticks, ...] from tick 1 on -> the mask of every tick (-1: not received), or null. */
function masksOf(runs) {
  if (!Array.isArray(runs) || runs.length % 2) return null;
  var masks = [-1]; // there is no tick 0
  for (var i = 0; i < runs.length; i += 2) {
    if (!isInt(runs[i], -1, MAX_MASK) || !isInt(runs[i + 1], 1, MAX_TICKS + 1 - masks.length)) return null;
    for (var n = 0; n < runs[i + 1]; n++) masks.push(runs[i]);
  }
  while (masks.length > 1 && masks[masks.length - 1] < 0) masks.pop();
  return masks;
}

/** [[tick, hash] or [tick, seat 0's, seat 1's], ...] -> {tick: [hash, ...]}, or null. */
function hashesOf(rows) {
  if (!Array.isArray(rows)) return null;
  var byTick = {};
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (!Array.isArray(row) || row.length < 2 || row.length > 3 || !isInt(row[0], 1, MAX_TICKS)) return null;
    for (var k = 1; k < row.length; k++) {
      if (row[k] === null) continue;
      if (typeof row[k] !== 'string') return null;
      (byTick[row[0]] = byTick[row[0]] || []).push(row[k]);
    }
  }
  return byTick;
}

/** The hash a page sends for the tick it clears on: the page ends every co-op clear in mode 'won', the
 * simulation alone says 'clear' while a level follows. */
function clearHash() {
  var state = JSON.parse(ArcadeSim.coop.snapshot());
  state.$o.forEach(function (entry) { if (entry[0] === 'mode') entry[1] = 'won'; });
  ArcadeSim.coop.restore(JSON.stringify(state));
  return ArcadeSim.coop.hash();
}

/** {passed, winnerSeat, ticks, reason}. Never throws. winnerSeat is always null: co-op has no winner. */
function check(record) {
  var ticks = 0;
  function answer(reason) { return { passed: !reason, winnerSeat: null, ticks: ticks, reason: reason || null }; }
  try {
    if (record === null || typeof record !== 'object') return answer('bad record');
    if (record.sim !== ArcadeSim.ARCADE_SIM_VERSION) return answer('version');
    var pilots = record.pilots, drops = record.drops, results = record.results, dropTick = [0, 0], seat, i;
    var hashes = hashesOf(record.hashes), masks = Array.isArray(record.inputs) && record.inputs.length === 2 ? record.inputs.map(masksOf) : [null];
    if (record.format !== FORMAT || !isInt(record.seed, 0, 4294967295) || typeof record.rejoined !== 'boolean' || !hashes || masks.indexOf(null) >= 0 ||
      !Array.isArray(drops) || !Array.isArray(results) || results.length !== 2) return answer('bad record');
    for (i = 0; i < drops.length; i++) {
      if (!drops[i] || !isSeat(drops[i].seat) || !isInt(drops[i].tick, 1, Infinity) || dropTick[drops[i].seat]) return answer('bad record');
      dropTick[drops[i].seat] = drops[i].tick;
    }
    if (record.rejoined) return answer('player rejoined');
    if (dropTick[0] && dropTick[1]) return answer('not finished');
    // What the pages reported. Nobody waits for a seat that was dropped, so its report does not count.
    for (seat = 0; seat < 2; seat++) {
      if (dropTick[seat]) continue;
      if (!results[seat] || results[seat].status !== 'clear') return answer('not finished');
      if (results[seat].level !== record.level || results[seat].god !== false) return answer('result differs');
    }
    // Refuses a level without co-op and an unknown pilot.
    if (!ArcadeSim.coop.start(record.level, pilots, record.seed)) return answer('bad record');

    for (var mode = 'play'; mode === 'play';) {
      var tick = ticks + 1, frames = [];
      for (seat = 0; seat < 2; seat++) {
        var mask = tick < masks[seat].length ? masks[seat][tick] : -1;
        // The partner's page plays an empty frame for what a dropped seat did not send, and both pages
        // play empty frames for the input delay.
        if (mask < 0 && !dropTick[seat]) {
          if (tick >= masks[seat].length) return answer('not finished');
          if (tick > INPUT_DELAY) return answer('input missing');
        }
        frames.push(Math.max(0, mask));
      }
      for (seat = 0; seat < 2; seat++) if (dropTick[seat] === tick) ArcadeSim.coop.dropSeat(seat);
      mode = ArcadeSim.coop.step(frames[0], frames[1]);
      ticks = tick;
      if (hashes[tick]) {
        var hash = mode === 'play' || mode === 'lost' ? ArcadeSim.coop.hash() : clearHash();
        for (i = 0; i < hashes[tick].length; i++) if (hashes[tick][i] !== hash) return answer('fingerprint differs');
        delete hashes[tick];
      } else if (mode === 'play' && tick % HASH_EVERY === 0 && tick < masks[0].length && tick < masks[1].length) {
        // After a dropped seat's last frame a hash can be lost with the other one's connection, and the
        // pages send the hash of the clear itself after their results.
        return answer('fingerprint missing');
      }
    }
    if (mode === 'lost') return answer('other winner');
    if (Object.keys(hashes).length) return answer('fingerprint differs');
    for (seat = 0; seat < 2; seat++) if (!dropTick[seat] && results[seat].tick !== ticks) return answer('result differs');
    return answer('');
  } catch (e) {
    return answer('error');
  }
}
