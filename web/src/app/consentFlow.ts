import type { PeerMessage } from '@tetsuko/shared';
import {
  createConsentState,
  getConsentStage,
  getOwnAnswerRemainingMs,
  transitionConsent,
  type ConsentEvent,
  type ConsentRole,
  type ConsentStage,
  type ConsentState,
} from '../record/consent';

export interface ConsentUi {
  show: (options: { onAnswer: (accepted: boolean) => void }) => void;
  update: (state: { remainingMs: number; stage: 'asking' | 'waiting-peer' }) => void;
  hide: () => void;
  showResult: (isRecording: boolean) => void;
}

export interface ConsentFlowOptions {
  role: ConsentRole;
  ui: ConsentUi;
  send: (message: PeerMessage) => boolean;
  /** 決まったあとに呼ぶ。司会では rec:decision の送信より後なので、ここで番組を始めてよい */
  onDecided: (isRecording: boolean) => void;
  /** ダイアログの回答時刻の取得元。テストで固定時刻を入れるために注入できる */
  now?: () => number;
}

const defaultNow = (): number => performance.now();

/** 同意の状態機械（record/consent）とダイアログ・送信・番組開始を結ぶ */
export class ConsentFlow {
  private state: ConsentState;

  constructor(private readonly options: ConsentFlowOptions) {
    this.state = createConsentState(options.role);
  }

  get stage(): ConsentStage {
    return getConsentStage(this.state);
  }

  start(nowMs: number): void {
    if (this.state.stage !== 'idle') return;
    this.dispatch({ type: 'start', nowMs });
    this.options.ui.show({
      onAnswer: (accepted) =>
        this.dispatch({ type: 'answer', accepted, nowMs: (this.options.now ?? defaultNow)() }),
    });
  }

  receive(message: PeerMessage, nowMs: number): void {
    this.dispatch({ type: 'peer-message', message, nowMs });
  }

  /** 毎フレーム呼ぶ。タイムアウトの判定とダイアログの更新 */
  tick(nowMs: number): void {
    this.dispatch({ type: 'tick', nowMs });
    const { stage } = this.state;
    if (stage === 'asking' || stage === 'waiting-peer') {
      this.options.ui.update({ remainingMs: getOwnAnswerRemainingMs(this.state, nowMs), stage });
    }
  }

  /** 通話の終わり・やめる・次の接続の前に。ダイアログも閉じる */
  reset(): void {
    this.state = createConsentState(this.options.role);
    this.options.ui.hide();
  }

  private dispatch(event: ConsentEvent): void {
    const transition = transitionConsent(this.state, event);
    this.state = transition.state;
    for (const effect of transition.effects) {
      if (effect.type === 'send') {
        if (!this.options.send(effect.message)) {
          console.warn(`[rec] ${effect.message.type} を送れませんでした（チャネルが閉じています）`);
        }
        continue;
      }
      this.options.ui.hide();
      this.options.ui.showResult(effect.isRecording);
      this.options.onDecided(effect.isRecording);
    }
  }
}
