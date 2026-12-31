import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, type GoogleResult, type Profile } from '../google/gwscli.js';
import { googleDoctor, handleGoogleCommand } from './google.js';

let home: string;
beforeEach(async () => { home = await mkdtemp(join(tmpdir(), 'oxbell-google-doctor-')); });
afterEach(async () => { await rm(home, { recursive: true, force: true }); });
function fixture(profile: GoogleResult<Profile> = { ok: true, value: { emailAddress: 'owner@example.com' } }) {
  const call = vi.fn(async (service: string): Promise<GoogleResult<unknown>> => ({ ok: true, value: service === 'docs' ? { content: { title: 'private-content-sentinel' } } : { commentThreads: [] } }));
  return { call, profile: vi.fn(async () => profile), version: vi.fn(async () => ({ ok: true as const, value: '1.0.24.1047115588' })), google: vi.fn((account: string) => ({ account, call })) };
}

describe('Google doctor', () => {
  it('reads a selected file through Docs and Drive without outputting content or making writes', async () => {
    const deps = fixture();
    const result = await googleDoctor({ home, account: 'owner@example.com', file: 'fixture_doc' }, deps);
    expect(result.ok).toBe(true);
    expect(result.checks).toContainEqual({ name: 'drive-comments-read', status: 'ok' });
    expect(deps.call.mock.calls).toEqual([
      ['docs', 'read_doc', { documentId: 'fixture_doc' }],
      ['drive', 'read_file_content', { fileId: 'fixture_doc', includeComments: true }],
    ]);
    expect(JSON.stringify(result)).not.toContain('private-content-sentinel');
    expect(result.limits).toContain('not verified');
    expect(await readdir(home)).toEqual([]);
  });

  it('does not report comments as tested without a file', async () => {
    const deps = fixture();
    const result = await googleDoctor({ home }, deps);
    expect(result.checks).toContainEqual(expect.objectContaining({ name: 'document-comments', status: 'not-tested' }));
    expect(deps.call).not.toHaveBeenCalled();
  });

  it('stops before any file read on a wrong account or sign-in failure', async () => {
    for (const profile of [{ ok: true as const, value: { emailAddress: 'other@example.com' } }, fail('service-disabled', 'private-server-text')]) {
      const deps = fixture(profile);
      const result = await googleDoctor({ home, account: 'owner@example.com', file: 'fixture_doc' }, deps);
      expect(result.ok).toBe(false);
      expect(deps.call).not.toHaveBeenCalled();
      expect(JSON.stringify(result)).not.toContain('private-server-text');
    }
  });

  it('fails without mutating broken or conflicting saved records', async () => {
    await mkdir(join(home, 'google'));
    const path = join(home, 'google', 'hub.json');
    await writeFile(path, '{broken');
    const deps = fixture();
    expect((await googleDoctor({ home }, deps)).ok).toBe(false);
    expect(await readFile(path, 'utf8')).toBe('{broken');
    expect(deps.profile).not.toHaveBeenCalled();
    await writeFile(path, JSON.stringify({ account: 'other@example.com', id: 'fixture_doc', filled: true }));
    expect((await googleDoctor({ home, account: 'owner@example.com' }, deps)).ok).toBe(false);
    expect(deps.profile).not.toHaveBeenCalled();
  });

  it('reports unsupported file comments instead of an empty successful result', async () => {
    const deps = fixture();
    deps.call.mockImplementation(async () => ({ ok: true, value: { commentsNotSupported: true } }));
    const result = await googleDoctor({ home, file: 'fixture_file' }, deps);
    expect(result.checks).toContainEqual(expect.objectContaining({ name: 'drive-comments-read', status: 'failed' }));
  });

  it('provides an offline setup path and rejects dangerous or invalid options', async () => {
    const deps = fixture();
    const print = vi.fn();
    const error = vi.fn();
    expect(await handleGoogleCommand(['setup', '--project', 'sample-project', '--json'], { home, dependencies: deps, print, error })).toBe(0);
    const guide = JSON.parse(print.mock.calls[0][0]).guide;
    expect(guide).toContain('drivemcp.googleapis.com');
    expect(guide).toContain('@googleworkspace/gwscli');
    for (const args of [['doctor', '--file', 'https://docs.google.com/'], ['setup', '--open'], ['console', '--open', '--json'], ['doctor', '--account', 'bad'], ['setup', '--project', 'bad?redirect=evil'], ['doctor', '--file', 'one', '--file', 'two']]) {
      expect(await handleGoogleCommand(args, { home, dependencies: deps, print, error })).toBe(2);
    }
    expect(deps.profile).not.toHaveBeenCalled();
    expect(deps.version).not.toHaveBeenCalled();
    expect(await readdir(home)).toEqual([]);
  });
});
