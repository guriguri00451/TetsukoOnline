// 仮 BGM・ジングルの WAV 生成（SPEC 6.2）。本番の曲ができたら web/public/media.json の指す先を差し替える。
// 乱数・時刻を使わない：何度実行してもバイト列が同じになり、git 差分が出ない。
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Buffer } from 'node:buffer';
import { stdout } from 'node:process';

const SAMPLE_RATE = 16000;
const AMPLITUDE = 0.3;
// 音の頭と終わりを滑らかにしてクリックノイズを避ける
const FADE_SECONDS = 0.02;
const NOTE_SECONDS = 0.5;
const C_MAJOR_HZ = [261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25];

const outputDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'web', 'public', 'audio');

const TRACKS = [
  { file: 'op.wav', seconds: 25 },
  { file: 'eyecatch.wav', seconds: 5 },
  { file: 'ending.wav', seconds: 10 },
];

function renderScale(totalSeconds) {
  const totalSamples = totalSeconds * SAMPLE_RATE;
  const noteSamples = Math.round(NOTE_SECONDS * SAMPLE_RATE);
  const fadeSamples = Math.round(FADE_SECONDS * SAMPLE_RATE);
  const samples = new Int16Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const noteIndex = Math.floor(i / noteSamples);
    const positionInNote = i % noteSamples;
    // 上って下りる音階を繰り返す
    const step = noteIndex % 14;
    const hz = C_MAJOR_HZ[step < 8 ? step : 14 - step];
    const fade = Math.min(
      1,
      positionInNote / fadeSamples,
      (noteSamples - 1 - positionInNote) / fadeSamples,
    );
    const value = Math.sin((2 * Math.PI * hz * positionInNote) / SAMPLE_RATE) * AMPLITUDE * fade;
    samples[i] = Math.round(value * 32767);
  }
  return samples;
}

function encodeWav(samples) {
  const dataBytes = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataBytes);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // モノラル
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataBytes, 40);
  samples.forEach((sample, index) => buffer.writeInt16LE(sample, 44 + index * 2));
  return buffer;
}

mkdirSync(outputDir, { recursive: true });
for (const { file, seconds } of TRACKS) {
  writeFileSync(join(outputDir, file), encodeWav(renderScale(seconds)));
  stdout.write(`generated ${file} (${seconds}s)\n`);
}
