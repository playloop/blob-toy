# Episode 1: from a pinball idea to a blob toy

These are the prompts from episode 1, in the order I typed them into Claude Code.
They are cleaned up from how I first typed them: typos, casing and punctuation
are fixed and the filler is cut, but the asks are the same. Run them one at a
time and wait for each to finish before the next. Play what it makes between
prompts. Your agent will not hand back the same game I got, and that is fine.

The episode starts from an empty folder. `ep01-end` is where mine ended up:

```bash
git checkout ep01-end    # the toy at the end of the episode
```

## Before the prompts (once)

1. Make an empty folder and open Claude Code in it.
2. For the sound prompts, the agent needs a source of CC0 sounds. I use a free
   Freesound API key. Kenney's packs and OpenGameArt entries marked CC0 work
   too. Ask the agent to check the license on every file and list each one in
   a credits file.

## Part 1: a toy, starting from something I liked

One job: get ideas, not code.

```text
Let's create a toy. I liked pinball growing up, so let's go back and forth on how we could make a pinball game different. List out the ideas, and I'll pick one or ask you to keep going.
```

```text
None of these. I was thinking the visuals would be a lot better. You mentioned speed is your score, the ball catches on fire and it can break. What visuals would match that? Think of a theme we could go with.
```

```text
I think a meteor coming in would be more fun. Let's get a mockup of that.
```

```text
It's looking a little better. Do a judge loop pass and really turn up the visuals. I want it to feel more like a pinball machine. Research what real pinball tables look like, then keep judging and fixing until every score is at least 4 out of 5.
```

```text
Reimagine it to look like an electronic pinball machine, with the meteor look.
```

```text
Find CC0 sounds to make it sound like an electronic pinball machine. There are still some mechanical parts in there too.
```

## Part 2: start smaller

One job: take my own advice. A pinball machine has a lot of moving parts, so I
dropped it for something with one.

```text
I think pinball is too big to start with. Let's take our own advice and start simpler: a blob character with something interesting about it. What ideas do you have for a small blob toy we can build and then develop a bit more?
```

I picked the first idea: hold to squish the blob, let go to launch it, and it
sticks where it lands. The longer you squish, the bigger the jump but the
looser the grip.

```text
Let's try number 1.
```

Then play it.

## Part 3: play it, then say what is wrong

One job: tell the agent what you saw, in plain words.

```text
It doesn't bounce around properly. I can't get it off the first section.
```

```text
The level doesn't look good. You can do better than this.
```

```text
Pick a look for how the whole level should look, not one piece at a time. Show me a few complete directions first.
```

I picked B, the root grotto.

```text
B. Make it more satisfying for the blob to stick to things, and make the movement feel better. Also add some CC0 sound effects.
```

```text
Judge loop it until every score is at least 4 out of 5, and check every round against the version I just played so the look doesn't drift.
```

## Off camera

My agent had a few habits set up before the episode, and they did a lot of the
work between prompts. You can ask yours for the same things in its own
instructions file:

- Keep the game rules in a pure simulation with a fixed step, so the same
  inputs always give the same result. That is how the agent replayed my first
  play and found why I could not get off the floor.
- Add a command that renders any moment of the game to a picture, and look at
  the pictures before calling anything done.
- Have a separate agent judge the visuals against a written rubric, and fix
  only what it names.
