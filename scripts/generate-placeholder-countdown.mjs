// カウントダウンの仮素材（声の代わりのビープ 1 本）を作る。
// 本番の TTS 音声ができたら、同じファイル名で置き換える。
// 乱数・時刻を使わないので、何度実行しても同じバイト列になる。
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Buffer } from 'node:buffer';
import { stdout } from 'node:process';

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'web', 'public');
const SAMPLE_RATE = 16000;
const BEEP_SECONDS = 0.3;
const FADE_SECONDS = 0.02;
const AMPLITUDE = 0.3;
const TOTAL_SECONDS = 5;
// 「5 秒前」「4」「3」「2」「1」の代わりに、1 秒おきに音程を下げたビープを 1 本に並べる
const BEEP_HZ = [660, 600, 540, 480, 420];

function countdownWav() {
  const total = TOTAL_SECONDS * SAMPLE_RATE;
  const count = Math.round(BEEP_SECONDS * SAMPLE_RATE);
  const fade = Math.round(FADE_SECONDS * SAMPLE_RATE);
  const buffer = Buffer.alloc(44 + total * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + total * 2, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(total * 2, 40);
  BEEP_HZ.forEach((hz, second) => {
    for (let i = 0; i < count; i++) {
      const envelope = Math.min(1, i / fade, (count - 1 - i) / fade);
      const value = Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE) * AMPLITUDE * envelope;
      buffer.writeInt16LE(Math.round(value * 32767), 44 + (second * SAMPLE_RATE + i) * 2);
    }
  });
  return buffer;
}

mkdirSync(join(publicDir, 'audio'), { recursive: true });
writeFileSync(join(publicDir, 'audio', 'countdown.wav'), countdownWav());
stdout.write('generated audio/countdown.wav\n');
