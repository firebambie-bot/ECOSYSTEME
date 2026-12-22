/**
 * Runs the reference world in Chromium, Firefox and WebKit and checks that all
 * reach the same fingerprint as Node. Needs Playwright, which is not a
 * dependency of the project: `npm i --no-save playwright`.
 * Usage: node scripts/browsers.ts [chromium] [firefox] [webkit]
 */
import { createServer } from 'vite';
import { GOLDEN } from '../test/golden.ts';

const { default: playwright } = await import('playwright' as string);
const names = process.argv.length > 2 ? process.argv.slice(2) : ['chromium', 'firefox', 'webkit'];
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' });
await server.listen();
let failed = false;
for (const name of names) {
  const browser = await playwright[name].launch();
  const page = await browser.newPage();
  // An asset path, so that the page itself does not start the app.
  await page.goto('http://localhost:5199/src/ui/i18n.ts');
  const got: string = await page.evaluate(async ({ seed, actions, ticks }: typeof GOLDEN) => {
    const { World } = await import('/src/engine/index.ts' as string);
    return new World({ seed }, actions).run(ticks).fingerprint();
  }, GOLDEN);
  const same = got === GOLDEN.fingerprint;
  failed ||= !same;
  console.log(`${name} ${browser.version()}: ${got} ${same ? 'identical' : `differs from ${GOLDEN.fingerprint}`}`);
  await browser.close();
}
await server.close();
process.exit(failed ? 1 : 0);
