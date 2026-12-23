// Command goja-verify runs the story replay goldens in goja, the JavaScript engine of the hub's
// Nakama server runtime, against dist/arcade-sim.server.js: the same cases as
// qa/server-sim-goldens.mjs (qa/server-sim-cases.js), including the fuzz hashes Node recorded.
//
//	cd tools/goja-verify && go run . [repo root]
//	cd tools/goja-verify && go run . -slices [-rounds 3] [-levels 1,12] [-profile file] [repo root]
//
// The bundle is loaded as the hub's server loads it (loadBundle), in the goja that server is built with:
// go.mod names the version in the go.mod of the Nakama release in the hub's server/Dockerfile (3.41.0).
//
// It exits non-zero when any case fails, and prints per-golden replay times. With -slices it
// measures ArcadeSim.replaySlice instead (slices.go): what a step of each size costs.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"time"

	"github.com/dop251/goja"
)

func must(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
}

// serverFreeze is what Nakama runs in every runtime once its script is loaded, unless js_read_only_globals is
// turned off: freezeGlobalObject in server/runtime_javascript.go. In goja the loop meets only the globals that
// the script itself declares, not Math or Array, and freezes them (not what they contain) and their prototypes.
const serverFreeze = `
for (const k of Reflect.ownKeys(globalThis)) {
    const v = globalThis[k];
    if (v) {
        Object.freeze(v);
        v.prototype && Object.freeze(v.prototype);
        v.__proto__ && Object.freeze(v.__proto__);
    }
}
`

// otherGlobals stands for the rest of the hub's script: a list, function or pattern declared there gets the
// prototype it shares with the bundle's own values frozen too.
const otherGlobals = `[Array, Function, Number, Boolean, RegExp, Date, Error, Map, Set].forEach(function (type) { Object.freeze(type.prototype); })`

// loadBundle loads the bundle as Nakama does: compiled as strict code (in main), run, then frozen. Whatever the
// check adds comes before the freeze, like the rest of the hub's script; goja declares no function after it.
func loadBundle(vm *goja.Runtime, program *goja.Program, more string) {
	_, err := vm.RunProgram(program)
	must(err)
	_, err = vm.RunString(more)
	must(err)
	_, err = vm.RunString(serverFreeze)
	must(err)
	_, err = vm.RunString(otherGlobals)
	must(err)
	frozen, err := vm.RunString(`Object.isFrozen(ArcadeSim) && Object.isFrozen(Object.prototype)`)
	must(err)
	if !frozen.ToBoolean() {
		must(fmt.Errorf("the bundle is not frozen as it is on the server"))
	}
}

func main() {
	slices := flag.Bool("slices", false, "measure replaySlice instead of running the cases")
	rounds := flag.Int("rounds", 3, "with -slices: runs of every slice; the cheapest counts")
	levels := flag.String("levels", "", "with -slices: only these stages, for example 1,12")
	profile := flag.String("profile", "", "with -slices: write a CPU profile by JavaScript function to this file")
	flag.Parse()
	root := "../.."
	if flag.NArg() > 0 {
		root = flag.Arg(0)
	}
	bundle, err := os.ReadFile(filepath.Join(root, "dist/arcade-sim.server.js"))
	must(err)
	cases, err := os.ReadFile(filepath.Join(root, "qa/server-sim-cases.js"))
	must(err)
	names, err := filepath.Glob(filepath.Join(root, "qa/golden/story-*.json"))
	must(err)
	sort.Strings(names)
	golden := regexp.MustCompile(`story-\d+\.json$`)
	goldens := "["
	for i, name := range names {
		if !golden.MatchString(name) {
			continue
		}
		text, err := os.ReadFile(name)
		must(err)
		if i > 0 {
			goldens += ","
		}
		goldens += string(text)
	}
	goldens += "]"
	fuzz, err := os.ReadFile(filepath.Join(root, "qa/golden/fuzz.json"))
	must(err)
	program, err := goja.Compile("arcade-sim.server.js", string(bundle), true)
	must(err)
	if *slices {
		measureSlices(program, goldens, *levels, *rounds, *profile)
		return
	}

	vm := goja.New()
	start := time.Now()
	must(vm.Set("__now", func() float64 { return float64(time.Since(start).Nanoseconds()) / 1e6 }))
	must(vm.Set("__goldens", goldens))
	must(vm.Set("__fuzz", string(fuzz)))
	loadStart := time.Now()
	loadBundle(vm, program, string(cases))
	loadMs := float64(time.Since(loadStart).Microseconds()) / 1000
	out, err := vm.RunString(`JSON.stringify((function () {
		var r = runServerSimCases(ArcadeSim, JSON.parse(__goldens), JSON.parse(__fuzz), __now);
		var replay = {}, max = 0, sum = 0, n = 0, failures = [];
		for (var i = 0; i < r.results.length; i++) {
			var x = r.results[i];
			if (!x.pass) failures.push(x);
			if (x.ms !== undefined) { replay[x.name.replace('golden ', '')] = x.ms; max = Math.max(max, x.ms); sum += x.ms; n++; }
		}
		return { version: ArcadeSim.ARCADE_SIM_VERSION, header: ARCADE_SIM_VERSION, passed: r.passed, failed: r.failed,
			failures: failures, replayMs: { perGolden: replay, max: max, mean: Math.round(sum / n * 10) / 10 } };
	})())`)
	must(err)
	var report map[string]any
	must(json.Unmarshal([]byte(out.String()), &report))
	report["kind"] = "story-replay-goldens-goja"
	report["bundleLoadMs"] = loadMs
	resumed, wrong := resumeElsewhere(program, goldens)
	ratio, dear := claimCost(program, goldens)
	wrong = append(wrong, dear...)
	report["resumedInAnotherRuntime"] = resumed
	report["hugeClaimCost"] = fmt.Sprintf("%.3f", ratio)
	report["sliceFailures"] = wrong
	status := "passed"
	if report["failed"].(float64) > 0 || report["version"] != report["header"] || len(wrong) > 0 {
		status = "failed"
	}
	report["status"] = status
	text, _ := json.MarshalIndent(report, "", " ")
	fmt.Println(string(text))
	if status != "passed" {
		os.Exit(1)
	}
}
