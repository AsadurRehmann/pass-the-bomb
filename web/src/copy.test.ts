import { afterEach, expect, it, vi } from 'vitest';
import { copyText } from './copy.ts';

afterEach(() => vi.unstubAllGlobals());

// A pretend page with only what the old way of copying needs.
function page(oldWayWorks: boolean | 'throws') {
  const box = { value: '', style: {}, setAttribute() {}, select() {}, setSelectionRange() {}, remove: vi.fn() };
  const execCommand = vi.fn(() => { if (oldWayWorks === 'throws') throw new Error('blocked'); return oldWayWorks; });
  vi.stubGlobal('document', { createElement: () => box, body: { append() {} }, activeElement: null, execCommand });
  return { box, execCommand };
}

it('uses the clipboard when the browser allows it', async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const { execCommand } = page(true);
  expect(await copyText('KTMW')).toBe(true);
  expect(writeText).toHaveBeenCalledWith('KTMW');
  expect(execCommand).not.toHaveBeenCalled();
});

it('tries the old way when the clipboard is blocked or missing', async () => {
  for (const clipboard of [undefined, { writeText: async () => { throw new Error('NotAllowedError'); } }]) {
    vi.stubGlobal('navigator', { clipboard });
    const { box } = page(true);
    expect(await copyText('KTMW')).toBe(true);
    expect(box.value).toBe('KTMW');
    expect(box.remove).toHaveBeenCalled();
  }
});

it('admits it when nothing worked, so the page can show the text instead', async () => {
  vi.stubGlobal('navigator', {});
  for (const result of [false, 'throws'] as const) {
    const { box } = page(result);
    expect(await copyText('KTMW')).toBe(false);
    expect(box.remove).toHaveBeenCalled();
  }
});
