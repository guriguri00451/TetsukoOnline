import { describe, expect, it } from 'vitest';
import { recordingFileName } from './fileName';

describe('recordingFileName', () => {
  it('formats local time with zero padding', () => {
    expect(recordingFileName(new Date(2026, 0, 2, 3, 4))).toBe('tetsuko-online-20260102-0304.webm');
  });

  it('uses 24-hour clock without padding artifacts', () => {
    expect(recordingFileName(new Date(2026, 11, 31, 23, 59))).toBe(
      'tetsuko-online-20261231-2359.webm',
    );
  });
});
