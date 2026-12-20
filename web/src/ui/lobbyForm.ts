import {
  GUEST_INTRO_MAX_LENGTH,
  GUEST_INTRO_MIN_LENGTH,
  GUEST_NAME_MAX_LENGTH,
  GUEST_TITLE_MAX_LENGTH,
  GUEST_TITLE_MIN_LENGTH,
} from '@tetsuko/shared';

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
  if (value.title === '') {
    errors.push('肩書きを入力してください');
  } else if (lengthOf(value.title) < GUEST_TITLE_MIN_LENGTH) {
    errors.push(`肩書きは${GUEST_TITLE_MIN_LENGTH}文字以上にしてください`);
  } else if (lengthOf(value.title) > GUEST_TITLE_MAX_LENGTH) {
    errors.push(`肩書きは${GUEST_TITLE_MAX_LENGTH}文字以内にしてください`);
  }
  if (value.intro === '') {
    errors.push('紹介してほしいことを入力してください');
  } else if (lengthOf(value.intro) < GUEST_INTRO_MIN_LENGTH) {
    errors.push(`紹介してほしいことは${GUEST_INTRO_MIN_LENGTH}文字以上にしてください`);
  } else if (lengthOf(value.intro) > GUEST_INTRO_MAX_LENGTH) {
    errors.push(`紹介してほしいことは${GUEST_INTRO_MAX_LENGTH}文字以内にしてください`);
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, value };
}
