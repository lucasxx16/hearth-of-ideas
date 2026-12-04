// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { DesktopImp } from '../../src/desktop/DesktopImp';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, '__TAURI__');
});

it('turns on native input for the sleeping pet, wakes on click, then restores idle input', async () => {
  const invoke = vi.fn(async () => undefined);
  Object.defineProperty(window, '__TAURI__', { configurable: true, value: { core: { invoke } } });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, text: async () => '000.png\t290\t108\t143\t131' })));
  vi.stubGlobal('Image', class { src = ''; async decode() {} });
  const { container, getByRole, queryByRole } = render(<DesktopImp />);
  const name = /Wake the Contract Imp/;
  const pet = () => container.querySelector('[data-desktop-imp]')?.getAttribute('data-desktop-imp');
  await waitFor(() => expect(invoke.mock.calls).toContainEqual(['set_imp_clickable', { active: true }]));
  vi.useFakeTimers();
  const now = vi.spyOn(performance, 'now');
  now.mockReturnValue(100);
  fireEvent.click(getByRole('button', { name }));
  expect(pet()).toBe('reaction');
  act(()=>window.dispatchEvent(new CustomEvent('hearth:imp-demo',{detail:'reaction'})));
  expect(pet()).toBe('reaction');
  expect(queryByRole('button', { name })).toBeNull();
  expect(invoke).toHaveBeenLastCalledWith('set_imp_clickable', { active: false });
  now.mockReturnValue(160);
  act(()=>window.dispatchEvent(new Event('hearth:imp-attention')));
  expect(pet()).toBe('left'); // A work cue supersedes a cosmetic click.
  now.mockReturnValue(300);
  act(() => vi.advanceTimersByTime(50));
  expect(pet()).toBe('idle');
  expect(getByRole('button', { name })).toBeTruthy();
  expect(invoke).toHaveBeenLastCalledWith('set_imp_clickable', { active: true });
  now.mockRestore();
});

it('keeps the interactive bounds within two atlas pixels of every approved idle cel', async () => {
  const { readFile } = await import('node:fs/promises');
  const idle = await readFile('public/assets/characters/imp/idle/cels.tsv', 'utf8');
  const cels = idle.trim().split(/\r?\n/).map(line => line.split('\t').slice(1).map(Number));
  const [l, t, r, b] = [
    Math.min(...cels.map(c => c[0])) - 2, Math.min(...cels.map(c => c[1])) - 2,
    Math.max(...cels.map(c => c[0] + c[2])) + 2, Math.max(...cels.map(c => c[1] + c[3])) + 2,
  ];
  expect([l, t, r, b]).toEqual([288, 101, 435, 241]);
});

