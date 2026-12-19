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
    expect(hostCutAt800(new CameraDirector())).toBe('host');
  });

  it('cuts to guest at 800ms of guest dominance', () => {
    const director = new CameraDirector();
    director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: 0 });
    expect(director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: 800 })).toBe('guest');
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
    expect(director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs })).toBe('guest');
  });

  it('returns to wide after sustained silence', () => {
    const director = new CameraDirector();
    hostCutAt800(director);
    director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: 4000 });
    expect(director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: 4800 })).toBe('wide');
  });

  it('returns to wide when both speak at similar levels', () => {
    const director = new CameraDirector();
    hostCutAt800(director);
    director.update({ hostLevel: LOUD, guestLevel: LOUD, nowMs: 4000 });
    expect(director.update({ hostLevel: LOUD, guestLevel: LOUD, nowMs: 4800 })).toBe('wide');
  });

  it('ignores a short interruption by the other speaker', () => {
    const director = new CameraDirector();
    hostCutAt800(director);
    director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: 5000 });
    director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 5400 });
    expect(director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 6000 })).toBeNull();
  });

  it('returns null and ignores levels while suspended', () => {
    const director = new CameraDirector();
    director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 0, isSuspended: true });
    expect(
      director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: SUSTAIN_MS, isSuspended: true }),
    ).toBeNull();
  });

  it('does not count suspended time toward the sustain window', () => {
    const director = new CameraDirector();
    director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 0, isSuspended: true });
    expect(director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: SUSTAIN_MS })).toBeNull();
  });

  it('syncCut したカットと同じ判定のあいだは切り替えない', () => {
    const director = new CameraDirector();
    director.syncCut('guest', 0);
    director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: 0 });

    expect(director.update({ hostLevel: QUIET, guestLevel: LOUD, nowMs: SUSTAIN_MS })).toBeNull();
  });

  it('syncCut の直後は保持時間のあいだ別のカットへ切り替えない', () => {
    const director = new CameraDirector();
    director.syncCut('guest', 0);
    director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: 0 });

    expect(
      director.update({ hostLevel: LOUD, guestLevel: QUIET, nowMs: MIN_CUT_HOLD_MS - 1 }),
    ).toBeNull();
  });

  it('syncCut から保持時間が過ぎたあと無音が続くと wide に戻る', () => {
    const director = new CameraDirector();
    director.syncCut('guest', 0);
    director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: 0 });

    expect(director.update({ hostLevel: QUIET, guestLevel: QUIET, nowMs: MIN_CUT_HOLD_MS })).toBe(
      'wide',
    );
  });
});
