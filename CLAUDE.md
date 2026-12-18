# BlobToy

## The toy

A jelly blob in a root grotto (look direction B, `mock/look-directions.html`). Hold to squish it against whatever it is stuck to; let go to launch it toward the
pointer (Space alone launches straight off the surface). While you hold, a dotted arc shows where it will go.
A press on or right beside the blob (within 3 radii) launches up off the surface, leaning toward the side you
pressed; further away it aims at the pointer. It sticks to anything it lands on, then slowly slides down walls
and drops off ceilings. Squishing longer jumps further but leaves a looser grip, and a hot blob ricochets:
restitution grows with heat (0 for a small hop, up to 0.55 at full), so a big launch pings off a surface or two,
squashing on each hit, then sticks. The feel is math, cited in `src/sim.js`: one squash spring (zeta 0.4, 6 Hz)
set by each hit, stretch along the velocity in flight, a wind-up of 3 steps before the pop, suction on contact,
a teardrop drag while sliding, goo strands that stretch and snap with droplets, a wet trail that fades, a 2 to 4
frame hit-stop and a small camera kick on hard hits (off with reduced motion). Step 1 of a prototype: the one verb and a room to play it in. No levels,
goals, score or menus yet. The aim is that the verb feels good and looks good.

Code: `src/sim.js` is the rules (pure, fixed step 1/120 s, no DOM, no clock, no Math.random; the same seed and
inputs always give the same state). The physics formulation is cited at its top. `SIM.preview(s)` is the
trajectory arc. `src/world.js` paints the grotto once into cached layers (back, beam, surf, below, shade, fg),
lit by one light with soft shadows, with painted strokes and grain; `src/render.js` composites them and draws
everything that moves (swaying roots, the breathing beam, mist, motes, the stream, the blob and its goo) from the
state and its clock, and never changes the state. `src/audio.js` plays CC0 sounds from the sim's events
(`audio/sounds.json`, credits in `audio/CREDITS.md`). The hint line's face is bundled (`fonts/`, OFL, `fonts/CREDITS.md`). `src/main.js` wires input, the hit-stop driver and the mute
button (M toggles). Collision stays plain rectangles: the
rect's `kind` only picks how it is drawn. Tests: `node --test`. `test/runs/` holds real play runs that the tests
replay (`test/replay.js`). Look brief, references and token sheet: `docs/look.md`.

## The colour rule

The blob is the only saturated colour (mint `#58e39a`, lit core `#8ef2bd`, mid `#2fb878`, light `#e6fff1`).
Everything else is cool limestone (`#7d8ba0` / `#73829a` / `#8794a8`, frame `#56627a`, boulder `#a4afc0`, outside
`#0a0d12`) with desaturated materials (root `#6a5653`, pale fungus `#eee5d7`, lichen `rgba(214,200,150,.75)`, water
`#1f2a3c`, never moss green). The one light is daylight through a crack in the roof (`SIM.LANTERN`, x 372 y 10,
cool `#d6e6ff`): the light, the beam, the rims, the blob's highlight and rim, its wall shadow and the motes all
come from it. No glows that do not come from it. In
greyscale the blob must be the brightest mass in the frame. No UI chrome beyond the small mute button: charge and aim are read off the blob
(squash, eyes squeezing shut, pupils, tremble) and the preview arc; the one hint line disappears at the first
squish.

## The one command

```
./shot --at <seconds> [--hold <t0:t1[@x/y],...>] [--aim <x,y>] [--seed <n>] [--scale <n>] --out <file.png>
./shot ... --frames <count> [--fps <n>] --out <dir/name.png>      (name-000.png, name-001.png, ...)
./shot ... --layer back|beam|surf|below|shade|fg --out <file.png>   (one cached layer on magenta, to debug)
./shot ... --w 1170 --h 2532 --scale 1.95                         (a phone-shaped canvas: shows the stream below)
./shot ... --reduced 1                                             (as with prefers-reduced-motion)
```

Runs the toy in headless Chrome (no window), plays the scripted holds to the moment given and saves that frame
(600 x 900 world units at `--scale`, default 1.2 = 720 x 1080). Aim points are world units, y down. A hold with
no aim launches along the surface normal. `--at` is sim time; a `--frames` sequence then runs wall time through
the play driver, so hit-stop frames show. Useful scripts: `--hold 0.5:3@450/560 --at 1` (charging, preview arc
toward the boulder), `--hold 0.5:1.0@30/300` (catches the bracket fungus tip at 1.24 s, drops off at 2.22 s),
`--hold 0.5:0.9@20/600` (onto the left wall at 1.33 s, slides down to the floor at 2.57 s),
`--hold 0.5:1.0@420/600` (hangs under the right boulder from 1.37 s, peels with a strand at 1.83 s),
`--hold 0.5:1.2@500/100` (ricochet: off the boulder at 1.51 s, the floor at 1.85 s, sticks at 2.42 s),
`--hold 0.5:0.85` (floor landing at 1.89 s, no bounce). Find new ones with the sim in node, not by guessing.

## What done means

You ran it, you looked at it, you show me.

1. Ran it: `node --test`, then `./shot` for every moment your change touches (rest, charge, flight, landing,
   wall slide, ceiling hang, ricochet), plus a `--frames` sequence for anything that moves.
2. Looked at it: open every PNG. The blob is small in a full frame: crop and zoom around it to judge the
   squash and the face. Check a greyscale copy too. Say what is wrong. Passing tests is not looking.
3. Show me: give the paths. Never claim it feels good: only someone playing it can say that.

Shots go in `~/.agent-out/verify/<date>/blob-toy/`. Commit with explicit file paths, never `git add .`.
