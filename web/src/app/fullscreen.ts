export interface FullscreenDeps {
  request: () => Promise<void>;
  isFullscreen: () => boolean;
  /** 失敗したときに次のタップを待つ対象（通常は window） */
  tapTarget: EventTarget;
}

/**
 * フルスクリーンに入る。ユーザー操作の直後でないと拒否されるので、拒否されたら次のタップでもう一度だけ試す。
 *
 * カメラの許可ダイアログと同時に呼ばないこと。全画面への切り替えとダイアログが重なると、
 * ダイアログが閉じられて許可が確定しない（Android Chrome）。カメラが使えるようになってから呼ぶ。
 * 失敗しても遊べるので、2 回目の失敗は捨てる
 */
export async function enterFullscreenSoon(deps: FullscreenDeps): Promise<void> {
  if (deps.isFullscreen()) return;
  try {
    await deps.request();
  } catch {
    // 許可ダイアログを挟むとユーザー操作の扱いが切れて拒否される。次のタップはユーザー操作なので通る
    deps.tapTarget.addEventListener(
      'pointerup',
      () => {
        if (deps.isFullscreen()) return;
        deps.request().catch(() => undefined);
      },
      { once: true },
    );
  }
}
