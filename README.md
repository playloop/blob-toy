# Blob Toy

A tiny browser toy. Hold to squish the blob, let go to launch it. It sticks to
whatever it lands on and slowly slides off. The longer you squish, the bigger
the jump, but the looser the grip, so a big jump can ricochet off a wall or two
before it sticks.

The blob is a soft body: a ring of points held together by springs, a pressure
term that keeps its area, and a light pull back to its round shape. The squash,
the stretch and the wobble all come out of that simulation.

## Play it locally

No build step. Serve the folder and open it in a browser:

```bash
npx serve .
```

Hold the mouse, a finger or Space to squish. Aim with the pointer. Press on or
near the blob to jump straight up. M mutes the sound.

## Follow along

The prompts from episode 1 are in [prompts/01-from-pinball-to-a-blob.md](prompts/01-from-pinball-to-a-blob.md),
in order. Start from an empty folder, run them in Claude Code one at a time, and
compare what you get with the end tag:

```bash
git checkout ep01-end    # the toy at the end of episode 1
```

## The mock skill

The mocks in episode 1 came from a skill I use every time something needs a look. It's in this
repo at [.claude/skills/mock/](.claude/skills/mock/SKILL.md), so if you open the folder in Claude
Code you can type `/mock`. It writes a short brief, looks at three real references, builds one
HTML file, checks it for the usual AI design tells with `ui-tells.mjs`, and then stops until you
say yes. You can run the checker on its own too:

```bash
node .claude/skills/mock/ui-tells.mjs mock/look-directions.html
```

## How it is built

- `src/sim.js` is the whole game as a pure simulation with a fixed step. The
  same inputs always give the same result, at any frame rate.
- `src/render.js` and `src/world.js` draw it. `src/audio.js` plays sounds from
  events the simulation reports.
- `./shot` renders any moment of a scripted run to a PNG with no window, which
  is how every frame was checked.
- `test/` runs with `node --test`, including a replay of a real first play.
- `mock/look-directions.html` holds the three whole-level looks the room was
  picked from.

## Credits

Sounds: CC0 recordings, listed file by file in `audio/CREDITS.md`.
Font: Fredoka, SIL Open Font License 1.1, see `fonts/CREDITS.md`.
