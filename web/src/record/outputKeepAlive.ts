/**
 * 約 -70 dB。完全な無音だと、Bluetooth イヤホンや OS の出力が眠って、
 * 最初の音（カウントダウンの「5 秒前」）の頭が欠ける・遅れる。聞こえない程度の信号を流して起こしておく。
 * 録画ミックスにはつながず、スピーカーにだけ出す
 */
export const KEEP_ALIVE_GAIN = 0.0003;
const KEEP_ALIVE_HZ = 440;

/** 戻り値で止める。AudioContext を閉じるだけでも止まる */
export function startOutputKeepAlive(audioContext: AudioContext): () => void {
  const oscillator = audioContext.createOscillator();
  oscillator.frequency.value = KEEP_ALIVE_HZ;
  const gain = audioContext.createGain();
  gain.gain.value = KEEP_ALIVE_GAIN;
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start();
  return () => {
    oscillator.stop();
    oscillator.disconnect();
    gain.disconnect();
  };
}
