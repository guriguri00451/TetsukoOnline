export type LobbyRole = 'host' | 'guest' | 'any';

// TODO(T-206): 上限は仮値。SPEC 確定後に見直す
export const MAX_NAME_LENGTH = 20;
export const MAX_TITLE_LENGTH = 20;
export const MAX_TOPIC_LENGTH = 60;

export interface GuestProfile {
  name: string;
  title: string;
  topic: string;
}

export interface LobbyFormInput {
  role: string | null;
  recording: string | null;
  name: string;
  title: string;
  topic: string;
}

export interface LobbyFormValue {
  role: LobbyRole;
  isRecordingAllowed: boolean;
  profile: GuestProfile;
}

export type LobbyFormResult = { ok: true; value: LobbyFormValue } | { ok: false; errors: string[] };

const ROLES: readonly string[] = ['host', 'guest', 'any'];

/** 前後の空白を除いた文字数（サロゲートペアは 1 文字と数える） */
function lengthOf(text: string): number {
  return [...text].length;
}

/**
 * フォーム入力を検証する。プロフィールはゲストになりうる role（guest / any）で必須。
 * host の場合は使われないので、長さの検証だけ行わない。
 */
export function validateLobbyForm(input: LobbyFormInput): LobbyFormResult {
  const errors: string[] = [];

  if (input.role === null || !ROLES.includes(input.role)) {
    errors.push('役割を選んでください');
  }
  if (input.recording !== 'ok' && input.recording !== 'ng') {
    errors.push('収録の可否を選んでください');
  }

  const profile: GuestProfile = {
    name: input.name.trim(),
    title: input.title.trim(),
    topic: input.topic.trim(),
  };
  if (input.role !== 'host') {
    if (profile.name === '') {
      errors.push('呼び名を入力してください');
    } else if (lengthOf(profile.name) > MAX_NAME_LENGTH) {
      errors.push(`呼び名は${MAX_NAME_LENGTH}文字以内にしてください`);
    }
    if (lengthOf(profile.title) > MAX_TITLE_LENGTH) {
      errors.push(`肩書きは${MAX_TITLE_LENGTH}文字以内にしてください`);
    }
    if (lengthOf(profile.topic) > MAX_TOPIC_LENGTH) {
      errors.push(`紹介してほしいことは${MAX_TOPIC_LENGTH}文字以内にしてください`);
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      role: input.role as LobbyRole,
      isRecordingAllowed: input.recording === 'ok',
      profile,
    },
  };
}
