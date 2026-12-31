import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guideConsole } from '../bin/google-console.mjs';

function fixture(answers = ['open', ...Array(10).fill('next'), '']) {
  const calls = [];
  const browser = { context: { pages: async () => [{ goto: async url => calls.push(['goto', url]) }] }, close: async () => calls.push(['close']) };
  return { calls, print: () => {}, interactive: true, ask: async () => answers.shift() ?? '', load: async () => ({ localBrowser: { launch: async options => { calls.push(['launch', options]); return browser; } } }) };
}
test('manual mode loads no browser and changes no settings', async () => {
  const deps = fixture();
  await guideConsole({ project: 'sample-project' }, deps);
  assert.deepEqual(deps.calls, []);
});
test('does not import a package before both opt-ins', async () => {
  const deps = fixture(['stop']);
  let loaded = false;
  deps.load = async () => { loaded = true; throw new Error('must not import'); };
  await guideConsole({}, deps);
  await guideConsole({ open: true }, deps);
  assert.equal(loaded, false);
});
test('opens only known console pages; all settings and consent remain manual', async () => {
  const deps = fixture();
  await guideConsole({ project: 'sample-project', open: true }, deps);
  assert.deepEqual(deps.calls[0], ['launch', { headless: false }]);
  const pages = deps.calls.filter(([action]) => action === 'goto');
  assert.equal(pages.length, 10);
  for (const [, url] of pages) {
    assert.equal(new URL(url).origin, 'https://console.cloud.google.com');
    assert.equal(new URL(url).searchParams.get('project'), 'sample-project');
  }
  assert.deepEqual(deps.calls.at(-1), ['close']);
});
test('cancellation closes the local browser and never advances a page', async () => {
  const deps = fixture(['open', 'stop']);
  await guideConsole({ open: true }, deps);
  assert.deepEqual(deps.calls, [['launch', { headless: false }], ['close']]);
});
test('failure closes the browser; no consent or credential code runs', async () => {
  const deps = fixture();
  let count = 0;
  deps.ask = async () => { if (count++) throw new Error('cancelled'); return 'open'; };
  await assert.rejects(guideConsole({ open: true }, deps), /cancelled/);
  assert.deepEqual(deps.calls.at(-1), ['close']);
});
test('rejects noninteractive opening and project URL injection before launch', async () => {
  const deps = fixture();
  await assert.rejects(guideConsole({ open: true }, { ...deps, interactive: false }), /interactive/);
  await assert.rejects(guideConsole({ open: true, project: 'bad?redirect=evil' }, deps), /project ID/);
  assert.deepEqual(deps.calls, []);
});
