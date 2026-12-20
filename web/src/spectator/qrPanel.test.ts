// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { describeQrPanel, JOINED_CLASS, mountQrPanel } from './qrPanel';

describe('describeQrPanel', () => {
  it('hides the panel before the first session-status', () => {
    expect(describeQrPanel(null).isVisible).toBe(false);
  });

  it('shows both QR codes as available when nobody has joined', () => {
    expect(describeQrPanel({ host: 'absent', guest: 'absent' })).toEqual({
      isVisible: true,
      host: 'available',
      guest: 'available',
    });
  });

  it('marks only the role that is already waiting as joined', () => {
    expect(describeQrPanel({ host: 'waiting', guest: 'absent' })).toEqual({
      isVisible: true,
      host: 'joined',
      guest: 'available',
    });
  });

  it('keeps both marked joined while waiting between shows', () => {
    const state = describeQrPanel({ host: 'waiting', guest: 'waiting' });
    expect([state.isVisible, state.host, state.guest]).toEqual([true, 'joined', 'joined']);
  });

  it('hides the panel while the show is on air', () => {
    expect(describeQrPanel({ host: 'paired', guest: 'paired' }).isVisible).toBe(false);
  });
});

describe('mountQrPanel', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="root" hidden>
        <section id="host"><canvas></canvas></section>
        <section id="guest"><canvas></canvas></section>
      </div>`;
  });

  const mount = (renderQr = vi.fn()) => {
    const byId = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
    const panel = mountQrPanel(
      { root: byId('root'), seats: { host: byId('host'), guest: byId('guest') } },
      'https://tetsuko.example',
      'booth-1',
      renderQr,
    );
    return { panel, byId, renderQr };
  };

  it('renders the host and guest join urls once', () => {
    const { renderQr } = mount();
    expect(renderQr.mock.calls.map((call) => call[1])).toEqual([
      'https://tetsuko.example/?session=booth-1&role=host',
      'https://tetsuko.example/?session=booth-1&role=guest',
    ]);
  });

  it('switches the joined mark and visibility on status updates', () => {
    const { panel, byId } = mount();
    panel.update({ host: 'waiting', guest: 'absent' });
    expect(byId('root').hidden).toBe(false);
    expect(byId('host').classList.contains(JOINED_CLASS)).toBe(true);
    expect(byId('guest').classList.contains(JOINED_CLASS)).toBe(false);
    panel.update({ host: 'paired', guest: 'paired' });
    expect(byId('root').hidden).toBe(true);
    panel.update({ host: 'waiting', guest: 'waiting' });
    expect(byId('root').hidden).toBe(false);
  });
});
