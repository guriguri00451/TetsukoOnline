import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GUEST_LOOK, type GuestLook } from '@tetsuko/shared';
import {
  GUEST_LOOK_STORAGE_KEY,
  getLookStorage,
  loadGuestLook,
  saveGuestLook,
} from './lookStorage';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

const customLook: GuestLook = {
  hair: 'mohawk',
  hairColor: 3,
  top: 'tuxedo',
  topColor: 9,
  skin: 5,
  headAcc: 'crown',
  faceAcc: 'round_glasses',
  earAcc: 'stud',
  handAcc: 'bear',
  build: 2,
  height: 0,
};

describe('lookStorage', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the same look after save then load', () => {
    const storage = createMemoryStorage();
    saveGuestLook(storage, customLook);
    expect(loadGuestLook(storage)).toEqual(customLook);
  });

  it('returns the default when the key is missing', () => {
    expect(loadGuestLook(createMemoryStorage())).toEqual(DEFAULT_GUEST_LOOK);
  });

  it('returns the default and warns for broken JSON', () => {
    const storage = createMemoryStorage({ [GUEST_LOOK_STORAGE_KEY]: '{oops' });
    expect(loadGuestLook(storage)).toEqual(DEFAULT_GUEST_LOOK);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('returns the default and warns for an unknown id', () => {
    const stale = JSON.stringify({ ...customLook, hair: 'pompadour' });
    const storage = createMemoryStorage({ [GUEST_LOOK_STORAGE_KEY]: stale });
    expect(loadGuestLook(storage)).toEqual(DEFAULT_GUEST_LOOK);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('returns the default when getItem throws', () => {
    const storage = {
      getItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadGuestLook(storage)).toEqual(DEFAULT_GUEST_LOOK);
  });

  it('does not throw when setItem fails', () => {
    const storage = {
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(() => saveGuestLook(storage, customLook)).not.toThrow();
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('getLookStorage returns null with a warning when the localStorage getter throws', () => {
    const win = {
      get localStorage(): Storage {
        throw new DOMException('blocked', 'SecurityError');
      },
    };
    const storage = getLookStorage(win);
    expect(storage).toBeNull();
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(loadGuestLook(storage)).toEqual(DEFAULT_GUEST_LOOK);
    expect(() => saveGuestLook(storage, customLook)).not.toThrow();
  });
});
