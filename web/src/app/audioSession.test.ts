import { describe, expect, it } from 'vitest';
import { preferPlayAndRecordSession } from './audioSession';

describe('preferPlayAndRecordSession', () => {
  it('sets the audio session type to play-and-record when the API exists', () => {
    const audioSession = { type: 'auto' };
    preferPlayAndRecordSession({ audioSession });
    expect(audioSession.type).toBe('play-and-record');
  });

  it('does nothing when the browser has no audioSession API', () => {
    expect(() => preferPlayAndRecordSession({})).not.toThrow();
  });
});
