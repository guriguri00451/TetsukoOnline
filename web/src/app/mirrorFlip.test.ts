// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { FLIP_CLASS, toggleMirrorFlip } from './mirrorFlip';

describe('toggleMirrorFlip', () => {
  it('adds the flip class and returns true on the first toggle', () => {
    const element = document.createElement('div');
    expect(toggleMirrorFlip(element)).toBe(true);
    expect(element.classList.contains(FLIP_CLASS)).toBe(true);
  });

  it('removes the flip class and returns false on the second toggle', () => {
    const element = document.createElement('div');
    toggleMirrorFlip(element);
    expect(toggleMirrorFlip(element)).toBe(false);
    expect(element.classList.contains(FLIP_CLASS)).toBe(false);
  });

  it('leaves the is-mirror class untouched', () => {
    const element = document.createElement('div');
    element.classList.add('is-mirror');
    toggleMirrorFlip(element);
    expect(element.classList.contains('is-mirror')).toBe(true);
  });
});
