import { describe, expect, it } from 'vitest';
import { validateGuestProfile } from './lobbyForm';

const valid = {
  name: 'たろう',
  title: '大学生をしています',
  intro: '休日は釣りに行くのが大好きな趣味です',
};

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

  it.each(['title', 'intro'] as const)('rejects an empty %s', (field) => {
    expect(validateGuestProfile({ ...valid, [field]: '  ' }).ok).toBe(false);
  });

  it('rejects a 7-character title', () => {
    expect(validateGuestProfile({ ...valid, title: 'あ'.repeat(7) }).ok).toBe(false);
  });

  it('accepts an 8-character title', () => {
    expect(validateGuestProfile({ ...valid, title: 'あ'.repeat(8) }).ok).toBe(true);
  });

  it('rejects a 14-character intro', () => {
    expect(validateGuestProfile({ ...valid, intro: 'あ'.repeat(14) }).ok).toBe(false);
  });

  it('accepts a 15-character intro', () => {
    expect(validateGuestProfile({ ...valid, intro: 'あ'.repeat(15) }).ok).toBe(true);
  });

  it('trims surrounding whitespace', () => {
    const title = 'b'.repeat(8);
    const intro = 'c'.repeat(15);
    expect(validateGuestProfile({ name: ' a ', title: ` ${title} `, intro: ` ${intro} ` })).toEqual(
      {
        ok: true,
        value: { name: 'a', title, intro },
      },
    );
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
