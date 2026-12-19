import { describe, expect, it } from 'vitest';
import {
  canAcceptConnection,
  createConnectionLimitState,
  recordInvalidMessage,
  recordMessage,
  RATE_LIMIT_MESSAGES,
  RATE_LIMIT_WINDOW_MS,
  type ConnectionLimitState,
} from './limits';

describe('canAcceptConnection', () => {
  it.each([
    [199, true],
    [200, false],
    [201, false],
  ])('現在 %i 接続のとき %s', (count, expected) => {
    expect(canAcceptConnection(count)).toBe(expected);
  });
});

describe('recordInvalidMessage', () => {
  it('4 回目までは続行し、5 回目で切断する', () => {
    let state = createConnectionLimitState(0);
    for (let i = 1; i <= 4; i++) {
      const result = recordInvalidMessage(state);
      expect(result.shouldClose).toBe(false);
      state = result.state;
    }
    expect(recordInvalidMessage(state).shouldClose).toBe(true);
  });
});

describe('recordMessage', () => {
  const feed = (count: number, nowMs: number, from: ConnectionLimitState) => {
    let state = from;
    let shouldClose = false;
    for (let i = 0; i < count; i++) {
      ({ state, shouldClose } = recordMessage(state, nowMs));
    }
    return { state, shouldClose };
  };

  it('1 秒に RATE_LIMIT_MESSAGES 件までは続行する', () => {
    const result = feed(RATE_LIMIT_MESSAGES, 100, createConnectionLimitState(0));
    expect(result.shouldClose).toBe(false);
  });

  it('RATE_LIMIT_MESSAGES + 1 件目で切断する', () => {
    const result = feed(RATE_LIMIT_MESSAGES + 1, 100, createConnectionLimitState(0));
    expect(result.shouldClose).toBe(true);
  });

  it('ウィンドウが過ぎるとカウントがリセットされる', () => {
    const full = feed(RATE_LIMIT_MESSAGES, 0, createConnectionLimitState(0));
    const result = recordMessage(full.state, RATE_LIMIT_WINDOW_MS);
    expect(result.shouldClose).toBe(false);
    expect(result.state.windowCount).toBe(1);
  });

  it('ウィンドウ終了の 1ms 前はまだ同じウィンドウとして数える', () => {
    const full = feed(RATE_LIMIT_MESSAGES, 0, createConnectionLimitState(0));
    expect(recordMessage(full.state, RATE_LIMIT_WINDOW_MS - 1).shouldClose).toBe(true);
  });
});

describe('状態の不変性', () => {
  it('recordMessage は元の状態を変更しない', () => {
    const original = createConnectionLimitState(0);
    recordMessage(original, 5000);
    expect(original).toEqual({ invalidCount: 0, windowStartMs: 0, windowCount: 0 });
  });

  it('recordInvalidMessage は元の状態を変更しない', () => {
    const original = createConnectionLimitState(0);
    recordInvalidMessage(original);
    expect(original.invalidCount).toBe(0);
  });
});
