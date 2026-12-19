import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GUEST_LOOK,
  HAIR_COLORS,
  HAIR_IDS,
  guestLookSchema,
  randomGuestLook,
} from './guestLook';

const sequence = (values: number[]) => {
  let index = 0;
  return () => values[index++ % values.length] as number;
};

describe('guestLookSchema', () => {
  it('accepts the default look', () => {
    expect(guestLookSchema.safeParse(DEFAULT_GUEST_LOOK).success).toBe(true);
  });

  it('rejects a color index outside the palette', () => {
    const look = { ...DEFAULT_GUEST_LOOK, hairColor: HAIR_COLORS.length };
    expect(guestLookSchema.safeParse(look).success).toBe(false);
  });

  it('rejects a negative or fractional color index', () => {
    expect(guestLookSchema.safeParse({ ...DEFAULT_GUEST_LOOK, skin: -1 }).success).toBe(false);
    expect(guestLookSchema.safeParse({ ...DEFAULT_GUEST_LOOK, topColor: 0.5 }).success).toBe(false);
  });

  it('rejects an unknown id', () => {
    expect(guestLookSchema.safeParse({ ...DEFAULT_GUEST_LOOK, hair: 'pompadour' }).success).toBe(
      false,
    );
  });

  it('rejects an out-of-range build', () => {
    expect(guestLookSchema.safeParse({ ...DEFAULT_GUEST_LOOK, build: 3 }).success).toBe(false);
  });

  it('rejects the old shape without handAcc', () => {
    const oldShape: Record<string, unknown> = { ...DEFAULT_GUEST_LOOK };
    delete oldShape.handAcc;
    expect(guestLookSchema.safeParse(oldShape).success).toBe(false);
  });

  it('rejects an unknown handAcc id', () => {
    expect(guestLookSchema.safeParse({ ...DEFAULT_GUEST_LOOK, handAcc: 'sword' }).success).toBe(
      false,
    );
  });

  it('rejects extra keys', () => {
    expect(guestLookSchema.safeParse({ ...DEFAULT_GUEST_LOOK, extra: 1 }).success).toBe(false);
  });
});

describe('randomGuestLook', () => {
  it('returns the same look for the same random sequence', () => {
    const first = randomGuestLook(sequence([0.1, 0.5, 0.9]));
    const second = randomGuestLook(sequence([0.1, 0.5, 0.9]));
    expect(first).toEqual(second);
  });

  it('picks the first entries when random is always 0', () => {
    expect(randomGuestLook(() => 0)).toEqual({
      hair: HAIR_IDS[0],
      hairColor: 0,
      top: 'tshirt',
      topColor: 0,
      skin: 0,
      headAcc: 'none',
      faceAcc: 'none',
      earAcc: 'none',
      build: 0,
      height: 0,
      handAcc: 'none',
    });
  });

  it('stays inside the schema even when random returns the 1 boundary', () => {
    expect(guestLookSchema.safeParse(randomGuestLook(() => 1)).success).toBe(true);
  });

  it('always passes the schema over many pseudo-random looks', () => {
    let seed = 12345;
    const lcg = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 200; i++) {
      expect(guestLookSchema.safeParse(randomGuestLook(lcg)).success).toBe(true);
    }
  });
});
