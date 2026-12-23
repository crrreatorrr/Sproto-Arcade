package main

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/dop251/goja"
)

// player is one JavaScript runtime with the bundle loaded and one golden log parsed in it.
type player struct {
	vm     *goja.Runtime
	verify goja.Callable
	slice  goja.Callable
	last   goja.Callable
	logs   []goja.Value
}

const playerScript = `({
	logs: JSON.parse(__goldens).map(function (g) { g.log.simVersion = ArcadeSim.ARCADE_SIM_VERSION; return g.log; }),
	verify: function (log) { return JSON.stringify(ArcadeSim.verifyClear(log)); },
	slice: function (log, cursor, ticks) { var r = ArcadeSim.replaySlice(log, cursor, ticks); this.result = r; return r.done ? null : r.cursor; },
	last: function () { var r = this.result, out = {}; for (var k in r) if (k !== 'done' && k !== 'winner') out[k] = r[k]; return JSON.stringify(out); }
})`

func newPlayer(program *goja.Program, goldens string) *player {
	vm := goja.New()
	loadBundle(vm, program, "")
	must(vm.Set("__goldens", goldens))
	value, err := vm.RunString(playerScript)
	must(err)
	self := value.ToObject(vm)
	method := func(name string) goja.Callable {
		f, _ := goja.AssertFunction(self.Get(name))
		return func(_ goja.Value, args ...goja.Value) (goja.Value, error) { return f(self, args...) }
	}
	p := &player{vm: vm, verify: method("verify"), slice: method("slice"), last: method("last")}
	// Nakama keeps a match's state as Go values between two steps, so that is what a step reads a log from.
	var logs []map[string]any
	must(vm.ExportTo(self.Get("logs"), &logs))
	for _, log := range logs {
		p.logs = append(p.logs, vm.ToValue(log))
	}
	return p
}

// step runs one slice. The cursor crosses into Go and back, as it does between two steps of a
// Nakama match. It returns nil when the replay is over.
func (p *player) step(log int, cursor *string, ticks int) *string {
	from := goja.Null()
	if cursor != nil {
		from = p.vm.ToValue(*cursor)
	}
	next, err := p.slice(nil, p.logs[log], from, p.vm.ToValue(ticks))
	must(err)
	if goja.IsNull(next) {
		return nil
	}
	text := next.String()
	return &text
}

// resumeElsewhere replays every golden in 60-tick steps and again in steps of 13, 331 or 1000 ticks,
// each step in the runtime that did not run the one before. Every step takes the whole state through
// this engine's own number printing. The goja of June 2025 misprints one fraction in about 10,000, and
// the server's version may change; runtime/fixtures/replay-slices.test.js imitates that fault in Node.
func resumeElsewhere(program *goja.Program, goldens string) (int, []string) {
	var golds []struct {
		Level  int
		Expect struct {
			Ticks   int
			EndHash string
		}
	}
	must(json.Unmarshal([]byte(goldens), &golds))
	pair := [2]*player{newPlayer(program, goldens), newPlayer(program, goldens)}
	wrong := []string{}
	runs := 0
	for log, g := range golds {
		for _, ticks := range []int{60, []int{13, 331, 1000}[log%3]} {
			var cursor *string
			turn := 0
			for {
				cursor = pair[turn%2].step(log, cursor, ticks)
				if cursor == nil {
					break
				}
				turn++
			}
			last, err := pair[turn%2].last(nil)
			must(err)
			var got struct {
				Ok      bool
				Ticks   int
				EndHash string
			}
			must(json.Unmarshal([]byte(last.String()), &got))
			if !got.Ok || got.Ticks != g.Expect.Ticks || got.EndHash != g.Expect.EndHash {
				wrong = append(wrong, fmt.Sprintf("stage %d in steps of %d: %s", g.Level, ticks, last.String()))
			}
			runs++
		}
	}
	return runs, wrong
}

// claimCost compares what one 60-tick step allocates with an ordinary claim and with a huge one: the
// claim is the only part of a log that verifyClear does not bound, so no step may depend on its size.
func claimCost(program *goja.Program, goldens string) (float64, []string) {
	p := newPlayer(program, goldens)
	cursor := p.step(0, nil, 60)
	measure := func() float64 {
		before := allocations()
		if p.step(0, cursor, 60) == nil {
			return math.Inf(1)
		}
		return allocations() - before
	}
	measure()
	ordinary := measure()
	value, err := p.vm.RunString(`(function (log) {
		var deep = []; for (var i = 0; i < 8000; i++) deep = [deep];
		log.claimed.stage = deep; log.claimed.bossId = new Array(20001).join('x').split('');
		log.claimed.endHash = new Array(200001).join('x');
	})`)
	must(err)
	enlarge, _ := goja.AssertFunction(value)
	_, err = enlarge(nil, p.logs[0])
	must(err)
	ratio := measure() / ordinary
	if ratio > 1.05 {
		return ratio, []string{fmt.Sprintf("a huge claim makes a step cost %.2f times as much", ratio)}
	}
	return ratio, nil
}

func cpuMs() float64 {
	var u syscall.Rusage
	must(syscall.Getrusage(syscall.RUSAGE_SELF, &u))
	return float64(u.Utime.Nano()+u.Stime.Nano()) / 1e6
}

func allocations() float64 {
	var m runtime.MemStats
	runtime.ReadMemStats(&m)
	return float64(m.Mallocs)
}

type cost struct{ wall, cpu float64 }

func (c *cost) keepLower(wall, cpu float64) {
	c.wall, c.cpu = math.Min(c.wall, wall), math.Min(c.cpu, cpu)
}

// measureSlices prints what replaySlice costs for several budgets. Every slice runs `rounds` times
// and its cheapest run counts, which removes most of what other programs on the machine add.
func measureSlices(program *goja.Program, goldens, levels string, rounds int, profile string) {
	var golds []struct{ Level int }
	must(json.Unmarshal([]byte(goldens), &golds))
	wanted := map[string]bool{}
	for _, level := range strings.Split(levels, ",") {
		wanted[level] = levels != ""
	}
	p := newPlayer(program, goldens)
	picked := []int{}
	for i, g := range golds {
		if levels == "" || wanted[strconv.Itoa(g.Level)] {
			picked = append(picked, i)
		}
	}
	round := func(v float64) float64 { return math.Round(v*100) / 100 }
	timed := func(best *cost, run func()) {
		wall, cpu := time.Now(), cpuMs()
		run()
		best.keepLower(float64(time.Since(wall).Nanoseconds())/1e6, cpuMs()-cpu)
	}
	worst := func() cost { return cost{math.Inf(1), math.Inf(1)} }
	if profile != "" {
		f, err := os.Create(profile)
		must(err)
		must(goja.StartProfile(f))
	}
	whole := cost{}
	allocs := 0.0
	for _, log := range picked {
		best := worst()
		before := allocations()
		for n := 0; n < rounds; n++ {
			timed(&best, func() { _, err := p.verify(nil, p.logs[log]); must(err) })
		}
		allocs += (allocations() - before) / float64(rounds)
		whole.wall += best.wall
		whole.cpu += best.cpu
	}
	runs := float64(len(picked))
	budgets := []map[string]any{}
	for _, budget := range []int{30, 60, 120, 300} {
		total, most, first, last := cost{}, cost{}, cost{}, cost{}
		count, bytes, largest := 0, 0, 0
		sliceAllocs := 0.0
		for _, log := range picked {
			var cursor *string
			for {
				best := worst()
				var next *string
				before := allocations()
				for n := 0; n < rounds; n++ {
					timed(&best, func() { next = p.step(log, cursor, budget) })
				}
				sliceAllocs += (allocations() - before) / float64(rounds)
				total.wall += best.wall
				total.cpu += best.cpu
				most.wall, most.cpu = math.Max(most.wall, best.wall), math.Max(most.cpu, best.cpu)
				if cursor == nil {
					first.wall, first.cpu = math.Max(first.wall, best.wall), math.Max(first.cpu, best.cpu)
				}
				count++
				if next == nil {
					last.wall, last.cpu = math.Max(last.wall, best.wall), math.Max(last.cpu, best.cpu)
					break
				}
				bytes += len(*next)
				largest = max(largest, len(*next))
				cursor = next
			}
		}
		budgets = append(budgets, map[string]any{
			"ticks": budget, "slicesPerReplay": round(float64(count) / runs),
			"cpuMs":                      map[string]float64{"mean": round(total.cpu / float64(count)), "max": round(most.cpu), "maxFirst": round(first.cpu), "maxLast": round(last.cpu)},
			"wallMs":                     map[string]float64{"mean": round(total.wall / float64(count)), "max": round(most.wall), "maxFirst": round(first.wall), "maxLast": round(last.wall)},
			"cursorBytes":                map[string]int{"mean": bytes / max(1, count-len(picked)), "max": largest},
			"cpuOverWholeReplay":         round(total.cpu / whole.cpu),
			"allocationsOverWholeReplay": round(sliceAllocs / allocs),
		})
	}
	if profile != "" {
		goja.StopProfile()
	}
	text, _ := json.MarshalIndent(map[string]any{
		"kind": "replay-slices-goja", "replays": len(picked), "rounds": rounds,
		"wholeReplay": map[string]float64{"cpuMs": round(whole.cpu / runs), "wallMs": round(whole.wall / runs), "allocations": math.Round(allocs / runs)},
		"budgets":     budgets,
	}, "", " ")
	fmt.Println(string(text))
}
