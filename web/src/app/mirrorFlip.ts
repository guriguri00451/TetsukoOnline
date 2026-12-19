/** M キーで鏡像反転を切り替えるクラス。`is-mirror`（楽屋の鏡枠の表示）とは独立させる。 */
export const FLIP_CLASS = 'is-flipped';

/** body のクラスだけで状態を持つ。反転は CSS（`body.is-flipped #stage`）側が担当する。 */
export function toggleMirrorFlip(target: HTMLElement): boolean {
  return target.classList.toggle(FLIP_CLASS);
}
