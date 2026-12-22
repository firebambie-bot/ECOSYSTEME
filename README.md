# Écosystème

**A tiny world under the microscope, in your browser.** Creatures are born, eat, breed, mutate and die. Nobody scripts their evolution: it emerges from natural selection. When something interesting happens, share that exact world with a link.

![A world after eight minutes: green grazers, spiny hunters, charts of the population, and the study card of one hunter with its ancestors](docs/screenshot.jpg)

**[Open the live world](https://firebambie-bot.github.io/ECOSYSTEME/)** (in English or French)

## What you can do

- Drag to move, scroll or pinch to zoom, space to pause, and run time up to ×20.
- Click a creature to see its genes, its energy and its line of ancestors.
- Feed a spot, cause a drought, or design a species and release it.
- Follow the populations and the average genes on charts.
- Share the world as a link, or save it as a file.

You read a creature's genes on its body. A long tail and a slim body mean speed, big eyes mean long sight, spines and jaws mean a hunter, and the dots inside count its young per litter. Colour does nothing: it only shows who is related to whom.

## Why no strategy always wins

Every advantage costs energy, all the time.

| Gene | What it brings | What it costs per second |
| --- | --- | --- |
| Size *s* | Bigger reserve and bites, bigger prey | 0.4 × s^1.5 |
| Speed *v* | Catching and escaping | 0.5 × s × (current speed)² + 0.1 × v² |
| Vision *w* | Seeing food and danger from further away | 0.15 × w² |
| Diet *d* | 0 eats plants, 1 eats meat | Nothing, but an omnivore gets only 35% from each |
| Fecundity | More young per litter | The same energy split between them |

Every creature also pays 0.2 per second just to exist. A strategy that spreads eats away its own food: too many grazers strip the ground, too many hunters run out of prey. Tall plants hide grazers, so a rare prey can recover. All the numbers are in [`rules.ts`](src/engine/rules.ts).

## Does it work?

These figures come from the scripts in this repository, so you can check them.

- **Worlds last.** All 20 test seeds still had both grazers and hunters after 30 simulated minutes, and none exploded. So did 20 other seeds that were not used for tuning. (`npm run trials`)
- **Evolution is real.** After 20 minutes over 12 seeds, grazers gained about 12 mutation steps of speed in worlds with hunters, and about 7 without. Colour, which nothing selects, moved by less than 1. (`npm run evolution`)
- **The same link gives the same world, to the last bit.** Tests check it in Node, and CI replays a reference world in Chromium, Firefox and WebKit.

To measure your own machine, open the site with `?bench` for a crowded world, or press `p` for the counters.

## How sharing works

The engine is deterministic: a seeded generator, a fixed time step, and only arithmetic that gives the same result everywhere (no `Math.sin` or `Math.pow`). A link therefore needs no server. It holds the seed, the settings and your actions with their dates, and the browser that opens it replays everything. It also holds a fingerprint of the expected result, so the site can tell you if the replay ever differs.

For a world too old to replay quickly, a file holds the full state and opens at once.

Until version 1.0 the rules may still change, and links made with older rules will then stop working, with a clear message.

## Run it yourself

You need Node 22.18 or later. The site has no runtime dependency; TypeScript and Vite are only used to build it.

```sh
npm install
npm run dev        # the site, at http://localhost:5173
npm test           # engine, links and files
npm run trials     # 20 worlds without display
npm run evolution  # poor, rich and hunter-free worlds compared
npm run bench      # cost of one engine tick
npm run build      # static site in dist/
```

## Inside

| Folder | Role |
| --- | --- |
| `src/engine` | The simulation. Knows nothing about the page or the clock. |
| `src/sim` | Runs the engine in a worker, remembers ancestors, prepares frames. |
| `src/share` | Link and file formats. |
| `src/view` | WebGL2 drawing: one draw call for all creatures. |
| `src/ui` | Controls, charts and texts. |

If you change the rules, bump `RULES_VERSION` and the reference fingerprint in `test/golden.ts`. Ideas for later are in the [roadmap](ROADMAP.md).

## License

[MIT](LICENSE)
