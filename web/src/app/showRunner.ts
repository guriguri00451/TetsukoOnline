import { LIVE_CAPTION_MAX_LENGTH, type PeerMessage, type Role } from '@tetsuko/shared';
import type { CameraCut } from '../show/cameraDirector';
import { COUNTDOWN_VOICE_KEY, shouldPlayCountdownVoice } from '../show/countdown';
import { SEATED_MS } from '../show/guestEntrance';
import { isOpeningCameraActive } from '../show/openingCamera';
import type { MediaKey, PlayOptions } from '../show/media';
import {
  createShowState,
  transitionShow,
  type GuestProfile,
  type ShowEffect,
  type ShowEvent,
  type ShowState,
} from '../show/showController';
import { buildOpeningScript, captionFor, findActiveLine, type ScriptLine } from '../show/script';
import { LiveCaptions } from '../show/liveCaption';
import type { SpeechRecognizer } from '../show/recognizer';
import type { SegmentKind, TimelineSegment } from '../show/timeline';
import { findTopic, TOPIC_CHOICE_MS, type Topic } from '../show/topics';
import { type ShowOverlayState } from '../ui/showOverlay';

/** 音声認識を字幕にするパート。オープニングは台本、エンディングは固定の文言なので使わない */
const LIVE_CAPTION_KINDS: ReadonlySet<SegmentKind> = new Set(['greeting', 'topic', 'closing']);

export const MIN_SHOW_SPEED = 1;
export const MAX_SHOW_SPEED = 60;

/**
 * `?showSpeed=N`（司会の時計の倍速）。本番ビルドでは無視する（番組を早回しできてしまうため）。
 * 1〜60 の数値だけ許可し、それ以外は 1。
 */
export function parseShowSpeed(value: string | null, isDev: boolean): number {
  if (!isDev || value === null || value.trim() === '') return MIN_SHOW_SPEED;
  const speed = Number(value);
  const isValid = Number.isFinite(speed) && speed >= MIN_SHOW_SPEED && speed <= MAX_SHOW_SPEED;
  return isValid ? speed : MIN_SHOW_SPEED;
}

/** 効果の出力先。実体（MediaPlayer・StudioScene・DOM・DataChannel）は main 側で注入する */
export interface ShowOutputs {
  media: {
    play: (key: MediaKey, options?: PlayOptions) => void;
    stopAll: () => void;
  };
  scene: { setCameraCut: (cut: CameraCut) => void };
  /**
   * ゲストの入場演出。毎 tick、OP の経過時間（OP の外は null）を渡す。省略時は何もしない。
   * 経過時間は司会・ゲストとも自分の時計から出すので、通信メッセージは増えない
   */
  entrance?: {
    /**
     * isBeforeOpening は OP の直前のカウントダウン中。ゲストは袖で待つ（非表示）ので、
     * 着席状態（null）とは区別する。OP が始まると入場が始まる
     */
    update: (openingElapsedMs: number | null, isBeforeOpening?: boolean) => void;
  };
  /** 省略時は音声認識なし（台本の字幕だけ） */
  recognizer?: SpeechRecognizer;
  overlay: { render: (state: ShowOverlayState) => void; hide: () => void };
  /** 送れなかった（チャネルが開いていない）ときは false */
  send: (message: PeerMessage) => boolean;
  onFinished: () => void;
  /** パートが変わった（最初のパートに入ったときも）。録画の開始など、パート単位の副作用用 */
  onSegmentChange?: (kind: SegmentKind) => void;
}

export interface ShowRunnerOptions {
  role: Role;
  topics: readonly Topic[];
  random: () => number;
  speed: number;
  ownProfile: GuestProfile | null;
  /** 開発用の「次のパートへ」ボタンを司会に出す。本番ビルドでは false にする */
  canSkip?: boolean;
  outputs: ShowOutputs;
  /** テスト用。省略時は SPEC 6.1 の構成表 */
  timeline?: readonly TimelineSegment[];
}

export interface ShowDebugInfo {
  segmentLabel: string;
  cut: CameraCut;
}

/** showController の状態機械を持ち、効果を出力先へ振り分ける。状態機械の外の副作用はここだけ */
export class ShowRunner {
  private state: ShowState;
  private readonly live = new LiveCaptions();
  private hasSyncedSeatedCut = false;
  /** このパートで鳴らし済みの秒読みの声。パートを出たら空にする */
  private hasPlayedCountdownVoice = false;

  constructor(private readonly options: ShowRunnerOptions) {
    this.state = createShowState({
      role: options.role,
      topics: options.topics,
      random: options.random,
      speed: options.speed,
      timeline: options.timeline,
      ownProfile: options.ownProfile,
    });
  }

  start(nowMs: number): void {
    this.hasSyncedSeatedCut = false;
    this.dispatch({ type: 'start', nowMs });
  }

  /** 毎フレーム呼ぶ。状態を進めたあと、表示も更新する */
  tick(nowMs: number): void {
    this.dispatch({ type: 'tick', nowMs });
    const openingElapsedMs = this.openingElapsedMs(nowMs);
    this.options.outputs.entrance?.update(openingElapsedMs, this.isCountdown());
    // 着席後は entrance が画面を guest カットにするので、director の内部カットも合わせる（1 回だけ）
    if (!this.hasSyncedSeatedCut && openingElapsedMs !== null && openingElapsedMs >= SEATED_MS) {
      this.hasSyncedSeatedCut = true;
      this.dispatch({ type: 'sync-cut', cut: 'guest', nowMs });
    }
    this.render(nowMs);
  }

  receive(message: PeerMessage, nowMs: number): void {
    // 相手の音声認識。番組の状態機械には関係しないのでここで受ける（相手の役割の色で出す）
    if (message.type === 'caption:live') {
      this.live.set(this.options.role === 'host' ? 'guest' : 'host', message.text, nowMs);
      return;
    }
    this.dispatch({ type: 'peer-message', message, nowMs });
  }

  /** 自分の声の認識結果。自分の画面に出し、相手の画面（と相手側の録画）にも送る */
  setLocalSpeech(text: string, isFinal: boolean, nowMs: number): void {
    const { role, outputs } = this.options;
    const sent = Array.from(text.trim()).slice(-LIVE_CAPTION_MAX_LENGTH).join('');
    if (sent === '') return;
    this.live.set(role, sent, nowMs);
    // 認識途中は頻繁に届くが、取りこぼしても次の結果で追いつくので送れなくても警告しない
    outputs.send({ type: 'caption:live', text: sent, isFinal, sentAt: nowMs });
  }

  selectTopic(topicId: string, nowMs: number): void {
    this.dispatch({ type: 'select-topic', topicId, nowMs });
  }

  /** 開発用。司会だけが飛ばせる */
  skipSegment(nowMs: number): void {
    this.dispatch({ type: 'skip-segment', nowMs });
  }

  levels(hostLevel: number, guestLevel: number, nowMs: number): void {
    // OP のカメラパスが優先される間は director の状態も進めない（CameraDirector の isSuspended と同じ効果）。
    // ShowEvent の levels には isSuspended を通す口が無いので、ここで止める
    // カウントダウン中もゲストは袖で待っている（非表示）ので、寄りカットで空の席を映さないよう同じく止める
    if (this.isCountdown()) return;
    const elapsedMs = this.openingElapsedMs(nowMs);
    if (elapsedMs !== null && isOpeningCameraActive(elapsedMs)) return;
    this.dispatch({ type: 'levels', hostLevel, guestLevel, nowMs });
  }

  /** スキップ・相手の退出・トップへ戻るとき。以降は次の start まで古いメッセージを無視する */
  reset(): void {
    this.hasSyncedSeatedCut = false;
    this.dispatch({ type: 'reset' });
    this.hasPlayedCountdownVoice = false;
    this.options.outputs.recognizer?.setEnabled(false);
    this.live.clear();
    this.options.outputs.overlay.hide();
    this.options.outputs.entrance?.update(null, false);
  }

  /**
   * 最後のパート（エンディング）の最中か。ゲストは司会より少し遅れて終わるため、
   * 先に司会が leave した場合を「退出」ではなく「番組の終わり」として扱うのに使う
   */
  isInFinalSegment(): boolean {
    const { phase, segmentIndex, config } = this.state;
    return phase === 'running' && segmentIndex === config.timeline.length - 1;
  }

  getDebugInfo(): ShowDebugInfo | null {
    const { phase, segmentIndex, config, cut } = this.state;
    if (phase === 'idle' || segmentIndex === null) return null;
    return { segmentLabel: config.timeline[segmentIndex]?.label ?? '-', cut };
  }

  private dispatch(event: ShowEvent): void {
    const previousIndex = this.state.segmentIndex;
    const transition = transitionShow(this.state, event);
    // 効果の中（finished → 呼び出し側が reset）で状態が差し替わっても上書きされないよう、先に代入する
    this.state = transition.state;
    for (const effect of transition.effects) this.runEffect(effect);
    const { segmentIndex, config } = transition.state;
    if (segmentIndex !== null && segmentIndex !== previousIndex) {
      const kind = config.timeline[segmentIndex]?.kind;
      if (kind) this.options.outputs.onSegmentChange?.(kind);
    }
  }

  // オプションが何も無いときは引数ごと省く（play(key) と同じ呼び出しにする）
  private playOptions(effect: Extract<ShowEffect, { type: 'play-media' }>): [PlayOptions] | [] {
    const options: PlayOptions = {};
    if (effect.fadeInMs !== undefined) options.fadeInMs = effect.fadeInMs;
    // 開発用の倍速では番組が早く終わるので、曲の合わせ先も同じだけ縮める
    if (effect.untilShowEndMs !== undefined) {
      options.endsInMs = effect.untilShowEndMs / this.options.speed;
    }
    return Object.keys(options).length > 0 ? [options] : [];
  }

  private runEffect(effect: ShowEffect): void {
    const { outputs, speed } = this.options;
    switch (effect.type) {
      case 'send':
        if (!outputs.send(this.scaleForSpeed(effect.message, speed))) {
          console.warn(
            `[show] ${effect.message.type} を送れませんでした（チャネルが閉じています）`,
          );
        }
        return;
      case 'play-media':
        outputs.media.play(effect.key, ...this.playOptions(effect));
        return;
      case 'stop-media':
        outputs.media.stopAll();
        return;
      case 'set-camera':
        outputs.scene.setCameraCut(effect.cut);
        return;
      case 'finished':
        outputs.onFinished();
        return;
    }
  }

  /**
   * 倍速時はゲストの時計も同じ速さで進めたいので、残り時間を実時間に直して送る。
   * ゲストは倍率を持たず司会の show:segment にだけ従う（開発用。speed=1 では素通し）
   */
  private scaleForSpeed(message: PeerMessage, speed: number): PeerMessage {
    if (message.type !== 'show:segment' || speed === 1) return message;
    return { ...message, remainingMs: message.remainingMs / speed };
  }

  private render(nowMs: number): void {
    const { state } = this;
    const { outputs } = this.options;
    if (state.phase === 'idle' || state.segmentIndex === null) return;
    const segment = state.config.timeline[state.segmentIndex];
    const remainingMs =
      state.role === 'host'
        ? state.hostClock?.totalRemainingMs(nowMs)
        : state.guestClock.totalRemainingMs(nowMs);
    if (!segment || remainingMs === null || remainingMs === undefined) return;
    const isTopicSegment = segment.kind === 'topic';
    const topicText =
      isTopicSegment && state.topic?.chosenId
        ? (findTopic(this.options.topics, state.topic.chosenId)?.text ?? null)
        : null;
    const isChoosing = isTopicSegment && state.topic !== null && state.topic.chosenId === null;
    const topicChoices = isChoosing ? this.resolveChoices(state.topic?.choiceIds ?? []) : [];
    // ゲスト側は相手から guest:profile を受け取らない（自分のプロフィールを送る側）ので、
    // 自分のプロフィールで補う。これで司会と同じ台本・同じ時刻で字幕が出る
    const script = this.scriptFor(segment.kind, state.guestProfile ?? this.options.ownProfile);
    const elapsedMs = segment.durationMs - this.segmentRemainingMs(nowMs);
    const activeLine = findActiveLine(script, elapsedMs);
    // 台本つきのパートは、台本が終わったあとから STT に切り替える（行間では認識しない）
    const isScriptFinished =
      script.length > 0 && elapsedMs >= Math.max(...script.map((line) => line.endMs));
    const isLiveCaption = LIVE_CAPTION_KINDS.has(segment.kind) || isScriptFinished;
    outputs.recognizer?.setEnabled(isLiveCaption);
    const isCountdown = segment.kind === 'countdown';
    if (isCountdown) this.playCountdownVoice(elapsedMs, segment.durationMs);
    else this.hasPlayedCountdownVoice = false;
    outputs.overlay.render({
      kind: segment.kind,
      label: segment.label,
      // 番組全体の残り（パートの残りではない）
      remainingMs,
      role: state.role,
      guestProfile: state.guestProfile,
      canSkip: (this.options.canSkip ?? false) && state.role === 'host',
      topicText,
      topicChoices,
      caption: activeLine
        ? captionFor(activeLine, elapsedMs)
        : isLiveCaption
          ? this.live.current(nowMs)
          : null,
      choiceRemainingMs: isChoosing
        ? Math.max(0, TOPIC_CHOICE_MS - (segment.durationMs - this.segmentRemainingMs(nowMs)))
        : 0,
    });
  }

  /**
   * 声は各自の時計で 1 回だけ流す（通信は増やさない）。遅れすぎたときは鳴らさず既読にする。
   * 声の終わりをカウントダウンの終わり（= OP の頭）に合わせる。頭から流すと、声が素材の
   * 長さ分だけ早く終わって OP との間が空く（素材 5s・パート 7s なら 2s 早い）
   */
  private playCountdownVoice(elapsedMs: number, segmentDurationMs: number): void {
    if (shouldPlayCountdownVoice(elapsedMs, this.hasPlayedCountdownVoice)) {
      const endsInMs = (segmentDurationMs - elapsedMs) / this.options.speed;
      this.options.outputs.media.play(COUNTDOWN_VOICE_KEY, { endsInMs });
    }
    if (elapsedMs >= 0) this.hasPlayedCountdownVoice = true;
  }

  /** パートごとの台本。いまはオープニングだけ。ゲスト情報が未着の間は紹介文を含めない */
  private scriptFor(kind: SegmentKind, profile: GuestProfile | null): ScriptLine[] {
    if (kind !== 'opening') return [];
    return buildOpeningScript(profile);
  }

  /** 未知の ID（相手の topics.json との食い違い）は黙って落とさず警告する */
  private resolveChoices(ids: readonly string[]): Topic[] {
    const choices: Topic[] = [];
    for (const id of ids) {
      const topic = findTopic(this.options.topics, id);
      if (topic) choices.push(topic);
      else console.warn(`[show] 未知のお題 ID を無視しました: ${id}`);
    }
    return choices;
  }

  /** 今がカウントダウン（OP の前の秒読み）か */
  private isCountdown(): boolean {
    const { state } = this;
    if (state.phase !== 'running' || state.segmentIndex === null) return false;
    return state.config.timeline[state.segmentIndex]?.kind === 'countdown';
  }

  /** 今が OP なら、その経過時間（render の台本と同じ値）。OP の外・番組外は null */
  private openingElapsedMs(nowMs: number): number | null {
    const { state } = this;
    if (state.phase !== 'running' || state.segmentIndex === null) return null;
    const segment = state.config.timeline[state.segmentIndex];
    if (segment?.kind !== 'opening') return null;
    return segment.durationMs - this.segmentRemainingMs(nowMs);
  }

  private segmentRemainingMs(nowMs: number): number {
    const position =
      this.state.role === 'host'
        ? this.state.hostClock?.current(nowMs)
        : this.state.guestClock.current(nowMs);
    return position && position !== 'finished' ? position.remainingMs : 0;
  }
}
