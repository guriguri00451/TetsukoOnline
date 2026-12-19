import { describe, expect, it } from 'vitest';
import { CameraDirector, MIN_CUT_HOLD_MS, SUSTAIN_MS } from './cameraDirector';

const LOUD = 0.5;
const QUIET = 0;

function hostCutAt800(director: CameraDirector) {
  director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 0 });
  return director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: SUSTAIN_MS });
}

describe('CameraDirector', () => {
  it('does not return a cut on the initial wide state', () => {
    const director = new CameraDirector();
    expect(director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: 0 })).toBeNull();
  });

  it('does not cut to host at 799ms of host dominance', () => {
    const director = new CameraDirector();
    director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 0 });
    expect(director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 799 })).toBeNull();
  });

  it('cuts to host at 800ms of host dominance', () => {
    expect(hostCutAt800(new CameraDirector())?.cut).toBe('host');
  });

  it('cuts to guest at 800ms of guest dominance', () => {
    const director = new CameraDirector();
    director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: 0 });
    expect(director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: 800 })?.cut).toBe('guest');
  });

  it('returns null while the cut does not change', () => {
    const director = new CameraDirector();
    hostCutAt800(director);
    expect(director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 1000 })).toBeNull();
  });

  it('does not switch before the 3s hold elapses (2999ms)', () => {
    const director = new CameraDirector();
    hostCutAt800(director);
    director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: 800 });
    const nowMs = 800 + MIN_CUT_HOLD_MS - 1;
    expect(director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs })).toBeNull();
  });

  it('switches once the 3s hold elapses (3000ms)', () => {
    const director = new CameraDirector();
    hostCutAt800(director);
    director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: 800 });
    const nowMs = 800 + MIN_CUT_HOLD_MS;
    expect(director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs })?.cut).toBe('guest');
  });

  it('returns to wide after sustained silence', () => {
    const director = new CameraDirector();
    hostCutAt800(director);
    director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: 4000 });
    expect(director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: 4800 })?.cut).toBe('wide');
  });

  it('returns to wide when both speak at similar levels', () => {
    const director = new CameraDirector();
    hostCutAt800(director);
    director.update({ hostLevel: LOUD, guestLevel: LOUD, nowMs: 4000 });
    expect(director.update({ hostLevel: LOUD, guestLevel: LOUD, nowMs: 4800 })?.cut).toBe('wide');
  });

  it('ignores a short interruption by the other speaker', () => {
    const director = new CameraDirector();
    hostCutAt800(director);
    director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: 5000 });
    director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 5400 });
    expect(director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 6000 })).toBeNull();
  });

  describe('camera moves', () => {
    it('starts with handheld on wide, so silence returns nothing', () => {
      const director = new CameraDirector();
      expect(director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: 0 })).toBeNull();
    });

    it('pans toward the host while the cut is still wide', () => {
      const director = new CameraDirector();
      expect(director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 0 })).toEqual({
        cut: 'wide',
        move: 'pan-host',
      });
    });

    it('pans toward the guest while the cut is still wide', () => {
      const director = new CameraDirector();
      expect(director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: 0 })).toEqual({
        cut: 'wide',
        move: 'pan-guest',
      });
    });

    it('does not repeat the pan while the speaker stays the same', () => {
      const director = new CameraDirector();
      director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 0 });
      expect(director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 400 })).toBeNull();
    });

    it('goes back to handheld when the speaker stops before the cut', () => {
      const director = new CameraDirector();
      director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 0 });
      expect(director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: 300 })).toEqual({
        cut: 'wide',
        move: 'handheld',
      });
    });

    it('dollies in on a speaker close-up', () => {
      const director = new CameraDirector();
      expect(hostCutAt800(director)).toEqual({ cut: 'host', move: 'dolly-in' });
    });

    it('does not change the move while a close-up waits for the next cut', () => {
      const director = new CameraDirector();
      hostCutAt800(director);
      director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: 1000 });
      expect(director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: 2000 })).toBeNull();
    });

    it('returns to wide with handheld after sustained silence', () => {
      const director = new CameraDirector();
      hostCutAt800(director);
      director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: 4000 });
      expect(director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: 4800 })).toEqual({
        cut: 'wide',
        move: 'handheld',
      });
    });

    it('does not let the pan on wide shorten the 3s hold after a cut', () => {
      const director = new CameraDirector();
      hostCutAt800(director);
      director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: 1000 });
      expect(director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: 1800 })).toBeNull();
    });
  });
});
