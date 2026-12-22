import type { Reply, Request } from './protocol.ts';
import { Simulation } from './simulation.ts';

let sim: Simulation | null = null;
/** Changes with every new world, so that an abandoned replay stops. */
let run = 0;

function reply(message: Reply, transfer: Transferable[] = []): void {
  self.postMessage(message, { transfer });
}

function announce(matches: boolean | null): void {
  sim!.markSent();
  reply({
    type: 'ready',
    settings: sim!.world.settings,
    actions: sim!.world.history,
    samples: sim!.samples,
    matches,
  });
}

/** Replays in short bursts, so that messages still get through. */
async function replay(target: Simulation, tick: number, mine: number): Promise<boolean> {
  const started = performance.now();
  while (target.world.tick < tick) {
    const burst = performance.now();
    while (target.world.tick < tick && performance.now() - burst < 100) target.step();
    const elapsed = performance.now() - started;
    target.tickMs = elapsed / target.world.tick;
    reply({
      type: 'progress',
      tick: target.world.tick,
      of: tick,
      secondsLeft: ((tick - target.world.tick) * target.tickMs) / 1000,
    });
    await new Promise((resolve) => setTimeout(resolve));
    if (run !== mine) return false;
  }
  return true;
}

async function handle(request: Request): Promise<void> {
  switch (request.type) {
    case 'create': {
      const mine = ++run;
      const next = Simulation.create(request.settings, request.actions);
      if (!(await replay(next, request.tick, mine))) return;
      sim = next;
      announce(request.fingerprint === null ? null : sim.world.fingerprint() === request.fingerprint);
      break;
    }
    case 'open':
      run++;
      sim = Simulation.open(request.saved);
      announce(null);
      break;
    case 'advance': {
      if (!sim) return;
      const start = performance.now();
      const frame = sim.advance(request.ticks, request.recycle);
      if (request.ticks > 0) {
        const cost = (performance.now() - start) / request.ticks;
        sim.tickMs += (cost - sim.tickMs) * (sim.tickMs === 0 ? 1 : 0.05);
      }
      reply({ type: 'frame', frame }, [frame.creatures.buffer, frame.plants.buffer]);
      break;
    }
    case 'act':
      sim?.act(request.action);
      break;
    case 'select':
      if (sim) sim.selected = request.id;
      break;
    case 'recipe':
      if (sim) {
        const recipe = sim.recipe();
        reply({ type: 'recipe', recipe, replaySeconds: (recipe.tick * sim.tickMs) / 1000 });
      }
      break;
    case 'save':
      if (sim) reply({ type: 'saved', saved: sim.save() });
      break;
  }
}

self.onmessage = (event: MessageEvent<Request>) => {
  handle(event.data).catch((error: unknown) => reply({ type: 'failed', message: String(error) }));
};
