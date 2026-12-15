# Euclid

**A Euclidean rhythm box.**

Four voices, four orbits. Each voice spreads its hits as evenly as it can around a ring of its own length, then plays them on a drum kit synthesised in the browser. Change a ring's size and the whole groove drifts.

[**Open Euclid →**](https://kasyou.github.io/euclid/) &nbsp;·&nbsp; [Report an issue](https://github.com/Kasyou/euclid/issues)

![Euclid, four concentric step rings with glowing hits around a serif E(3, 8) readout](preview.png)

## The idea

A Euclidean rhythm distributes *k* hits as evenly as possible across *n* steps. The classic example is E(3, 8) — `x..x..x.` — the tresillo, a 3 + 3 + 2 pattern found in music all over the world. E(5, 8) gives the cinquillo, E(7, 12) a bell pattern, and so on.

In Euclid, each of the four voices has its own ring:

- **Kick** — a round sine thump with a short click transient.
- **Rim** — a bright triangle partial cluster: woodblock / clave.
- **Clap** — three quick noise slaps and a band-passed tail.
- **Hat** — a high-passed noise tick.

Each ring is set by three numbers:

- **Steps** *n* (2–16): how many 8th-note steps make up the voice's loop.
- **Hits** *k* (0–*n*): how many of those steps sound.
- **Shift** *rot*: rotate the pattern clockwise around the ring.

Because the rings can have different lengths, their composite pattern repeats only after the least common multiple of all four lengths. With 8 · 12 · 6 · 12 that is 24 steps; with Prime orbits (5 · 7 · 9 · 11) one full cycle is 3,465 steps and takes over sixteen minutes at 104 BPM.

## Presets

| Preset | Note | Idea |
| --- | --- | --- |
| **Tresillo** | 3 + 3 + 2 | Kick on E(3, 8), Rim backbeat, Clap on beat 3, offbeat Hats. |
| **Cinquillo** | 5 + 3 + 2 | Rim takes E(5, 8) against a two-hit Kick. |
| **Bembé** | 7 in 12 | A 12-step bell pattern on the Rim with a rolling Kick and Hats. |
| **Cross-rhythm** | 8 · 12 · 6 · 12 | Four ring lengths interlocking over a 24-step composite cycle. |
| **Prime orbits** | 5 · 7 · 9 · 11 | Four prime-length rings that drift against each other for 3,465 steps. |

**Shuffle** scatters a new set of orbits within sensible ranges and picks a fresh rotation for every voice.

## How to use it

- **Play / Stop** starts and stops the clock. `Space` does the same.
- **Tempo** runs from 60 to 200 BPM, where a step is one 8th note (two steps per beat).
- **Swing** delays every odd step by up to 60% of a step. 0% is straight 8ths; around 33% gives a triplet lilt.
- **Click a ring** (or the dot and name on a voice card) to inspect that voice in the centre of the plate: its formula E(*k*, *n*), its pattern as `x` and `·`, and its colour.
- **Mute** silences a voice without removing its ring. The ring stays visible, dimmed.
- **− / +** beside Steps, Hits and Shift edit the selected voice live, even while playing. The active preset chip clears into a custom mix.
- **Hover** a ring to preview its readout without changing the selection.

The panel footer shows the composite cycle length and its duration in real time.

## Under the hood

- **Bjorklund's algorithm** builds each pattern: *k* ones in front and *n − k* zeros behind are paired and merged repeatedly until one remainder remains. Rotating right by *rot* steps gives the final ring.
- **Look-ahead scheduler**: a 25 ms timer schedules every tick that falls inside the next 140 ms using the Web Audio clock, so jitter never reaches the sound. When the tab is hidden the look-ahead stretches to 1.6 s so throttled timers do not break the beat.
- **Swing** offsets odd ticks by `swing × step`, giving alternating long and short intervals. Changing tempo or swing while playing re-anchors the grid at the next unscheduled tick without dropping or doubling a tick.
- **Synthesis**: a sine kick with pitch drop and click, a three-partial triangle rim with a noise tick, a multi-burst band-passed noise clap, and a high-passed noise hat. Everything runs through a compressor and a short convolution reverb whose impulse is generated in code. A per-session gain stage closes cleanly on Stop so no queued note leaks past the button.
- **Rendering**: a 1000 × 1000 canvas draws a star field, an astrolabe rim, concentric guide circles, step dots with pre-rendered radial halos, pulsing rings on each hit, and playheads with fading trails interpolated between scheduled ticks.
- **Type & colour**: local serif, sans and mono stacks; amber, coral, lilac and mint voices on a deep navy plate.
- No dependencies, no samples, no fonts to download, no network calls.

## Run it locally

```bash
python -m http.server 4179
```

Open <http://localhost:4179>. Opening `index.html` directly also works. Browsers only allow audio after a click, so press **Play** first.

## Project layout

```
euclid/
├── index.html      # header, orbit plate, clock/pattern/voice panel
├── styles.css      # night-observatory palette, sliders, voice cards
├── app.js          # Bjorklund, synth voices, transport, canvas renderer
├── favicon.svg
├── preview.png
└── LICENSE
```

## License

MIT — see [LICENSE](LICENSE). Make a groove.
