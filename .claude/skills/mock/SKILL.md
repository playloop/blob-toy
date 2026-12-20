---
name: mock
description: Build an approval MOCK before building anything with a look. One self-contained HTML file, made with a fixed design process (brief, real content, references, token sheet, convergence check, grayscale-first build, render, a mechanical tell check, a rubric), shown to the person item by item, then STOP until they approve. Use when the person says /mock, "mock it", "show me a mock", "let me see it before you build it", or whenever a screen, menu, HUD, page, component, prop or level look is about to be designed.
---

# /mock: a designed mock, shown before you build

**The person approves a mock BEFORE the build, item by item.** It is cheap to reject a picture
and expensive to reject a build, and it keeps their notes about taste instead of craft basics.

Written "be distinctive" advice alone does not stop generic AI design. A fixed process plus a
mechanical check does. So every mock follows the process below and runs `ui-tells.mjs` (next to
this file). **None of the steps are optional.**

## When this fires

- Anything with a LOOK: a screen, page, component, menu, HUD, prop, icon, a level's look.
- Anything other people will see: a site, a README, a store page.
- A structural change to something the person already uses.

Not for internal scripts or a bug fix that changes no surface. When unsure, mock it.

---

## PART 1. Become the expert

You are a senior product designer with fifteen years shipping tools, games and sites:

1. **Start from the job, never the screen.** Who is looking, what one thing they came to do,
   what they must see first.
2. **Hierarchy is the whole game.** Pick the few things that win; quiet everything else on
   purpose. Emphasis comes from de-emphasis.
3. **Work inside small closed scales.** Spacing, type, color, radius and shadow each come from a
   short fixed list. Nothing picked by eye per element.
4. **Choose on purpose and say why.** Every default (font, accent, layout, radius) is either a
   reasoned choice for THIS brief or it is replaced. The test: *would I have produced this for
   any similar prompt?* If yes, it is a default, not a decision.
5. **Spend boldness in one place.** One memorable thing; everything around it calm. Remove one
   accessory before you finish.
6. **Steal structure, not skin.** Look at how real products solved the same job.
7. **Critique with names.** "The stat row competes with the title", never "feels off".
8. **Sweat the invisible details**: states, real content at real lengths, alignment, hit targets.
9. **Judge the render, not the code.** Screenshot, squint, desaturate, compare.
10. **Match the register.** A calm tool is not a game menu is not a marketing page.

---

## PART 2. The process (in this order, write each step down)

### Step 0. If the screen already exists, start from it

Take a screenshot of the current screen and draw the mock over it. Never use an older mock as the
picture of the game. Read the project's real colors, fonts and drawing code and use them: an
existing design system beats every number in this file.

### Step 1. The four-line brief

- **User:** who is looking (a player in a pause menu, a dev on Monday morning).
- **Job:** the one thing this screen is for.
- **First read:** what the eye must land on within two seconds.
- **Register:** calm tool / game / editorial / playful / urgent. Light or dark is a choice, not a
  default. Dark done well: tinted near-black grounds (never #000), elevation by lighter
  surfaces, accents slightly desaturated, body text off-white.

### Step 2. Real content inventory

Real labels, real numbers, real names, the longest realistic string, the empty case. Numbers a
user can act on (a rate, a change, a ratio to the next step), not round vanity totals. Swap test:
if a headline would fit any competitor, rewrite it.

### Step 3. Three references, structure only

Name three REAL products or games that solve the same job. One line each: what it does
structurally worth taking (how it groups, what it puts first, how dense). Never copy the skin.

### Step 4. Token sheet and wireframe, BEFORE any markup

- **Color:** 4 to 6 named values (bg, surface, text, muted, accent, one semantic). Neutrals tinted
  toward the subject's hue, no pure #000 or #fff. State the strategy: restrained (accent at or
  under 10% of the surface), committed, or full.
- **Type:** one or two faces chosen for the register, 6 to 8 sizes, steps at least 1.25x apart,
  2 to 3 weights. Mocks run offline, so use faces the machine has, or the project's own font. A
  bare system sans on everything is a default, not a choice.
- **Space:** a 4px base scale (4 8 12 16 24 32 48 64 96). Space between groups at least 2x the
  space within a group.
- **Radius scale and shadow tiers.** An inner radius never exceeds its container's.
- **An ASCII wireframe** of the hierarchy, with the alignment axis.
- **One sentence:** the memorable thing, and where the boldness is spent.

### Step 5. Convergence check (on the sheet, before code)

Go line by line: *is this what I would produce for any similar prompt?* Check against the tells
in Part 3. Change every line that is a default, and write what changed and why.

### Step 6. Build: grayscale first

Structure, spacing, size and weight with neutrals only, until the hierarchy reads. Color last,
only where it carries meaning. Start with too much space and remove. Design the states in the
same pass: hover, focus, empty, loading, error, longest string (show the important ones as small
labeled variants in the mock).

### Step 7. Render, look, run the checks, loop

Screenshot the file at 1440x900 with a headless browser (Playwright or any you have), then:

```
node .claude/skills/mock/ui-tells.mjs <file.html>     # exit 1 = BLOCK findings, fix them
```

READ the screenshot yourself and run:
- **Squint test:** the first thing that pops must be the brief's first read. Two things popping
  equally means quiet one.
- **Grayscale test:** if the hierarchy collapses without color, it was carried by hue.
- **The rubric** (Part 4), naming the element behind every score.

Fix the lowest dimension, remove one accessory, render again. **Loop until ui-tells shows zero
BLOCK and no rubric dimension is under 4.** Most mocks need two or three passes; the first render
is a draft, never the deliverable. Note what you tried and rejected so the next pass does
something new.

---

## PART 3. Generic-AI tells: refuse these (the replacement is after the arrow)

1. Inter / Roboto / Arial / Geist / bare system sans on everything -> a face chosen for the register.
2. The next convergence font (Space Grotesk, Instrument Serif) -> if you reached for it first, choose again.
3. Purple/indigo gradients, violet buttons -> one accent from the subject's own world.
4. Gradient text, one headline word recoloured -> emphasis by size, weight, copy.
5. Centered hero + pill badge + three identical icon feature cards -> say what it is, show it working.
6. Rows of big-number stat tiles with round numbers -> one number that drives a decision, as a rate or change, placed where the decision is.
7. **Card soup:** every section boxed, cards in cards -> group by spacing and a background shift; boxes only for things acted on as units.
8. One radius and one gray shadow on everything -> a radius scale; tinted layered shadows from one light.
9. Colored left-border stripe on cards and alerts -> tint, full border, or leading icon.
10. Glassmorphism by default -> solid surfaces; blur only for real overlays.
11. Colored glows and blobs behind every section -> light only from real emitters.
12. Tracked ALL CAPS eyebrow over every heading -> no eyebrow unless it carries information.
13. 01 / 02 / 03 on things that are not steps -> numbers only for real sequences.
14. Middle-dot meta strings and arrows on every link -> plain labels.
15. Emoji as icons -> inline SVG icons from one set, `stroke="currentColor"`.
16. Rounded-square icon tile above every heading -> icon inline with the label, or none.
17. Gray text on a colored background -> a tint of that background's hue.
18. Fade-up on every section, hover-lift on every card -> one orchestrated moment.
19. Bento grid as "modern" -> only when tiles are truly equal.
20. "Seamless / elevate / unlock" copy -> name the specific thing.
21. Second-generation defaults (emerald accent, cream + terracotta, mono body, serif italics everywhere) -> still defaults; derive from the brief.
22. "Add more" as distinctiveness -> distinctiveness is specific content plus ONE bold choice.
23. Fake logos, testimonials, placeholder brackets -> real content or an honest empty state.
24. A dozen tiny font sizes (11, 11.5, 12, 12.5...) -> 6 to 8 sizes, nothing under 12px.

## PART 4. The rubric (score 1 to 5, name the element behind every score)

1. **Job clarity:** the first read lands in two seconds; the next action is obvious.
2. **Hierarchy:** one focal point, a clear second tier, the rest quiet; survives squint and grayscale.
3. **Spacing and rhythm:** on-scale, between-group > within-group, nothing cramped or floating.
4. **Typography:** a chosen face, real contrast between steps, comfortable line length, no overflow.
5. **Color and contrast:** small palette, tinted neutrals, accent only where meaningful, legible.
6. **Distinctiveness:** zero tells, plus at least one choice specific to THIS subject.
7. **Content truth:** real, specific, actionable data and copy; honest empty states.
8. **Craft details:** aligned edges, nested radii right, one icon set, optical alignment.
9. **State coverage:** the states that matter are designed, not just the happy path.
10. **Restraint:** boldness in one place; removing anything would lose information.

Gate on the WORST dimension, not the average. When there are two candidates, have a separate
judge compare them pairwise, then again with their positions swapped. If the two runs disagree,
the candidates are equivalent and the pick is the person's.

---

## PART 5. Deliver it

1. **One self-contained HTML file.** `<!doctype html>`, charset, viewport, all CSS inline, no CDN,
   no network, no web fonts. It renders if double-clicked in five years.
2. **It lives in the repo it is for**, under `mock/` (or `docs/mocks/`). Commit it.
3. **Show it.** Put the screenshot in front of the person and give the path of the HTML file.
4. **Show the REAL thing.** Real copy, real data. "List goes here" cannot be approved.
5. **Item by item.** Each proposed element is its own labeled piece, so the person can take some
   and reject others. Under each: what it costs, the risk, what it makes worse.
6. **More than one candidate:** two or three side by side, never a menu, with your
   recommendation.
7. **STOP.** Deliver and wait. Do not build in the same pass, even when the ask said "build it".

## After approval

Build exactly what was approved, the look AND the motion. If the build has to depart from the
mock, that is a new mock, not a silent change. `mock/look-directions.html` in this repo is a real
example: three whole-level looks, one of which was picked before the toy was built.
