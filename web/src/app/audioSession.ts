/** Safari 17+ の navigator.audioSession。TypeScript の lib.dom にまだ無いので必要な分だけ定義する */
interface AudioSessionLike {
  type: string;
}

/**
 * iOS はマイクを使っている間、相手の声が受話口から小さく鳴ることがある。
 * 通話向けのセッションだと明示して、スピーカーから普通の音量で鳴らす。
 * API の無いブラウザ（Chrome・古い Safari）では何もしない
 */
export function preferPlayAndRecordSession(nav: { audioSession?: AudioSessionLike }): void {
  if (nav.audioSession === undefined) return;
  nav.audioSession.type = 'play-and-record';
}
