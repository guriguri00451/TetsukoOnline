import { describe, expect, it, vi } from 'vitest';
import type { PeerMessage } from '@tetsuko/shared';
import { ConsentFlow, type ConsentUi } from './consentFlow';

function setup(role: 'host' | 'guest', now?: () => number) {
  const order: string[] = [];
  let onAnswer: (accepted: boolean) => void = () => undefined;
  const ui: ConsentUi = {
    show: vi.fn((options) => {
      onAnswer = options.onAnswer;
    }),
    update: vi.fn(),
    hide: vi.fn(),
    showResult: vi.fn(),
  };
  const send = vi.fn((message: PeerMessage) => {
    order.push(`send:${message.type}`);
    return true;
  });
  const onDecided = vi.fn((isRecording: boolean) => order.push(`decided:${isRecording}`));
  const flow = new ConsentFlow({ role, ui, send, onDecided, now });
  return { flow, ui, send, onDecided, order, answer: (accepted: boolean) => onAnswer(accepted) };
}

describe('ConsentFlow', () => {
  it('回答イベントの nowMs は注入した時刻になる', () => {
    const { flow, answer, send } = setup('guest', () => 4321);
    flow.start(0);
    answer(true);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'rec:consent', sentAt: 4321 }),
    );
  });

  it('start でダイアログを出し asking になる', () => {
    const { flow, ui } = setup('guest');
    flow.start(0);
    expect(ui.show).toHaveBeenCalledTimes(1);
    expect(flow.stage).toBe('asking');
  });

  it('ゲストは回答を rec:consent で送り、rec:decision を受けて決まる', () => {
    const { flow, send, onDecided, ui, answer } = setup('guest');
    flow.start(0);
    answer(true);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'rec:consent', accepted: true }),
    );
    expect(onDecided).not.toHaveBeenCalled();
    flow.receive({ type: 'rec:decision', isRecording: true, sentAt: 1 }, 100);
    expect(onDecided).toHaveBeenCalledWith(true);
    expect(ui.showResult).toHaveBeenCalledWith(true);
    expect(ui.hide).toHaveBeenCalled();
  });

  it('司会は rec:decision を送ったあとに onDecided（番組開始）を呼ぶ', () => {
    const { flow, order, answer } = setup('host');
    flow.start(0);
    answer(true);
    flow.receive({ type: 'rec:consent', accepted: true, sentAt: 1 }, 100);
    expect(order).toEqual(['send:rec:decision', 'decided:true']);
  });

  it('司会：ゲストが NG なら録画なしで決まる', () => {
    const { flow, onDecided, answer } = setup('host');
    flow.start(0);
    answer(true);
    flow.receive({ type: 'rec:consent', accepted: false, sentAt: 1 }, 100);
    expect(onDecided).toHaveBeenCalledWith(false);
  });

  it('自分が 10 秒無回答なら NG 扱いになり、ゲストは相手待ちへ', () => {
    const { flow, send } = setup('guest');
    flow.start(0);
    flow.tick(10_000);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'rec:consent', accepted: false }),
    );
    expect(flow.stage).toBe('waiting-peer');
  });

  it('tick でダイアログに残り時間と段階を渡す', () => {
    const { flow, ui } = setup('guest');
    flow.start(0);
    flow.tick(3_000);
    expect(ui.update).toHaveBeenLastCalledWith({ remainingMs: 7_000, stage: 'asking' });
  });

  it('reset で idle に戻りダイアログを閉じ、再度 start できる', () => {
    const { flow, ui } = setup('guest');
    flow.start(0);
    flow.reset();
    expect(flow.stage).toBe('idle');
    expect(ui.hide).toHaveBeenCalled();
    flow.start(5);
    expect(ui.show).toHaveBeenCalledTimes(2);
  });
});
