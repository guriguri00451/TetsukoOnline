// 動作確認の動画を録る（Issue #61）。司会・ゲスト・観戦者の 3 つのブラウザを Playwright で動かし、
// 観戦者の画面（司会が合成した番組画面の中継）だけを録画する。
//
//   npm run record:demo -- --face <顔が映った動画> [--seconds 20] [--name demo] [--show-speed 1] [--headed]
//
// 変換した顔動画は ~/.cache/tetsuko-online/ に置き、どの worktree からも --face なしで使い回す。
// 動画は videos/<name>_<時刻>.mp4、確認用の静止画の一覧は同じ名前の _sheet.png に出る。
import { spawn, execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { argv, env, exit, kill, pid, stdout, stderr } from 'node:process';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WORK_DIR = join(ROOT, '.record');
const VIDEO_DIR = join(ROOT, 'videos');
// 顔動画は個人のファイルなのでリポジトリにもパスを書かない。worktree の外に一度だけ変換して共有する
const FACE_CACHE_DIR = env.TETSUKO_RECORD_CACHE ?? join(homedir(), '.cache', 'tetsuko-online');
const FAKE_VIDEO = join(FACE_CACHE_DIR, 'face.y4m');
const FAKE_AUDIO = join(FACE_CACHE_DIR, 'face.wav');
const VIEWPORT = { width: 1280, height: 720 };
// y4m は無圧縮なので、顔トラッキングに足りる最小限の解像度に落とす（640x360・30fps で 8 秒 ≒ 80MB）
const FAKE_VIDEO_FILTER = 'scale=640:-2,fps=30';
const SERVER_READY_TIMEOUT_MS = 60_000;
const STEP_TIMEOUT_MS = 90_000;
const SHEET_TILES = 16;

const GUEST_PROFILE = {
  title: '動画で確認する係の', // 8〜20 文字
  name: 'テスト', // 20 文字まで
  intro: '毎日ブラウザを自動で動かしている', // 15〜60 文字
};

function parseOptions() {
  const { values } = parseArgs({
    args: argv.slice(2),
    options: {
      face: { type: 'string' },
      seconds: { type: 'string', default: '20' },
      name: { type: 'string', default: 'demo' },
      'show-speed': { type: 'string', default: '1' },
      headed: { type: 'boolean', default: false },
    },
  });
  const seconds = Number(values.seconds);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('--seconds は正の数で指定してね');
  if (!/^[\w-]+$/.test(values.name)) throw new Error('--name は英数字・_・- だけにしてね');
  return { ...values, seconds, showSpeed: values['show-speed'] };
}

function log(message) {
  stdout.write(`[record] ${message}\n`);
}

function runFfmpeg(args) {
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...args], { stdio: 'inherit' });
}

/** Chromium の偽カメラ・偽マイクは y4m と wav しか読めないので、元の動画から作る */
function prepareFakeMedia(facePath) {
  mkdirSync(FACE_CACHE_DIR, { recursive: true });
  if (facePath === undefined) {
    if (existsSync(FAKE_VIDEO) && existsSync(FAKE_AUDIO)) return;
    throw new Error(
      `初回は --face <顔が映った動画> を指定してね（${FACE_CACHE_DIR} に変換して、次回からはどの worktree でも使い回す）`,
    );
  }
  if (!existsSync(facePath)) throw new Error(`--face のファイルが見つからない: ${facePath}`);
  log(`偽カメラ用に変換: ${facePath} → ${FACE_CACHE_DIR}`);
  // 別のセッションが録画中に読んでいるかもしれないので、一時ファイルに書いてから差し替える
  const tempVideo = join(FACE_CACHE_DIR, `face.${pid}.y4m`);
  const tempAudio = join(FACE_CACHE_DIR, `face.${pid}.wav`);
  runFfmpeg(['-i', facePath, '-an', '-vf', FAKE_VIDEO_FILTER, '-pix_fmt', 'yuv420p', tempVideo]);
  runFfmpeg(
    hasAudioStream(facePath)
      ? audioFromVideoArgs(facePath, tempAudio)
      : silenceArgs(facePath, tempAudio),
  );
  renameSync(tempVideo, FAKE_VIDEO);
  renameSync(tempAudio, FAKE_AUDIO);
}

function hasAudioStream(path) {
  const args = [
    '-v',
    'error',
    '-select_streams',
    'a',
    '-show_entries',
    'stream=index',
    '-of',
    'csv=p=0',
    path,
  ];
  return execFileSync('ffprobe', args).toString().trim() !== '';
}

function audioFromVideoArgs(videoPath, outPath) {
  return ['-i', videoPath, '-vn', '-ac', '1', '-ar', '48000', outPath];
}

/** 音声トラックの無い動画では、映像と同じ長さの無音を偽マイクにする */
function silenceArgs(videoPath, outPath) {
  const duration = readDuration(videoPath);
  return ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(duration), outPath];
}

function readDuration(path) {
  const args = ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path];
  return Number(execFileSync('ffprobe', args).toString().trim());
}

function findFreePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

/**
 * 他の worktree の dev サーバ（5173 / 8787）が動いていても、このチェックアウトのコードを撮れるよう、
 * 空いているポートで専用の Worker と Vite を立てる
 */
async function startServers() {
  if (!existsSync(join(ROOT, 'web', 'dist'))) {
    // wrangler.jsonc の assets.directory が ../web/dist を指しているため、未ビルドだと wrangler dev が失敗する
    log('web/dist が無いので先にビルド');
    execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });
  }
  const [webPort, workerPort, inspectorPort] = [
    await findFreePort(),
    await findFreePort(),
    await findFreePort(),
  ];
  const logDir = join(WORK_DIR, 'logs');
  mkdirSync(logDir, { recursive: true });
  const worker = spawnServer(
    'worker',
    join(ROOT, 'worker'),
    [
      'wrangler',
      'dev',
      '--ip',
      '127.0.0.1',
      '--port',
      String(workerPort),
      '--inspector-port',
      String(inspectorPort),
    ],
    logDir,
  );
  const web = spawnServer(
    'web',
    join(ROOT, 'web'),
    ['vite', '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'],
    logDir,
    { TETSUKO_WORKER_ORIGIN: `http://127.0.0.1:${workerPort}` },
  );
  const servers = [worker, web];
  try {
    await waitForHttp(`http://127.0.0.1:${workerPort}/`, servers);
    await waitForHttp(`http://127.0.0.1:${webPort}/`, servers);
  } catch (error) {
    stopServers(servers);
    throw error;
  }
  log(`サーバ起動: web :${webPort} / worker :${workerPort}（ログは .record/logs/）`);
  return { baseUrl: `http://127.0.0.1:${webPort}`, servers };
}

function spawnServer(name, cwd, args, logDir, extraEnv = {}) {
  // npx → wrangler → workerd と子が多段になるので、プロセスグループごと止められるよう detached にする
  const child = spawn('npx', args, { cwd, detached: true, env: { ...env, ...extraEnv } });
  const logFile = createWriteStream(join(logDir, `${name}.log`));
  child.stdout.pipe(logFile);
  child.stderr.pipe(logFile);
  return { name, child };
}

async function waitForHttp(url, servers) {
  const deadline = Date.now() + SERVER_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const exited = servers.find(({ child }) => child.exitCode !== null);
    if (exited)
      throw new Error(
        `${exited.name} サーバが起動中に終了した（.record/logs/${exited.name}.log を見てね）`,
      );
    try {
      await globalThis.fetch(url);
      return;
    } catch {
      // まだ listen していない。少し待って再試行する
      await sleep(500);
    }
  }
  throw new Error(`${url} が ${SERVER_READY_TIMEOUT_MS / 1000} 秒以内に応答しなかった`);
}

function stopServers(servers) {
  for (const { child } of servers) {
    if (child.exitCode !== null) continue;
    try {
      kill(-child.pid, 'SIGTERM');
    } catch (error) {
      stderr.write(`[record] サーバの停止に失敗（PID ${child.pid}）: ${error.message}\n`);
    }
  }
}

/** 録画開始からの経過秒つきで出来事を残す。静止画の切り出しと、動画を見る人の目印に使う */
function createTimeline() {
  const startedAt = Date.now();
  const events = [];
  return {
    mark(label) {
      const seconds = (Date.now() - startedAt) / 1000;
      events.push({ seconds, label });
      log(`t=${seconds.toFixed(1)}s ${label}`);
    },
    events,
  };
}

async function openPage(context, name, url, pageErrors) {
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(`[${name}] ${error.message}`));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // MediaPipe が起動時に出す情報ログ。console.error で出るがエラーではない
    if (message.text().startsWith('INFO:')) return;
    const { url: source } = message.location();
    // favicon を置いていないので毎回 404 になる。アプリの不具合ではない
    if (source.endsWith('/favicon.ico')) return;
    pageErrors.push(`[${name}] console.error: ${message.text()}${source ? ` (${source})` : ''}`);
  });
  await page.goto(url);
  return page;
}

async function enterAsHost(page) {
  await page.click('#entry-start', { timeout: STEP_TIMEOUT_MS });
  // ?role=host なら、準備が終わると自動で待機に入る
  await page.waitForSelector('#lobby-waiting', { state: 'visible', timeout: STEP_TIMEOUT_MS });
}

async function enterAsGuest(page) {
  await page.click('#entry-start', { timeout: STEP_TIMEOUT_MS });
  await page.waitForSelector('#lobby-title', { state: 'visible', timeout: STEP_TIMEOUT_MS });
  await page.fill('#lobby-title', GUEST_PROFILE.title);
  await page.fill('#lobby-name', GUEST_PROFILE.name);
  await page.fill('#lobby-intro', GUEST_PROFILE.intro);
  await page.click('#lobby-start');
}

async function acceptRecording(page) {
  await page.click('#consent-ok', { timeout: STEP_TIMEOUT_MS });
}

/** 開発ビルドのデバッグ表示から描画 fps を読む。重すぎると映像がコマ送りになるので、動画と一緒に報告する */
async function readRenderFps(page) {
  const text = await page.locator('#debug').textContent();
  return /render fps: ([\d.]+)/.exec(text ?? '')?.[1] ?? '不明';
}

async function runScenario(browser, baseUrl, options, outBase) {
  const session = `rec-${Date.now().toString(36)}`;
  const pageErrors = [];
  const spectatorContext = await browser.newContext({
    viewport: VIEWPORT,
    recordVideo: { dir: WORK_DIR, size: VIEWPORT },
  });
  const timeline = createTimeline();
  const spectator = await openPage(
    spectatorContext,
    'spectator',
    `${baseUrl}/?session=${session}&watch`,
    pageErrors,
  );
  timeline.mark('観戦画面を開いた（QR で待機）');

  const callerContext = await browser.newContext({
    viewport: VIEWPORT,
    permissions: ['camera', 'microphone'],
  });
  const host = await openPage(
    callerContext,
    'host',
    `${baseUrl}/?session=${session}&role=host&showSpeed=${options.showSpeed}`,
    pageErrors,
  );
  await enterAsHost(host);
  timeline.mark('司会が待機に入った');
  const guest = await openPage(
    callerContext,
    'guest',
    `${baseUrl}/?session=${session}&role=guest`,
    pageErrors,
  );
  await enterAsGuest(guest);
  timeline.mark('ゲストがプロフィールを入力して待機に入った');

  await Promise.all([acceptRecording(host), acceptRecording(guest)]);
  timeline.mark('2 人とも収録に OK した');
  await host.waitForSelector('#show', { state: 'visible', timeout: STEP_TIMEOUT_MS });
  timeline.mark('番組が始まった');
  await spectator.waitForTimeout(options.seconds * 1000);
  timeline.mark(`番組開始から ${options.seconds} 秒`);

  timeline.mark(
    `描画 fps: 司会 ${await readRenderFps(host)} / ゲスト ${await readRenderFps(guest)}`,
  );
  await host.screenshot({ path: `${outBase}_host.png` });
  await guest.screenshot({ path: `${outBase}_guest.png` });
  const video = spectator.video();
  await spectatorContext.close();
  await callerContext.close();
  return { webmPath: await video.path(), timeline: timeline.events, pageErrors };
}

/** 録画の成否だけで終わりにせず、静止画を並べて中身を確かめられるようにする */
function writeContactSheet(mp4Path, sheetPath) {
  const duration = readDuration(mp4Path);
  const interval = duration / SHEET_TILES;
  runFfmpeg([
    '-i',
    mp4Path,
    '-vf',
    `fps=1/${interval},scale=480:-2,tile=4x4`,
    '-frames:v',
    '1',
    sheetPath,
  ]);
  return interval;
}

function formatLocalStamp(date) {
  const pad = (value) => String(value).padStart(2, '0');
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  return `${day}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

async function main() {
  const options = parseOptions();
  prepareFakeMedia(options.face);
  mkdirSync(VIDEO_DIR, { recursive: true });
  const stamp = formatLocalStamp(new Date());
  const outBase = join(VIDEO_DIR, `${options.name}_${stamp}`);

  const { baseUrl, servers } = await startServers();
  const browser = await chromium.launch({
    headless: !options.headed,
    // 既定の headless shell は GPU を使えず、3 ページ分の描画が 2fps 程度まで落ちる。新しい headless（本体と同じ Chromium）を使う
    channel: 'chromium',
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-video-capture=${FAKE_VIDEO}`,
      `--use-file-for-fake-audio-capture=${FAKE_AUDIO}`,
      // GPU の無い環境でも WebGL（Three.js・MediaPipe）を CPU で描けるようにする
      '--enable-unsafe-swiftshader',
      // 3 つのページを同時に動かすので、裏のページの描画やタイマーを間引かせない
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
    ],
  });
  try {
    const result = await runScenario(browser, baseUrl, options, outBase);
    runFfmpeg([
      '-i',
      result.webmPath,
      '-c:v',
      'libx264',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      `${outBase}.mp4`,
    ]);
    const interval = writeContactSheet(`${outBase}.mp4`, `${outBase}_sheet.png`);
    log(`動画: ${outBase}.mp4`);
    log(`静止画の一覧: ${outBase}_sheet.png（${interval.toFixed(1)} 秒ごと、左上から右へ）`);
    log(`司会・ゲストの最後の画面: ${outBase}_host.png / ${outBase}_guest.png`);
    for (const { seconds, label } of result.timeline) log(`  ${seconds.toFixed(1)}s ${label}`);
    if (result.pageErrors.length > 0) {
      stderr.write(
        `[record] ページで出たエラー（${result.pageErrors.length} 件）:\n${result.pageErrors.join('\n')}\n`,
      );
    }
  } finally {
    await browser.close();
    stopServers(servers);
  }
}

main().catch((error) => {
  stderr.write(`[record] 失敗: ${error.message}\n`);
  exit(1);
});
