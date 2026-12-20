// カウントダウンの仮素材（声の代わりのビープ 1 本と、手のスプライトシートの代わりの図形）を作る。
// 本番の TTS 音声・Gemini 生成のスプライトができたら、同じファイル名で置き換える。
// 乱数・時刻を使わないので、何度実行しても同じバイト列になる。
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Buffer } from 'node:buffer';
import { deflateSync } from 'node:zlib';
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

const FRAME_COUNT = 10;
const FRAME_WIDTH = 320;
const FRAME_HEIGHT = 180;
// 手の代わりの四角。左下から入り、中央で止まり、右上へ抜ける（コマ番号 0〜9）
const BOX_SIZE = 50;
const BOX_CENTERS = [
  [-20, 200], [20, 170], [60, 140], [120, 110], [125, 105],
  [150, 90], [200, 70], [250, 50], [300, 30], [360, 10],
]; // prettier-ignore

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const chunk = Buffer.alloc(8 + data.length + 4);
  chunk.writeUInt32BE(data.length, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(body), 8 + data.length);
  return chunk;
}

function spriteSheetPng() {
  const width = FRAME_WIDTH * FRAME_COUNT;
  const stride = 1 + width * 4;
  const raw = Buffer.alloc(stride * FRAME_HEIGHT); // フィルタ 0・全画素透明
  BOX_CENTERS.forEach(([cx, cy], frame) => {
    for (let y = Math.max(0, cy - BOX_SIZE); y < Math.min(FRAME_HEIGHT, cy + BOX_SIZE); y++) {
      for (let x = Math.max(0, cx - BOX_SIZE); x < Math.min(FRAME_WIDTH, cx + BOX_SIZE); x++) {
        raw.writeUInt32BE(0xf0c8a0ff, y * stride + 1 + (frame * FRAME_WIDTH + x) * 4);
      }
    }
  });
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(FRAME_HEIGHT, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(join(publicDir, 'audio'), { recursive: true });
mkdirSync(join(publicDir, 'images'), { recursive: true });
writeFileSync(join(publicDir, 'audio', 'countdown.wav'), countdownWav());
stdout.write('generated audio/countdown.wav\n');
writeFileSync(join(publicDir, 'images', 'cue-hand.png'), spriteSheetPng());
stdout.write('generated images/cue-hand.png\n');
