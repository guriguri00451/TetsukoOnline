// TODO(T-301): shared の GUEST_*_MAX_LENGTH に差し替える（マージ時に指示役が判断）
export const GUEST_NAME_MAX_LENGTH = 20;
export const GUEST_TITLE_MAX_LENGTH = 20;
export const GUEST_INTRO_MAX_LENGTH = 60;

export interface GuestProfileInput {
  name: string;
  title: string;
  intro: string;
}

export type GuestProfile = GuestProfileInput;

export type GuestProfileResult =
  { ok: true; value: GuestProfile } | { ok: false; errors: string[] };

/** サロゲートペア（絵文字など）を 1 文字と数える */
function lengthOf(text: string): number {
  return [...text].length;
}

/** ゲストで待機するときのプロフィール検証。前後の空白は除く。司会は入力が無いので対象外 */
export function validateGuestProfile(input: GuestProfileInput): GuestProfileResult {
  const value: GuestProfile = {
    name: input.name.trim(),
    title: input.title.trim(),
    intro: input.intro.trim(),
  };
  const errors: string[] = [];

  if (value.name === '') {
    errors.push('呼び名を入力してください');
  } else if (lengthOf(value.name) > GUEST_NAME_MAX_LENGTH) {
    errors.push(`呼び名は${GUEST_NAME_MAX_LENGTH}文字以内にしてください`);
  }
  if (lengthOf(value.title) > GUEST_TITLE_MAX_LENGTH) {
    errors.push(`肩書きは${GUEST_TITLE_MAX_LENGTH}文字以内にしてください`);
  }
  if (lengthOf(value.intro) > GUEST_INTRO_MAX_LENGTH) {
    errors.push(`紹介してほしいことは${GUEST_INTRO_MAX_LENGTH}文字以内にしてください`);
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, value };
}
