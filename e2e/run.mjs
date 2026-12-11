// npm run e2e [name…]   Builds nothing: run `npm run build` first.
import { chrome, startApp } from "./lib.mjs";
import { makeStatements } from "./statements.mjs";

const names = process.argv.slice(2).length ? process.argv.slice(2) : ["auth", "money", "bills", "notifications", "stability", "newyear", "habits", "feedback"];
const statements = await makeStatements();
let failed = 0;
for (const name of names) {
  const suite = await import(`./${name}.mjs`);
  const app = await startApp(suite.now);
  const browser = await chrome();
  console.log(name);
  try {
    const people = await suite.default({ app, browser, statements, step: (t) => console.log(`  ✓ ${t}`) });
    const errors = people.flatMap((x) => x.errors).filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e));
    if (errors.length) throw new Error(`Browser errors:\n${errors.join("\n")}`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${e.stack.replace(/\n(?!\s+at )/g, " | ").slice(0, 900)}\n${app.log.join("").split("\n").filter((l) => /rror|⨯/.test(l)).slice(-6).join("\n")}`);
  }
  await browser.close();
  await app.stop();
}
process.exit(failed ? 1 : 0);
