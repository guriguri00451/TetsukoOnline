import { describe, expect, it } from 'vitest';
import type { PeerMessage } from '@tetsuko/shared';
import {
  HOST_DECISION_TIMEOUT_MS,
  OWN_ANSWER_TIMEOUT_MS,
  createConsentState,
  getConsentStage,
  getOwnAnswerRemainingMs,
  transitionConsent,
  type ConsentEffect,
  type ConsentEvent,
  type ConsentRole,
  type ConsentState,
} from './consent';

function run(role: ConsentRole, events: ConsentEvent[]) {
  let state: ConsentState = createConsentState(role);
  const effects: ConsentEffect[] = [];
  for (const event of events) {
    const result = transitionConsent(state, event);
    state = result.state;
    effects.push(...result.effects);
  }
  return { state, effects };
}

const start = (nowMs = 0): ConsentEvent => ({ type: 'start', nowMs });
const answer = (accepted: boolean, nowMs: number): ConsentEvent => ({
  type: 'answer',
  accepted,
  nowMs,
});
const tick = (nowMs: number): ConsentEvent => ({ type: 'tick', nowMs });
const peer = (message: PeerMessage, nowMs: number): ConsentEvent => ({
  type: 'peer-message',
  message,
  nowMs,
});
const consent = (accepted: boolean): PeerMessage => ({ type: 'rec:consent', accepted, sentAt: 0 });
const decision = (isRecording: boolean): PeerMessage => ({
  type: 'rec:decision',
  isRecording,
  sentAt: 0,
});
const decidedEffects = (effects: ConsentEffect[]) => effects.filter((e) => e.type === 'decided');
const sentTypes = (effects: ConsentEffect[]) =>
  effects.flatMap((e) => (e.type === 'send' ? [e.message.type] : []));

describe('host', () => {
  it('records when both accept (host first)', () => {
    const { state, effects } = run('host', [
      start(),
      answer(true, 1000),
      peer(consent(true), 2000),
    ]);
    expect(decidedEffects(effects)).toEqual([{ type: 'decided', isRecording: true }]);
    expect(sentTypes(effects)).toEqual(['rec:decision']);
    expect(state.stage).toBe('decided');
  });

  it('gives the same result when the guest answer arrives before the host answer', () => {
    const { effects } = run('host', [start(), peer(consent(true), 500), answer(true, 3000)]);
    expect(decidedEffects(effects)).toEqual([{ type: 'decided', isRecording: true }]);
  });

  it('does not record when the guest declines', () => {
    const { effects } = run('host', [start(), answer(true, 1000), peer(consent(false), 2000)]);
    expect(decidedEffects(effects)).toEqual([{ type: 'decided', isRecording: false }]);
  });

  it('does not record when the host declines', () => {
    const { effects } = run('host', [start(), peer(consent(true), 500), answer(false, 1000)]);
    expect(decidedEffects(effects)).toEqual([{ type: 'decided', isRecording: false }]);
  });

  it('treats no host answer within 10s as NG', () => {
    const { state, effects } = run('host', [
      start(),
      peer(consent(true), 500),
      tick(OWN_ANSWER_TIMEOUT_MS),
    ]);
    expect(state.ownAnswer).toBe(false);
    expect(decidedEffects(effects)).toEqual([{ type: 'decided', isRecording: false }]);
  });

  it('keeps waiting for the guest after own timeout until 12s, then decides NG', () => {
    const before = run('host', [start(), tick(OWN_ANSWER_TIMEOUT_MS), tick(11_999)]);
    expect(before.state.stage).toBe('waiting-peer');
    expect(before.effects).toEqual([]);
    const after = run('host', [
      start(),
      tick(OWN_ANSWER_TIMEOUT_MS),
      tick(HOST_DECISION_TIMEOUT_MS),
    ]);
    expect(decidedEffects(after.effects)).toEqual([{ type: 'decided', isRecording: false }]);
    expect(sentTypes(after.effects)).toEqual(['rec:decision']);
  });

  it('decides NG at 12s when the guest never answers even if the host accepted', () => {
    const { effects } = run('host', [start(), answer(true, 1000), tick(HOST_DECISION_TIMEOUT_MS)]);
    expect(decidedEffects(effects)).toEqual([{ type: 'decided', isRecording: false }]);
  });

  it('emits decided only once', () => {
    const { effects } = run('host', [
      start(),
      answer(true, 1000),
      peer(consent(true), 2000),
      peer(consent(true), 2100),
      tick(HOST_DECISION_TIMEOUT_MS),
      tick(HOST_DECISION_TIMEOUT_MS + 1000),
    ]);
    expect(decidedEffects(effects)).toHaveLength(1);
  });

  it('ignores rec:decision (wrong direction)', () => {
    const { state, effects } = run('host', [start(), peer(decision(true), 100)]);
    expect(state.stage).toBe('asking');
    expect(effects).toEqual([]);
  });

  it('ignores a second answer', () => {
    const { state, effects } = run('host', [start(), answer(false, 1000), answer(true, 1100)]);
    expect(state.ownAnswer).toBe(false);
    expect(effects).toEqual([]);
  });

  it('ignores a second guest consent', () => {
    const { state } = run('host', [start(), peer(consent(false), 100), peer(consent(true), 200)]);
    expect(state.peerAnswer).toBe(false);
  });

  it('ignores unrelated messages', () => {
    const { state, effects } = run('host', [
      start(),
      peer({ type: 'camera', cut: 'wide', sentAt: 0 }, 100),
    ]);
    expect(state.stage).toBe('asking');
    expect(effects).toEqual([]);
  });
});

describe('guest', () => {
  it('sends rec:consent on answer and decides on rec:decision', () => {
    const { state, effects } = run('guest', [
      start(),
      answer(true, 1000),
      peer(decision(true), 1500),
    ]);
    expect(effects).toEqual([
      { type: 'send', message: { type: 'rec:consent', accepted: true, sentAt: 1000 } },
      { type: 'decided', isRecording: true },
    ]);
    expect(state.stage).toBe('decided');
  });

  it('sends accepted: false after 10s without an answer', () => {
    const { state, effects } = run('guest', [start(), tick(OWN_ANSWER_TIMEOUT_MS)]);
    expect(effects).toEqual([
      {
        type: 'send',
        message: { type: 'rec:consent', accepted: false, sentAt: OWN_ANSWER_TIMEOUT_MS },
      },
    ]);
    expect(state.stage).toBe('waiting-peer');
  });

  it('does not decide by itself in waiting-peer', () => {
    const { state } = run('guest', [start(), answer(true, 0), tick(60_000)]);
    expect(state.stage).toBe('waiting-peer');
  });

  it('ignores rec:consent (wrong direction)', () => {
    const { state, effects } = run('guest', [start(), answer(true, 0), peer(consent(true), 10)]);
    expect(state.stage).toBe('waiting-peer');
    expect(sentTypes(effects)).toEqual(['rec:consent']);
  });

  it('ignores a second answer', () => {
    const { effects } = run('guest', [start(), answer(true, 0), answer(false, 10)]);
    expect(sentTypes(effects)).toEqual(['rec:consent']);
  });

  it('ignores messages after decided and emits decided once', () => {
    const { state, effects } = run('guest', [
      start(),
      answer(true, 0),
      peer(decision(true), 10),
      peer(decision(false), 20),
    ]);
    expect(decidedEffects(effects)).toEqual([{ type: 'decided', isRecording: true }]);
    expect(state.isRecording).toBe(true);
  });
});

describe('reset and helpers', () => {
  it('returns to idle on reset and keeps the role', () => {
    const { state } = run('host', [start(), answer(true, 0), { type: 'reset' }]);
    expect(state).toEqual(createConsentState('host'));
  });

  it('allows a fresh round after reset', () => {
    const { effects } = run('guest', [
      start(),
      answer(true, 0),
      { type: 'reset' },
      start(100),
      answer(false, 200),
    ]);
    expect(sentTypes(effects)).toEqual(['rec:consent', 'rec:consent']);
  });

  it('ignores events in idle except start', () => {
    const { state, effects } = run('host', [answer(true, 0), tick(99_999), peer(consent(true), 0)]);
    expect(state.stage).toBe('idle');
    expect(effects).toEqual([]);
  });

  it('reports remaining answer time and stage', () => {
    const { state } = run('host', [start(1000)]);
    expect(getConsentStage(state)).toBe('asking');
    expect(getOwnAnswerRemainingMs(state, 4000)).toBe(7000);
    expect(getOwnAnswerRemainingMs(state, 50_000)).toBe(0);
    expect(getOwnAnswerRemainingMs(createConsentState('host'), 0)).toBe(0);
  });
});
