// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UiProvider, useUi } from '../../src/components/ui-state';
import { dragonPose } from '../../src/engine/characters/dragon';

function mounted(reducedMotion = false) {
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }));
  let state!: ReturnType<typeof useUi>;
  function Capture() { state = useUi(); return null; }
  const mount = render(<UiProvider><Capture /></UiProvider>);
  return { ui: () => state, step: (f: (v: typeof state) => void) => act(() => f(state)), unmount: mount.unmount };
}
afterEach(() => vi.unstubAllGlobals());

function verifySleep(ui: ReturnType<typeof useUi>) {
  expect(ui.catalogOpen).toBe(true);
  expect(ui.catalogFilter.verdict).toBe('all');
  expect(ui.chest.phase).toBe('idle');
  expect(dragonPose('archive', ui.dragon).state).toBe('dragon.doze');
}

describe('hand the dragon back to sleep after switching from chest to scrolls', () => {
  it('finishes rolling right, skips opening, and rolls back left to the idle animation', () => {
    const a = mounted();
    // The native mailbox may deliver both actions in one JS callback.
    a.step(ui => { ui.openChest(); ui.openScrollBasket(); });
    expect(a.ui().dragon).toBe('rolling_right');
    expect(a.ui().isOpeningChest).toBe(false);
    a.step(ui => ui.onRollComplete(ui.rollToken, 'right'));
    expect(a.ui().dragon).toBe('rolling_left');
    a.step(ui => ui.onRollComplete(ui.rollToken, 'left'));
    verifySleep(a.ui()); a.unmount();
  });
  it('cuts off an in-progress open without letting obsolete media switch the filter back', () => {
    const a = mounted();
    a.step(ui => ui.openChest());
    a.step(ui => ui.onRollComplete(ui.rollToken, 'right'));
    expect(a.ui().chest.phase).toBe('opening');
    const token = a.ui().chest.token;
    a.step(ui => ui.openScrollBasket());
    a.step(ui => { ui.onChestOpenProgress(token, 5); ui.onChestOpenEnded(token); });
    a.step(ui => ui.onRollError(ui.rollToken, 'left'));
    verifySleep(a.ui()); a.unmount();
  });
  it.each(['ended', 'error'] as const)('closes an open chest before sleeping even if its close clip signals %s', label => {
    const a = mounted();
    a.step(ui => ui.openChest());
    a.step(ui => ui.onRollComplete(ui.rollToken, 'right'));
    a.step(ui => ui.onChestOpenEnded(ui.chest.token));
    expect(a.ui().catalogFilter.verdict).toBe('accepted');
    a.step(ui => ui.openScrollBasket());
    expect(a.ui().chest.phase).toBe('closing');
    a.step(ui => label === 'error' ? ui.onChestMediaError(ui.chest.token) : ui.onChestCloseEnded(ui.chest.token));
    expect(a.ui().dragon).toBe('rolling_left');
    a.step(ui => ui.onRollComplete(ui.rollToken, 'left'));
    verifySleep(a.ui()); a.unmount();
  });
  it('does not leave awake artwork behind if reduced motion skips the animation', () => {
    const a = mounted(true);
    a.step(ui => ui.openChest());
    expect(a.ui().chest.phase).toBe('open_hold');
    a.step(ui => ui.openScrollBasket());
    verifySleep(a.ui()); a.unmount();
  });
  it('waits for the left roll before pulling a selected scroll', () => {
    const a = mounted();
    a.step(ui => ui.openChest());
    a.step(ui => ui.onRollComplete(ui.rollToken, 'right'));
    a.step(ui => ui.onChestOpenEnded(ui.chest.token));
    a.step(ui => ui.openScrollBasket());
    a.step(ui => ui.onChestCloseEnded(ui.chest.token));
    a.step(ui => ui.openDrawer('receipt-a','scroll'));
    expect(a.ui().dragon).toBe('rolling_left');
    a.step(ui => ui.onRollComplete(ui.rollToken, 'left'));
    expect(a.ui().dragon).toBe('pulling');
    a.unmount();
  });
});
