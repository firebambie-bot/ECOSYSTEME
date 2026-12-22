import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

/** Runs `script` once per job in worker threads and returns results in order. */
export async function runAll<Job, Result>(script: string, jobs: Job[]): Promise<Result[]> {
  const results: Result[] = [];
  let next = 0;
  const lane = async (): Promise<void> => {
    while (next < jobs.length) {
      const at = next++;
      results[at] = await new Promise<Result>((resolve, reject) => {
        const worker = new Worker(new URL(script), { workerData: jobs[at] });
        worker.once('message', resolve);
        worker.once('error', reject);
      });
    }
  };
  await Promise.all(Array.from({ length: availableParallelism() }, lane));
  return results;
}
