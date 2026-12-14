import { describe, expect, it } from 'vitest';
import { validateGuestProfile } from './lobbyForm';

const valid = { name: 'たろう', title: '', intro: '' };

describe('validateGuestProfile', () => {
  it.each(['', '   ', '　'])('rejects empty or whitespace-only name %j', (name) => {
    expect(validateGuestProfile({ ...valid, name }).ok).toBe(false);
  });

  it('rejects a 21-character name', () => {
    expect(validateGuestProfile({ ...valid, name: 'あ'.repeat(21) }).ok).toBe(false);
  });

  it('accepts a 20-character name', () => {
    expect(validateGuestProfile({ ...valid, name: 'あ'.repeat(20) }).ok).toBe(true);
  });

  it('counts a surrogate pair as one character (20 emoji pass)', () => {
    expect(validateGuestProfile({ ...valid, name: '😀'.repeat(20) }).ok).toBe(true);
  });

  it('rejects a 21-character title', () => {
    expect(validateGuestProfile({ ...valid, title: 'あ'.repeat(21) }).ok).toBe(false);
  });

  it('rejects a 61-character intro', () => {
    expect(validateGuestProfile({ ...valid, intro: 'あ'.repeat(61) }).ok).toBe(false);
  });

  it('accepts a 60-character intro', () => {
    expect(validateGuestProfile({ ...valid, intro: 'あ'.repeat(60) }).ok).toBe(true);
  });

  it('allows title and intro to be omitted', () => {
    expect(validateGuestProfile({ name: 'a', title: '', intro: '' })).toEqual({
      ok: true,
      value: { name: 'a', title: '', intro: '' },
    });
  });

  it('trims surrounding whitespace', () => {
    expect(validateGuestProfile({ name: ' a ', title: ' b ', intro: ' c ' })).toEqual({
      ok: true,
      value: { name: 'a', title: 'b', intro: 'c' },
    });
  });

  it('reports every error at once', () => {
    const result = validateGuestProfile({
      name: '',
      title: 'あ'.repeat(21),
      intro: 'あ'.repeat(61),
    });
    expect(result.ok ? [] : result.errors).toHaveLength(3);
  });
});
