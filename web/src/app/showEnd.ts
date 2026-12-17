import type { SaveChoice } from '../ui/recordScreens';

export interface ShowEndDeps {
  /** 録画を止めて Blob を得る。AudioContext を閉じる前に終わらせる必要がある */
  stopRecording: () => Promise<Blob | null>;
  /** 待機をやめて通話から抜ける（キューにも戻らない） */
  leave: () => void;
  /** AudioContext・マイク・通話の後片付け */
  teardown: () => void;
  showSave: (blob: Blob, isPartial: boolean) => Promise<SaveChoice>;
}

/**
 * 録画ありで番組が終わったあとの順序。
 * 完走：録画を止める → leave → 片付け → 保存画面。
 * 途切れ：leave（裏で次の人とマッチしない）→ 録画を止める → 片付け → 保存画面。
 * 録画が得られなかったとき（null）は保存画面を出さず 'top' を返す
 */
export async function concludeRecordedShow(
  deps: ShowEndDeps,
  isPartial: boolean,
): Promise<SaveChoice> {
  let blob: Blob | null;
  if (isPartial) {
    deps.leave();
    blob = await deps.stopRecording();
  } else {
    blob = await deps.stopRecording();
    deps.leave();
  }
  deps.teardown();
  if (blob === null) return 'top';
  return deps.showSave(blob, isPartial);
}
