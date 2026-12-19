import { DEFAULT_GUEST_LOOK, guestLookSchema, type GuestLook } from '@tetsuko/shared';

export const GUEST_LOOK_STORAGE_KEY = 'tetsuko-online.guestLook.v1';

/**
 * `window.localStorage` はゲッター自体が SecurityError を投げることがある（Cookie 全ブロックの Safari など）。
 * 取得できなければ null を返し、呼び出し側は既定値で動いて保存はしない。
 */
export function getLookStorage(win: { readonly localStorage: Storage }): Storage | null {
  try {
    return win.localStorage;
  } catch (error) {
    console.warn('localStorage を使えないので着せ替えは保存されません', error);
    return null;
  }
}

// 保存値は古いカタログのままのことがある（ID を消した後など）ので、読むたびに同じスキーマで検証し、
// だめなら既定値に戻す。着せ替えが壊れても番組には入れるようにする。
export function loadGuestLook(storage: Pick<Storage, 'getItem'> | null): GuestLook {
  if (storage === null) return { ...DEFAULT_GUEST_LOOK };
  let raw: string | null;
  try {
    raw = storage.getItem(GUEST_LOOK_STORAGE_KEY);
  } catch (error) {
    console.warn('着せ替えの保存値を読めないので既定値を使います', error);
    return { ...DEFAULT_GUEST_LOOK };
  }
  if (raw === null) return { ...DEFAULT_GUEST_LOOK };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    console.warn('着せ替えの保存値が JSON として壊れているので既定値を使います', error);
    return { ...DEFAULT_GUEST_LOOK };
  }
  const result = guestLookSchema.safeParse(parsed);
  if (!result.success) {
    console.warn('着せ替えの保存値がカタログと合わないので既定値を使います', result.error.message);
    return { ...DEFAULT_GUEST_LOOK };
  }
  return result.data;
}

/** 保存の失敗（容量超過・プライベートモード等）は着せ替え自体を止めないよう、警告だけにする */
export function saveGuestLook(storage: Pick<Storage, 'setItem'> | null, look: GuestLook): void {
  if (storage === null) return;
  try {
    storage.setItem(GUEST_LOOK_STORAGE_KEY, JSON.stringify(look));
  } catch (error) {
    console.warn('着せ替えを保存できませんでした', error);
  }
}
