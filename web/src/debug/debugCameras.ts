/**
 * カメラのカット（横・縦・小窓・録画用 16:9）を、本番と同じアバターと部屋で確認するページ。
 * 縦画面のカット（cameras.ts の PORTRAIT_FRAMING、wide.ts の PORTRAIT_WIDE_SHOT）の調整用
 */
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CameraCut } from '../show/cameraDirector';
import {
  createAvatarFactory,
  createGuestAvatarFactory,
  createStudioScene,
  loadAvatarTemplate,
  loadGuestPartsTemplate,
  loadRoom,
} from '../studio';

const CUTS: readonly CameraCut[] = ['wide', 'host', 'guest'];

function requireElement<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`#${id} not found or wrong element type`);
  return element;
}

function parseCut(value: string | null): CameraCut {
  return CUTS.find((cut) => cut === value) ?? 'wide';
}

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const loader = new GLTFLoader();
  const parse = (bytes: ArrayBuffer) => loader.parseAsync(bytes, '');
  const fetchUrl = (url: string) => fetch(url);
  const createHostAvatar = createAvatarFactory(await loadAvatarTemplate(fetchUrl, parse));
  const createGuestAvatar = createGuestAvatarFactory(await loadGuestPartsTemplate(fetchUrl, parse));
  const room = await loadRoom(fetchUrl, parse);

  const canvas = requireElement('stage', HTMLCanvasElement);
  const studio = createStudioScene(canvas, {
    seated: true,
    createHostAvatar,
    createGuestAvatar,
    room,
  });
  const cut = parseCut(params.get('cut'));
  studio.setCameraCut(cut);

  const pipSeat = params.get('pip');
  const pipFrame = requireElement('pip', HTMLDivElement);
  pipFrame.hidden = pipSeat !== 'host' && pipSeat !== 'guest';
  const recordCanvas = requireElement('record', HTMLCanvasElement);
  const recordContext = recordCanvas.getContext('2d');
  const isRecording = params.get('record') === '1' && recordContext !== null;
  recordCanvas.hidden = !isRecording;
  recordCanvas.width = 1280;
  recordCanvas.height = 720;

  const resize = (): void => studio.resize(window.innerWidth, window.innerHeight);
  resize();
  window.addEventListener('resize', resize);
  requireElement('label', HTMLDivElement).textContent =
    `${cut} / ${studio.isPortrait() ? 'portrait' : 'landscape'}`;

  const render = (): void => {
    const rect = pipFrame.getBoundingClientRect();
    studio.renderFrame({
      pictureInPicture:
        pipSeat === 'host' || pipSeat === 'guest'
          ? {
              seat: pipSeat,
              rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
            }
          : null,
      onRecordFrame: isRecording
        ? ({ canvas: source, region }) =>
            recordContext.drawImage(
              source,
              region.x,
              region.y,
              region.width,
              region.height,
              0,
              0,
              1280,
              720,
            )
        : undefined,
    });
    requestAnimationFrame(render);
  };
  requestAnimationFrame(render);
}

main().catch((error: unknown) => {
  document.body.textContent = String(error);
  console.error(error);
});
