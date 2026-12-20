import { FLIP_CLASS, toggleMirrorFlip } from './app/mirrorFlip';
import './styles/tokens.css';
import './styles/base.css';
import './styles/lobby.css';
import './styles/look-editor.css';
import './styles/show.css';
import './styles/record.css';
import './styles/spectator.css';
import './styles/entry.css';
import './styles/mobile.css';
// 字幕用に同梱（SIL OFL）。日本語は unicode-range で分割されていて、使う文字のぶんだけ読み込まれる
import '@fontsource/m-plus-rounded-1c/japanese-500.css';
import '@fontsource/m-plus-rounded-1c/latin-500.css';
import { CanvasTexture, type Group } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  computeHeadTarget,
  createLostTarget,
  createRestTarget,
  determineFaceStatus,
  stepTowardTarget,
  type FaceStatus,
  type HeadTarget,
  type TranslationBaseline,
} from './app/headTarget';
import { LOST_EXPRESSION, stepExpression } from './app/expression';
import type { ExpressionWeights } from './face/expression';
import { REFERENCE_FRAME_MS } from './face/math';
import { FaceTracker } from './face/tracker';
import { FaceUnwrapper } from './face/unwrap';
import {
  createFaceMesh,
  applyGuestLook,
  createAvatarFactory,
  createGuestAvatarFactory,
  createStudioScene,
  createVideoFaceTexture,
  findRequiredNodes,
  loadAvatarTemplate,
  loadGuestPartsTemplate,
  loadRoom,
  resolveExpressionStrength,
  resolveMaxJawDropCm,
  resolveMouthStyle,
  setHeadPose,
  type PictureInPicture,
  type ScreenRect,
} from './studio';
import { startCall, type Call, type CallOptions } from './app/call';
import { SPECTATOR_CAPTURE_FPS } from './net/spectatorSender';
import { isWatchMode, parseRoleParam, parseSessionParam } from './net/sessionParam';
import QRCode from 'qrcode';
import { mountQrPanel } from './spectator/qrPanel';
import { startSpectator } from './spectator/spectatorClient';
import {
  createAudioLevelReaderFactory,
  LevelMonitor,
  loadShowAssets,
  type ShowAssets,
} from './app/showAssets';
import { createGuestEntranceStage, type GuestEntranceStage } from './app/guestEntranceStage';
import type { GuestAnimator } from './studio/guestAnimator';
import { createAnimatedGuestAvatarFactory } from './studio/guestAvatar';
import { parseShowSpeed, ShowRunner, type ShowDebugInfo } from './app/showRunner';
import { ConsentFlow } from './app/consentFlow';
import { ShowRecording } from './app/showRecording';
import { concludeRecordedShow } from './app/showEnd';
import { startOutputKeepAlive } from './record/outputKeepAlive';
import { createRecordingAudioMix, type RecordingAudioMix } from './record/audioMix';
import { RecordingCompositor, type RecordSource } from './record/compositor';
import { recordingFileName } from './record/fileName';
import { pickMimeType, ShowRecorder } from './record/recorder';
import {
  hideConsent,
  setRecordingIndicator,
  showConsent,
  showConsentResult,
  showSaveScreen,
  updateConsent,
} from './ui/recordScreens';
import {
  getShowOverlay,
  hideShowOverlay,
  onSkipClick,
  onTopicChoose,
  renderShowOverlay,
} from './ui/showOverlay';
import { createSpeechRecognizer, findRecognitionConstructor } from './show/recognizer';
import { PEER_LEFT_NOTICE, PEER_LEFT_NOTICE_MS, type CallState, type Seat } from './app/callLogic';
import { detectBrowserSupport } from './app/browserSupport';
import { describeCameraError } from './app/cameraError';
import { releaseCameraStream } from './app/cameraStream';
import { onCameraPermissionGranted } from './app/cameraPermission';
import { enterFullscreenSoon } from './app/fullscreen';
import { withTimeout } from './app/withTimeout';
import { onRetryClick, onStartClick, showEntryScreen, hideEntryScreens } from './ui/entryScreens';
import { createCallStage, type CallStage } from './app/callStage';
import { parsePoseDelay } from './app/remotePose';
import { MIC_CONSTRAINTS } from './net/peer';
import { FpsCounter, formatDebugText, shouldShowDebug } from './ui/debugOverlay';
import { showFatalError } from './ui/errorOverlay';
import { DEFAULT_GUEST_LOOK, type GuestLook, type Role } from '@tetsuko/shared';
import type { CameraCut } from './show/cameraDirector';
import type { GuestProfile } from './ui/lobbyForm';
import { getLookStorage, loadGuestLook, saveGuestLook } from './app/lookStorage';
import { mountLookEditor, type LookEditor } from './ui/lookEditor';
import {
  getLobbyScreen,
  nextTabIndex,
  setLobbyState,
  syncLobbyForm,
  waitingMessage,
} from './ui/lobbyScreen';

const MIRROR_KEY = 'm';
const PIP_VISIBLE_CLASS = 'is-visible';
/** トップの楽屋の鏡を出している間 body に付くクラス（lobby.css） */
const MIRROR_CLASS = 'is-mirror';
// キーボードの表示アニメーションが終わってから scrollIntoView しないと位置がずれる
const KEYBOARD_SETTLE_MS = 300;
// 遅い回線の初回（wasm 約 10MB＋モデル）でも終わる長さ。これを超えたら止まっていると見なして理由を出す
const TRACKER_START_TIMEOUT_MS = 60_000;
const RECORD_NOTICE_MS = 6000;
// 画面では 240px で表示する QR を、拡大してもにじまないよう倍の解像度で描く
const QR_PIXEL_SIZE = 480;

type FaceTrackerCallback = ConstructorParameters<typeof FaceTracker>[1];

function requireElement<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`#${id} not found or wrong element type`);
  return element;
}

/**
 * カメラとマイクを 1 回の getUserMedia で聞く（許可ダイアログを 1 回にまとめるため）。
 * マイクはここでは許可を取るだけで、すぐ止める。待機を始めるまで録音中表示を出さないのと、
 * 許可済みなら begin() 側の取得ではダイアログが出ないため。
 * 失敗はそのまま投げる（describeCameraError が DOMException.name で分類するため、包まない）。
 */
async function startCamera(video: HTMLVideoElement): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: 1280, height: 720 },
    audio: MIC_CONSTRAINTS,
  });
  for (const track of stream.getAudioTracks()) {
    track.stop();
    stream.removeTrack(track);
  }
  video.srcObject = stream;
  await video.play();
  return stream;
}

function canUseWebGL(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}

/** 待機ボタンを押したときに取る（許可は起動時に取得済み）。失敗は理由付きで呼び出し側に伝える */
async function startMicrophone(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: MIC_CONSTRAINTS, video: false });
  } catch (error) {
    throw new Error(
      `マイクを開けませんでした（許可が拒否されたか、デバイスが使えません）: ${String(error)}`,
      { cause: error },
    );
  }
}

function setNotice(element: HTMLElement, text: string | null): void {
  element.textContent = text ?? '';
  element.hidden = text === null;
}

/** `?session=<id>&watch`：カメラ・マイク・3D を使わず、司会の番組画面を映すだけの観戦者モード */
function startWatchMode(): void {
  const sessionParam = parseSessionParam(window.location.search);
  if (sessionParam.kind !== 'session') {
    showFatalError(
      requireElement('error', HTMLElement),
      '観戦するセッションを指定してください',
      new Error('?session=<id>&watch の形で、<id> は英数字と - の 1〜32 文字です'),
    );
    return;
  }
  const spectator = startSpectator(sessionParam.session, {
    root: requireElement('spectator', HTMLElement),
    video: requireElement('spectator-video', HTMLVideoElement),
    status: requireElement('spectator-status', HTMLElement),
    muteButton: requireElement('spectator-mute', HTMLButtonElement),
  });
  const qrPanel = mountQrPanel(
    {
      root: requireElement('spectator-qr', HTMLElement),
      seats: {
        host: requireElement('spectator-qr-host', HTMLElement),
        guest: requireElement('spectator-qr-guest', HTMLElement),
      },
    },
    window.location.origin,
    sessionParam.session,
    // 外部の QR 生成 API には URL（＝セッション ID）を送らず、ブラウザ内で描く
    (qrCanvas, text) => {
      void QRCode.toCanvas(qrCanvas, text, { width: QR_PIXEL_SIZE, margin: 0 }).catch(
        (error: unknown) =>
          showFatalError(
            requireElement('error', HTMLElement),
            'QR コードを作れませんでした',
            error,
          ),
      );
    },
  );
  spectator.onStatusChange((status) => qrPanel.update(status));
}

async function main(): Promise<void> {
  if (isWatchMode(window.location.search)) {
    startWatchMode();
    return;
  }
  const video = requireElement('camera', HTMLVideoElement);
  const canvas = requireElement('stage', HTMLCanvasElement);
  const debugElement = requireElement('debug', HTMLPreElement);
  const isDebugVisible = shouldShowDebug(import.meta.env.DEV, location.search);
  debugElement.hidden = !isDebugVisible;

  const support = detectBrowserSupport({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    hasGetUserMedia: typeof navigator.mediaDevices?.getUserMedia === 'function',
    hasWebGL: canUseWebGL(),
    hasPeerConnection: typeof RTCPeerConnection !== 'undefined',
  });
  if (!support.ok) {
    showEntryScreen({ kind: 'unsupported', reason: support.reason });
    return;
  }

  // glb は 1 回だけ読み、プレビュー・司会席・ゲスト席は複製で作る。無ければ仮モデル
  const loader = new GLTFLoader();
  const template = await loadAvatarTemplate(
    (url) => fetch(url),
    (bytes) => loader.parseAsync(bytes, ''),
  );
  const createHostAvatar = createAvatarFactory(template);
  // glb が無ければ仮パーツ（読み込み側が 404 と壊れたファイルを区別する）
  const guestPartsTemplate = await loadGuestPartsTemplate(
    (url) => fetch(url),
    (bytes) => loader.parseAsync(bytes, ''),
  );
  // プレビューは動かさない（ミキサー不要）。ゲスト席だけ入場のアニメ用に animator を持つ
  const createGuestAvatar = createGuestAvatarFactory(guestPartsTemplate);
  const createAnimatedGuestAvatar = createAnimatedGuestAvatarFactory(guestPartsTemplate);
  const seatGuest: { animator: GuestAnimator | null } = { animator: null };
  const createSeatGuestAvatar = (): Group => {
    const { avatar, animator } = createAnimatedGuestAvatar();
    seatGuest.animator = animator;
    return avatar;
  };
  const room = await loadRoom(
    (url) => fetch(url),
    (bytes) => loader.parseAsync(bytes, ''),
  );

  let studio;
  let unwrapper;
  try {
    // 席とステージは最初から作り、トップでは隠してカメラを 1 体用にする
    // 縦構図はスマホ縦持ち用。PC はウィンドウの形で構図が変わると相手とズレるので横構図に固定する
    const isTouchDevice = window.matchMedia('(pointer: coarse)').matches;
    studio = createStudioScene(canvas, {
      seated: true,
      createHostAvatar,
      createGuestAvatar: createSeatGuestAvatar,
      room,
      allowPortrait: isTouchDevice,
    });
    unwrapper = new FaceUnwrapper();
  } catch (error) {
    throw new Error(`WebGL を初期化できませんでした: ${String(error)}`, { cause: error });
  }
  studio.setSeatsVisible(false);

  const faceTexture = new CanvasTexture(unwrapper.canvas);
  const faceMeshOptions = {
    maxJawDropCm: resolveMaxJawDropCm(window.location.search),
    mouthStyle: resolveMouthStyle(window.location.search),
    expressionStrength: resolveExpressionStrength(window.location.search),
  };
  // トップ（M0 と同じ 1 体のプレビュー）と 2 席のステージを両方持ち、表示だけ切り替える
  const seatedAvatars = studio.seatedAvatars;
  if (!seatedAvatars) throw new Error('seated スタジオにアバターがありません');
  if (seatGuest.animator === null) throw new Error('ゲスト席のアニメーションを作れていません');
  const guestEntrance = createGuestEntranceStage({
    avatar: seatedAvatars.guest,
    animator: seatGuest.animator,
    scene: studio,
  });
  const remoteVideo = requireElement('remote-video', HTMLVideoElement);
  const remoteTexture = createVideoFaceTexture(remoteVideo);
  const stage = createCallStage({
    avatars: seatedAvatars,
    localTexture: faceTexture,
    remoteTexture,
    faceMeshOptions,
  });
  // トップのプレビューは役割ごとに 1 体ずつ持ち、選んでいるほうだけ出す
  const ownLook: { current: GuestLook } = { current: loadGuestLook(getLookStorage(window)) };
  const previewHost = createHostAvatar({});
  const previewGuest = createGuestAvatar();
  applyGuestLook(previewGuest, ownLook.current);
  const previewFaceMeshes = [previewHost, previewGuest].map((avatar) => {
    studio.scene.add(avatar);
    const faceMesh = createFaceMesh(faceTexture, faceMeshOptions);
    findRequiredNodes(avatar).faceAnchor.add(faceMesh.mesh);
    // カメラ許可前は顔の無いアバターを見せる（テクスチャがまだ空のため）
    faceMesh.mesh.visible = false;
    return faceMesh;
  });
  const previewNodes = {
    host: findRequiredNodes(previewHost),
    guest: findRequiredNodes(previewGuest),
  };
  const lookEditor = mountLookEditor(requireElement('look-editor', HTMLElement), {
    initial: ownLook.current,
    onChange: (look) => {
      ownLook.current = look;
      applyGuestLook(previewGuest, look);
      saveGuestLook(getLookStorage(window), look);
    },
  });
  const preview = createPreview({
    avatars: { host: previewHost, guest: previewGuest },
    lookEditor,
  });

  const resize = (): void => studio.resize(window.innerWidth, window.innerHeight);
  /**
   * DOM の枠（の内側）を、スタジオが描く位置に直す。枠が隠れていれば null。
   * #stage は鏡像のとき CSS で左右反転するので、描く位置も左右を反対にしておく（反転は見えている画面の中心で返す）
   */
  const toStageRect = (element: HTMLElement): ScreenRect | null => {
    const rect = element.getBoundingClientRect();
    if (element.clientWidth === 0 || element.clientHeight === 0) return null;
    const left = rect.left + element.clientLeft;
    const isStageFlipped =
      document.body.classList.contains(MIRROR_CLASS) ||
      document.body.classList.contains(FLIP_CLASS);
    return {
      left: isStageFlipped ? window.innerWidth - left - element.clientWidth : left,
      top: rect.top + element.clientTop,
      width: element.clientWidth,
      height: element.clientHeight,
    };
  };
  // 縦画面の自分の小窓。枠と位置は CSS（#show-pip）で決め、中身はスタジオがその位置に描く
  const pipFrame = requireElement('show-pip', HTMLElement);
  const mirrorFrame = requireElement('mirror', HTMLElement);
  const readPictureInPicture = (seat: Seat): PictureInPicture | null => {
    if (!studio.isPortrait()) return null;
    const rect = toStageRect(pipFrame);
    return rect === null ? null : { seat, rect };
  };
  resize();
  window.addEventListener('resize', resize);

  // 鏡像は表示（CSS）だけにかける。姿勢・展開のデータ側には触れない（TECH 3.2）
  window.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() !== MIRROR_KEY || event.repeat) return;
    toggleMirrorFlip(document.body);
  });
  // ソフトキーボードで画面が縮んだあと、フォーカス中の入力欄を見える位置へ寄せる
  window.addEventListener('focusin', (event) => {
    if (!(event.target instanceof HTMLInputElement)) return;
    const input = event.target;
    window.setTimeout(() => input.scrollIntoView({ block: 'center' }), KEYBOARD_SETTLE_MS);
  });
  // タッチ端末には M キーが無いので、同じ切り替えをボタンからも呼べるようにする
  requireElement('mirror-flip', HTMLButtonElement).addEventListener('click', () => {
    toggleMirrorFlip(document.body);
  });

  let target: HeadTarget = createRestTarget();
  let current: HeadTarget = createRestTarget();
  let baseline: TranslationBaseline = null;
  let targetExpression: ExpressionWeights = LOST_EXPRESSION;
  let currentExpression: ExpressionWeights = LOST_EXPRESSION;
  let status: FaceStatus = 'LOST';
  let yawDeg: number | null = null;
  let pitchDeg: number | null = null;
  const inferenceFps = new FpsCounter();
  const renderFps = new FpsCounter();

  const handleTrackerResult: FaceTrackerCallback = (result, sourceVideo) => {
    inferenceFps.tick(performance.now());
    if (result.kind === 'lost') {
      target = createLostTarget();
      targetExpression = LOST_EXPRESSION;
      // 再検出時に基準を取り直す（ロスト中の移動でアバターが跳ねないように）
      baseline = null;
      status = determineFaceStatus(false, false);
      yawDeg = null;
      pitchDeg = null;
      return;
    }
    const computed = computeHeadTarget(result.matrix, baseline);
    baseline = computed.baseline;
    // unwrap() の戻り値に関わらず、顔が見えている間は姿勢を更新する
    target = computed.target;
    targetExpression = result.expression;
    yawDeg = computed.yawDeg;
    pitchDeg = computed.pitchDeg;
    const isDrawn = unwrapper.unwrap(sourceVideo, result.landmarks, {
      yawDeg: computed.yawDeg,
      pitchDeg: computed.pitchDeg,
    });
    // 描かなかったフレームは前回の絵のままなので、テクスチャを再アップロードしない
    if (isDrawn) faceTexture.needsUpdate = true;
    status = determineFaceStatus(true, isDrawn);
  };

  let cameraStream: MediaStream | null = null;
  let tracker: FaceTracker | null = null;
  let session: Session | null = null;
  let isRequestingCamera = false;
  let isCameraBlocked = false;

  const requestCamera = async (): Promise<void> => {
    if (isRequestingCamera || session !== null) return;
    isRequestingCamera = true;
    isCameraBlocked = false;
    showEntryScreen({ kind: 'camera-request' });
    try {
      try {
        cameraStream = await startCamera(video);
      } catch (error) {
        isCameraBlocked = true;
        showEntryScreen({ kind: 'camera-error', ...describeCameraError(error) });
        return;
      }
      // 許可ダイアログが閉じてから。許可と同時に全画面へ切り替えると、ダイアログが閉じられて許可が確定しない
      void enterFullscreenSoon({
        request: () => document.documentElement.requestFullscreen(),
        isFullscreen: () => document.fullscreenElement !== null,
        tapTarget: window,
      });
      // 顔の追跡の読み込み（CDN から wasm とモデル）は数秒〜かかる。許可の案内のままだと止まって見える
      showEntryScreen({ kind: 'preparing' });
      // MediaPipe の初期化失敗は許可の問題ではないので、今までどおり致命的エラー
      const newTracker = new FaceTracker(video, handleTrackerResult, (error) =>
        showFatalError(requireElement('error', HTMLElement), '顔の追跡が止まりました', error),
      );
      try {
        await withTimeout(
          newTracker.start(),
          TRACKER_START_TIMEOUT_MS,
          '顔の追跡の読み込みが終わりません。ネットワークを確認して、ページを開き直してください',
        );
      } catch (error) {
        newTracker.stop();
        throw new Error(
          `Face Landmarker の初期化に失敗しました（モデル/wasm の読み込み等）: ${String(error)}`,
          { cause: error },
        );
      }
      tracker = newTracker;
      for (const faceMesh of previewFaceMeshes) faceMesh.mesh.visible = true;
      hideEntryScreens();
      session = createSession({
        stage,
        studio,
        preview,
        ownLook,
        guestSeatAvatar: seatedAvatars.guest,
        guestEntrance,
        faceCanvas: unwrapper.canvas,
        remoteVideo,
      });
    } catch (error) {
      // 致命的エラー画面のままだとカメラの LED が点灯し続けるため、取得済みの stream を手放す。
      // null にしておかないと pagehide や再試行で停止済みの古い stream を触ることになる
      releaseCameraStream(cameraStream, video);
      cameraStream = null;
      showFatalError(requireElement('error', HTMLElement), '起動に失敗しました', error);
    } finally {
      isRequestingCamera = false;
    }
  };
  onStartClick(() => void requestCamera());
  onRetryClick(() => void requestCamera());
  void onCameraPermissionGranted(navigator.permissions, () => {
    if (isCameraBlocked) void requestCamera();
  });
  showEntryScreen({ kind: 'title' });

  let lastFrameMs: number | null = null;
  const renderLoop = (nowMs: number): void => {
    renderFps.tick(nowMs);
    // 初回フレームは前回時刻がないので 60Hz 相当として扱う（上限クランプは frameAlpha 側）
    const frameDtMs = lastFrameMs === null ? REFERENCE_FRAME_MS : nowMs - lastFrameMs;
    lastFrameMs = nowMs;
    current = stepTowardTarget(current, target, frameDtMs);
    currentExpression = stepExpression(currentExpression, targetExpression, frameDtMs);
    const activeCall = session?.getCall() ?? null;
    session?.tickShow(performance.now());
    if (activeCall) {
      stage.applyLocal(current, currentExpression);
      activeCall.sendLocalFace(
        status === 'LOST' ? null : { target, expression: targetExpression },
        nowMs,
      );
      stage.stepRemote(activeCall.takeRemotePose(nowMs), frameDtMs);
    } else {
      setHeadPose(previewNodes[preview.getRole()], current);
      previewFaceMeshes[preview.getRole() === 'host' ? 0 : 1]?.setExpression(currentExpression);
    }
    const { isPictureInPictureVisible } = studio.renderFrame({
      onRecordFrame: session?.getRecordFrameHandler(),
      pictureInPicture: activeCall ? readPictureInPicture(stage.getLocalSeat()) : null,
      previewRect: activeCall ? null : toStageRect(mirrorFrame),
    });
    pipFrame.classList.toggle(PIP_VISIBLE_CLASS, isPictureInPictureVisible);
    if (isDebugVisible) {
      debugElement.textContent = formatDebugText({
        inferenceFps: inferenceFps.fps,
        renderFps: renderFps.fps,
        yawDeg,
        pitchDeg,
        jawOpen: currentExpression.jawOpen,
        mouthPucker: currentExpression.mouthPucker,
        mouthSmile: currentExpression.mouthSmile,
        jawDropCm: activeCall
          ? stage.getLocalJawDropCm()
          : (previewFaceMeshes[preview.getRole() === 'host' ? 0 : 1]?.getJawDropCm() ?? 0),
        status,
        isMirrored: document.body.classList.contains(FLIP_CLASS),
        call: activeCall?.getDebugInfo(),
        show: session?.getShowDebugInfo() ?? undefined,
        record: session?.getRecordDebugInfo() ?? undefined,
      });
    }
    requestAnimationFrame(renderLoop);
  };
  requestAnimationFrame(renderLoop);

  window.addEventListener('pagehide', () => {
    session?.dispose();
    for (const track of cameraStream?.getTracks() ?? []) track.stop();
    tracker?.stop();
    unwrapper.dispose();
    stage.dispose();
    for (const faceMesh of previewFaceMeshes) faceMesh.dispose();
    remoteTexture.dispose();
    faceTexture.dispose();
    studio.dispose();
  });
}

interface Preview {
  getRole: () => Role;
  /** トップの役割の選択。表示中なら見た目とパネルもすぐ切り替える */
  select: (role: Role) => void;
  /** トップを出している間だけ true。待機・通話中はプレビューも着せ替えパネルも隠す */
  setVisible: (isVisible: boolean) => void;
}

/** トップのプレビュー 2 体（徹子・着せ替え）の出し分け。着せ替えパネルはゲストのときだけ出す */
function createPreview(options: { avatars: Record<Role, Group>; lookEditor: LookEditor }): Preview {
  const toggleButtons: Record<Role, HTMLButtonElement> = {
    host: requireElement('preview-role-host', HTMLButtonElement),
    guest: requireElement('preview-role-guest', HTMLButtonElement),
  };
  const rolePanel = requireElement('lobby-panel', HTMLElement);
  const roleOrder: Role[] = ['host', 'guest'];
  let role: Role = 'host';
  let isVisible = false;
  const sync = (): void => {
    options.avatars.host.visible = isVisible && role === 'host';
    options.avatars.guest.visible = isVisible && role === 'guest';
    options.lookEditor.setVisible(isVisible && role === 'guest');
    for (const key of ['host', 'guest'] as const) {
      toggleButtons[key].setAttribute('aria-selected', String(key === role));
      // roving tabindex：Tab で入れるのは選択中のタブだけ
      toggleButtons[key].tabIndex = key === role ? 0 : -1;
    }
    rolePanel.setAttribute('aria-labelledby', `preview-role-${role}`);
  };
  const select = (next: Role): void => {
    role = next;
    sync();
  };
  toggleButtons.host.addEventListener('click', () => select('host'));
  toggleButtons.guest.addEventListener('click', () => select('guest'));
  requireElement('preview-role', HTMLElement).addEventListener('keydown', (event) => {
    const nextIndex = nextTabIndex(event.key, roleOrder.indexOf(role), roleOrder.length);
    if (nextIndex === null) return;
    event.preventDefault();
    const next = roleOrder[nextIndex]!;
    // click 経由にして、入力欄の出し分け（roleTabs の click リスナー）も同じ経路で更新する
    toggleButtons[next].click();
    toggleButtons[next].focus();
  });
  sync();
  return {
    getRole: () => role,
    select,
    setVisible: (next) => {
      isVisible = next;
      // 楽屋の鏡に映った自分に見せる（反転と鏡の枠は CSS）。番組・録画の映像には影響しない
      document.body.classList.toggle(MIRROR_CLASS, next);
      requireElement('mirror-flip', HTMLButtonElement).hidden = !next;
      sync();
    },
  };
}

interface SessionOptions {
  stage: CallStage;
  studio: {
    setSeatsVisible: (isVisible: boolean) => void;
    setCameraCut: (cut: CameraCut) => void;
  };
  /** ゲストの入場演出。ゲストカメラの置き直しも、入場中に誤った姿勢を狙わないようここを通す */
  guestEntrance: GuestEntranceStage;
  preview: Preview;
  /** 自分の着せ替え。ゲストのとき通話に出す。編集中は main 側で更新される */
  ownLook: { current: GuestLook };
  guestSeatAvatar: Group;
  faceCanvas: HTMLCanvasElement;
  remoteVideo: HTMLVideoElement;
}

interface Session {
  getCall: () => Call | null;
  /** ゲストで待機中の検証済みプロフィール（司会は null） */
  getGuestProfile: () => GuestProfile | null;
  /** 毎フレーム呼ぶ。番組の時計を進め、司会は音量を読んで自動カメラへ渡す */
  tickShow: (nowMs: number) => void;
  getShowDebugInfo: () => ShowDebugInfo | null;
  getRecordDebugInfo: () => { consentStage: string; isRecording: boolean } | null;
  /** 録画中だけ返す。studio.renderFrame の onRecordFrame に渡す（縦画面では録画用の 16:9 を別に描くため） */
  getRecordFrameHandler: () => ((source: RecordSource) => void) | undefined;
  dispose: () => void;
}

/**
 * トップ（役割ボタン）→ 待機 → 通話、の画面遷移と通話の開始・終了。
 * 役割は選んだまま変わらない（相手の役割の人が来るまで待ち続ける）。
 */
function createSession(options: SessionOptions): Session {
  const lobby = getLobbyScreen();
  const noticeElement = requireElement('notice', HTMLElement);
  const errorElement = requireElement('error', HTMLElement);
  const audioPrompt = requireElement('audio-prompt', HTMLButtonElement);
  const remoteAudio = requireElement('remote-audio', HTMLAudioElement);

  let call: Call | null = null;
  let microphone: MediaStream | null = null;
  let isStarting = false;

  const showOverlay = getShowOverlay();
  // 倍速は開発ビルドの司会だけ（ゲストは司会の show:segment に従う）
  const showSpeed = parseShowSpeed(
    new URLSearchParams(window.location.search).get('showSpeed'),
    import.meta.env.DEV,
  );
  let audioContext: AudioContext | null = null;
  let runner: ShowRunner | null = null;
  let levelMonitor: LevelMonitor | null = null;

  // 収録（M3.5）。待機のたびに作り、endCall で捨てる
  let currentRole: Role | null = null;
  let recordingMix: RecordingAudioMix | null = null;
  let recording: ShowRecording | null = null;
  let broadcastVideoTrack: MediaStreamTrack | null = null;
  const spectatorBadge = requireElement('spectator-badge', HTMLElement);
  const setSpectatorBadge = (isVisible: boolean): void => {
    spectatorBadge.hidden = !isVisible;
  };
  let consent: ConsentFlow | null = null;
  let recordingSetupError: string | null = null;
  // 同意は番組の開始時に決まるが、録画は OP の頭から始める（秒読みは録らない）。その間の保留
  let isRecordingAgreed = false;
  // 保存画面までの後始末の最中。二重に走らせない
  let isEnding = false;
  let lastIndicatorKey = '';
  let recordNoticeTimer: ReturnType<typeof setTimeout> | null = null;

  // ゲストで待機するときの検証済みプロフィール。DataChannel が開いたら司会へ送る
  let guestProfile: GuestProfile | null = null;

  // マイク許可待ちの間に二重に押されないようにする（ゲストボタンは入力が不正でも止まる）
  const setButtonsDisabled = (isDisabled: boolean): void => {
    syncLobbyForm(lobby, isDisabled, options.preview.getRole());
  };

  const showTop = (): void => {
    options.studio.setSeatsVisible(false);
    options.preview.setVisible(true);
    setLobbyState(lobby, 'form');
    setNotice(noticeElement, null);
    setButtonsDisabled(false);
  };

  // ゲスト席は、自分がゲストなら自分の見た目、司会なら相手が来るまで既定の見た目
  const showGuestSeatDefault = (role: Role): void => {
    applyGuestLook(
      options.guestSeatAvatar,
      role === 'guest' ? options.ownLook.current : DEFAULT_GUEST_LOOK,
    );
    options.guestEntrance.refreshGuestCamera();
  };

  const applyState = (state: CallState): void => {
    options.stage.setRole(state.role);
    if (state.phase === 'in-call') {
      setLobbyState(lobby, 'in-call');
      setNotice(noticeElement, null);
    } else {
      setLobbyState(lobby, 'waiting');
      showGuestSeatDefault(state.role ?? 'host');
      // 退出通知は onStateChange の直前に出るので、ここでは消さない（タイマーで消える）
      consent?.reset();
      // 司会がエンディングの終わりで先に leave すると、ゲストには退出として届く。番組の終わりとして扱う
      const isFinal = runner?.isInFinalSegment() ?? false;
      if (recording?.isActive) void endRecordedShow(!isFinal);
      else if (isFinal) finishShow();
      else runner?.reset();
    }
  };

  const syncRecordingIndicator = (): void => {
    const indicator = recording?.getIndicator() ?? { isRecording: false, isOpening: false };
    const key = `${indicator.isRecording}:${indicator.isOpening}`;
    if (key === lastIndicatorKey) return;
    lastIndicatorKey = key;
    setRecordingIndicator(indicator);
  };

  const showTimedNotice = (text: string, durationMs: number): void => {
    if (recordNoticeTimer !== null) clearTimeout(recordNoticeTimer);
    setNotice(noticeElement, text);
    recordNoticeTimer = setTimeout(() => {
      recordNoticeTimer = null;
      setNotice(noticeElement, null);
    }, durationMs);
  };

  const startRecording = (): void => {
    const result = recording?.start([microphone, call?.getRemoteAudioStream() ?? null]) ?? {
      ok: false as const,
      reason: recordingSetupError ?? '録画の準備ができていません',
    };
    // 録画できない端末があっても番組は止めない
    if (!result.ok) {
      console.warn(`[rec] 録画を始められませんでした: ${result.reason}`);
      showTimedNotice(
        `この端末では録画できないため、録画なしで続けます（${result.reason}）`,
        RECORD_NOTICE_MS,
      );
    }
    syncRecordingIndicator();
  };

  // 録画ありで番組が終わった（完走 or 途切れ）。保存画面のあと、途切れなら待機に戻れる
  const endRecordedShow = async (isPartial: boolean): Promise<void> => {
    if (isEnding) return;
    isEnding = true;
    const endedRole = currentRole;
    const endedCall = call;
    runner?.reset();
    try {
      const choice = await concludeRecordedShow(
        {
          stopRecording: () => recording?.stop() ?? Promise.resolve(null),
          leave: () => endedCall?.stop(),
          teardown: endCall,
          showSave: (blob, isPartialSave) =>
            showSaveScreen({
              blob,
              fileName: recordingFileName(new Date()),
              isPartial: isPartialSave,
            }),
        },
        isPartial,
      );
      isEnding = false;
      if (choice === 'requeue' && endedRole !== null) {
        errorElement.hidden = true;
        void begin(endedRole);
      } else {
        showTop();
      }
    } catch (error) {
      isEnding = false;
      endCall();
      showTop();
      showFatalError(errorElement, '録画の保存に失敗しました', error);
    }
  };

  // 両者とも leave してトップへ戻る（待機には戻らない）
  const finishShow = (): void => {
    const finishedCall = call;
    if (finishedCall === null) return;
    if (recording?.isActive) {
      void endRecordedShow(false);
      return;
    }
    runner?.reset();
    finishedCall.stop();
    endCall();
    showTop();
  };

  const endCall = (): void => {
    setSpectatorBadge(false);
    broadcastVideoTrack?.stop();
    broadcastVideoTrack = null;
    runner?.reset();
    runner = null;
    consent?.reset();
    consent = null;
    // 保存済み・止め済みなら何も起きない。やめる・pagehide のときはここで捨てる
    recording?.discard();
    syncRecordingIndicator();
    recording = null;
    isRecordingAgreed = false;
    recordingMix?.dispose();
    recordingMix = null;
    levelMonitor?.dispose();
    levelMonitor = null;
    void audioContext?.close();
    audioContext = null;
    call?.dispose();
    call = null;
    if (microphone) for (const track of microphone.getTracks()) track.stop();
    microphone = null;
    options.stage.setRemoteVideoActive(false);
  };

  // 自分の声の音声認識。結果は runner が字幕にして相手へも送る（未対応ブラウザでは何もしない）
  const recognizer = createSpeechRecognizer(findRecognitionConstructor(), (text, isFinal) =>
    runner?.setLocalSpeech(text, isFinal, performance.now()),
  );

  const createRunner = (role: Role, assets: ShowAssets): ShowRunner =>
    new ShowRunner({
      role,
      topics: assets.topics,
      random: Math.random,
      speed: showSpeed,
      canSkip: import.meta.env.DEV,
      ownProfile: role === 'guest' ? guestProfile : null,
      outputs: {
        media: assets.media,
        recognizer,
        scene: options.studio,
        entrance: options.guestEntrance,
        overlay: {
          render: (state) => {
            renderShowOverlay(showOverlay, state);
            // 録画には同じ状態から合成 canvas へ描く（カンペ・4 択・残り時間は描かれない）
            recording?.setTelop(state);
          },
          hide: () => {
            hideShowOverlay(showOverlay);
            recording?.setTelop(null);
          },
        },
        send: (message) => call?.sendPeerMessage(message) ?? false,
        onFinished: finishShow,
        onSegmentChange: (kind) => {
          if (kind === 'opening' && isRecordingAgreed && !recording?.isActive) startRecording();
        },
      },
    });

  // 合成 canvas を作れない端末も番組は続ける（録画だけ諦め、同意後に通知する）
  const createRecording = (mix: RecordingAudioMix): ShowRecording | null => {
    recordingSetupError = null;
    try {
      return new ShowRecording({
        mix,
        compositor: new RecordingCompositor(),
        createRecorder: (videoTrack, audioTrack) => {
          if (typeof MediaRecorder === 'undefined') {
            throw new Error('MediaRecorder に対応していません');
          }
          const mimeType = pickMimeType((type) => MediaRecorder.isTypeSupported(type));
          if (mimeType === null) throw new Error('WebM で録画できません');
          return new ShowRecorder(videoTrack, audioTrack, { mimeType });
        },
      });
    } catch (error) {
      recordingSetupError = error instanceof Error ? error.message : String(error);
      return null;
    }
  };

  // 司会だけ。観戦者へ送るトラックを作る（合成 canvas を作れない端末では観戦なしで続ける）
  const createBroadcast = (): NonNullable<CallOptions['spectator']> | null => {
    if (recording === null) {
      console.warn(
        `[spectator] 観戦用の映像を作れないため観戦なしで続けます: ${recordingSetupError}`,
      );
      return null;
    }
    const activeRecording = recording;
    const tracks = activeRecording.createBroadcastTracks(SPECTATOR_CAPTURE_FPS);
    broadcastVideoTrack = tracks.videoTrack;
    return {
      ...tracks,
      onActiveChange: (isActive) => {
        activeRecording.setBroadcasting(isActive);
        setSpectatorBadge(isActive);
      },
    };
  };

  const begin = async (role: Role): Promise<void> => {
    const sessionParam = parseSessionParam(window.location.search);
    if (sessionParam.kind === 'invalid') {
      // ランダムマッチへ落とさず、トップに留めてエラーを出す
      showFatalError(
        errorElement,
        'セッション指定が正しくありません',
        new Error('?session= は英数字と - の 1〜32 文字で指定してください'),
      );
      return;
    }
    isStarting = true;
    setButtonsDisabled(true);
    try {
      // 自動再生の制約のため、クリックと同じ同期区間で作る（await より前）
      const context = new AudioContext();
      audioContext = context;
      await context.resume();
      startOutputKeepAlive(context);
      const mix = createRecordingAudioMix(context);
      recordingMix = mix;
      // BGM は録画用ミックスにも流すため、バス経由で鳴らす
      const assets = await loadShowAssets(context, (input) => fetch(input), mix.bgmBus);
      microphone = await startMicrophone();
      const microphoneTrack = microphone.getAudioTracks()[0];
      if (microphoneTrack === undefined) throw new Error('マイクのトラックを取得できませんでした');
      options.preview.select(role);
      options.preview.setVisible(false);
      options.studio.setSeatsVisible(true);
      showGuestSeatDefault(role);
      lobby.waitingText.textContent = waitingMessage(role);
      setLobbyState(lobby, 'waiting');
      currentRole = role;
      recording = createRecording(mix);
      runner = createRunner(role, assets);
      consent = new ConsentFlow({
        role,
        ui: {
          show: showConsent,
          update: updateConsent,
          hide: hideConsent,
          showResult: showConsentResult,
        },
        send: (message) => call?.sendPeerMessage(message) ?? false,
        // 司会は rec:decision を送った直後、ゲストは受けた直後に番組を始める（guest:profile はここで飛ぶ）
        onDecided: (isRecording) => {
          isRecordingAgreed = isRecording;
          runner?.start(performance.now());
        },
      });
      if (role === 'host') {
        levelMonitor = new LevelMonitor(microphone, createAudioLevelReaderFactory(context));
      }
      const broadcast = role === 'host' ? createBroadcast() : null;
      call = startCall({
        role,
        session: sessionParam.kind === 'session' ? sessionParam.session : undefined,
        faceCanvas: options.faceCanvas,
        microphoneTrack,
        poseDelayMs: parsePoseDelay(new URLSearchParams(window.location.search).get('poseDelay')),
        remoteVideo: options.remoteVideo,
        remoteAudio,
        spectator: broadcast ?? undefined,
        onStateChange: applyState,
        onPeerLeft: () => showTimedNotice(PEER_LEFT_NOTICE, PEER_LEFT_NOTICE_MS),
        onRemoteVideoActive: (isActive) => options.stage.setRemoteVideoActive(isActive),
        onError: (context, detail) => showFatalError(errorElement, context, new Error(detail)),
        onAudioBlocked: (isBlocked) => {
          audioPrompt.hidden = !isBlocked;
        },
        shouldRequeue: () => !recording?.isActive,
        onChannelOpen: () => consent?.start(performance.now()),
        onRecMessage: (message) => consent?.receive(message, performance.now()),
        onShowMessage: (message) => runner?.receive(message, performance.now()),
        getOwnLook: () => options.ownLook.current,
        onGuestLook: (look) => {
          applyGuestLook(options.guestSeatAvatar, look);
          options.guestEntrance.refreshGuestCamera();
        },
      });
    } catch (error) {
      endCall();
      showTop();
      showFatalError(errorElement, '待機を始められませんでした', error);
    } finally {
      isStarting = false;
    }
  };

  lobby.form.addEventListener('submit', (event) => {
    event.preventDefault();
    // 役割は上のタブの選択（Preview）が唯一の入力元
    const role = options.preview.getRole();
    if (isStarting || call !== null) return;
    if (role === 'guest') {
      const result = syncLobbyForm(lobby, false, role);
      if (!result.ok) return;
      guestProfile = result.value;
    } else {
      guestProfile = null;
    }
    errorElement.hidden = true;
    void begin(role);
  });
  const resync = (): void => {
    syncLobbyForm(lobby, isStarting, options.preview.getRole());
  };
  // ?role=host|guest：トップの役割選択を飛ばす。ゲストはプロフィール入力から、司会はそのまま待機へ。
  // 待機に入る操作は、入口の「はじめる」を押した直後（ユーザー操作の延長）なので音声の自動再生も通る
  const applyPresetRole = (): void => {
    const presetRole = parseRoleParam(window.location.search);
    if (presetRole === null) return;
    options.preview.select(presetRole);
    lobby.roleTabs.hidden = true;
    resync();
    if (presetRole === 'host') lobby.form.requestSubmit();
  };
  lobby.form.addEventListener('input', resync);
  // タブの click ハンドラ（createPreview 側）が先に走って役割が更新された後に拾う
  lobby.roleTabs.addEventListener('click', resync);
  lobby.cancelButton.addEventListener('click', () => {
    call?.stop();
    endCall();
    showTop();
  });
  onSkipClick(showOverlay, () => runner?.skipSegment(performance.now()));
  onTopicChoose(showOverlay, (topicId) => runner?.selectTopic(topicId, performance.now()));
  // 自動再生ブロックの解除はユーザー操作の中でしか通らない。画面のどこをクリックしても再開する
  window.addEventListener('pointerdown', () => {
    if (!audioPrompt.hidden) call?.resumeAudio();
  });

  showTop();
  applyPresetRole();
  return {
    getCall: () => call,
    getGuestProfile: () => guestProfile,
    tickShow: (nowMs) => {
      if (consent !== null) consent.tick(nowMs);
      if (recording !== null && call !== null && (recording.isActive || call.hasSpectator())) {
        recording.addAudioStream(call.getRemoteAudioStream());
        // 観戦者には司会のマイクも混ぜる（録画では start() が渡す）。同じ stream は mix 側で無視される
        if (call.hasSpectator()) recording.addAudioStream(microphone);
      }
      syncRecordingIndicator();
      const activeRunner = runner;
      if (activeRunner === null) {
        // 番組が無い間（ロビー・通話前）はいつでも着席状態にしておく。同じ入力なら何度呼んでも同じ結果
        options.guestEntrance.update(null);
        return;
      }
      activeRunner.tick(nowMs);
      if (levelMonitor === null || call === null) return;
      const { ownLevel, remoteLevel } = levelMonitor.read(call.getRemoteAudioStream());
      activeRunner.levels(ownLevel, remoteLevel, nowMs);
    },
    getShowDebugInfo: () => runner?.getDebugInfo() ?? null,
    getRecordDebugInfo: () =>
      consent === null
        ? null
        : { consentStage: consent.stage, isRecording: recording?.isActive ?? false },
    getRecordFrameHandler: () => {
      const activeRecording = recording;
      if (!activeRecording?.shouldDraw) return undefined;
      return (source) => activeRecording.draw(source);
    },
    dispose: () => {
      endCall();
    },
  };
}

main().catch((error: unknown) => {
  const errorElement = document.getElementById('error');
  if (errorElement === null) throw error;
  showFatalError(errorElement, '起動に失敗しました', error);
});
