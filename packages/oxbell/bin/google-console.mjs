#!/usr/bin/env node
// Optional Stagehand 4 SDK helper: deterministic navigation only, no model calls.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { googleConsoleSteps, googleSetupGuide } from '../dist/google/setupGuide.js';

export async function guideConsole({ project, open = false }, deps = {}) {
  const steps = googleConsoleSteps(project);
  const print = deps.print ?? console.log;
  if (!open) { print(googleSetupGuide(project)); return; }
  if (!(deps.interactive ?? (process.stdin.isTTY && process.stdout.isTTY))) throw new Error('Use --open in a local interactive terminal; manual steps: oxbell google setup.');
  const load = deps.load ?? (async () => {
    // Stagehand 4 is import-only. Its published export is dist/index.mjs.
    // Load only from the trusted helper directory the operator opted into.
    return import(pathToFileURL(resolve(process.cwd(), 'node_modules/@browserbasehq/stagehand/dist/index.mjs')).href);
  });
  const readline = deps.ask ? undefined : createInterface({ input: process.stdin, output: process.stdout });
  const ask = deps.ask ?? (text => new Promise((resolve, reject) => {
    const cancel = () => reject(new Error('Console guide cancelled.'));
    readline.once('SIGINT', cancel);
    readline.once('close', cancel);
    readline.question(text).then(resolve, reject).finally(() => {
      readline.off('SIGINT', cancel);
      readline.off('close', cancel);
    });
  }));
  let browser;
  try {
    print('This guide opens a fresh local Chrome window. You choose accounts, projects, settings and consent. It does not inspect pages, take screenshots, read downloads, or call an AI model.');
    if ((await ask('Open the browser? Type open, or anything else to stop: ')).trim() !== 'open') return;
    const { localBrowser } = await load();
    if (typeof localBrowser?.launch !== 'function') throw new Error('This guide needs Stagehand 4. Use the manual guide if unavailable.');
    browser = await localBrowser.launch({ headless: false });
    const [page] = await browser.context.pages();
    if (!page) throw new Error('No browser page is available.');
    for (const step of steps) {
      print(`${step.title}\n${step.instruction}\n${step.url}`);
      if ((await ask('Type next to open this page, or anything else to stop: ')).trim() !== 'next') return;
      await page.goto(step.url);
    }
    await ask('Finish any manual work and save your downloaded client JSON privately. Press Enter to close the helper: ');
    print('Continue: oxbell setup --credentials /path/to/client_secret.json');
  } finally {
    readline?.close();
    await browser?.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { project: { type: 'string' }, open: { type: 'boolean' } } });
    await guideConsole(values);
  } catch {
    console.error('Console guide could not finish. For --open, use Node.js 22.18+, install Chrome and @browserbasehq/stagehand@4 in a trusted current directory, then use a local terminal. Manual path: oxbell google setup.');
    process.exitCode = 1;
  }
}
