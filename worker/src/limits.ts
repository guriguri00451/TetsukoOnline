// 接続数・不正メッセージ・レートの上限判定。時刻は引数で受け、副作用を持たない純関数にしてある
// （境界値をテストで固定するため）。

// 同時接続の上限。単一 Durable Object に全員が繋がるので、1 インスタンスが安定して捌ける規模に抑える
export const MAX_CONNECTIONS = 200;

// 不正メッセージをこの回数受けたら切断する。プロトコル違反の連打を打ち切りつつ、バグによる単発の誤送信は許す
export const MAX_INVALID_MESSAGES = 5;

// signal は ICE 候補が連続して届くため、通常利用でも瞬間的に数十件に達しうる。1 秒 30 件はその余裕を見た値
export const RATE_LIMIT_MESSAGES = 30;
export const RATE_LIMIT_WINDOW_MS = 1000;

// RFC 6455 の Policy Violation
export const CLOSE_CODE_POLICY_VIOLATION = 1008;

export type ConnectionLimitState = {
  readonly invalidCount: number;
  readonly windowStartMs: number;
  readonly windowCount: number;
};

export type LimitResult = {
  readonly shouldClose: boolean;
  readonly state: ConnectionLimitState;
};

export function canAcceptConnection(currentCount: number): boolean {
  return currentCount < MAX_CONNECTIONS;
}

export function createConnectionLimitState(nowMs: number): ConnectionLimitState {
  return { invalidCount: 0, windowStartMs: nowMs, windowCount: 0 };
}

// 固定ウィンドウ。窓の境目で最大 2 倍のバーストが通りうるが、単純さを優先して許容する
export function recordMessage(state: ConnectionLimitState, nowMs: number): LimitResult {
  const isExpired = nowMs - state.windowStartMs >= RATE_LIMIT_WINDOW_MS;
  const next: ConnectionLimitState = isExpired
    ? { ...state, windowStartMs: nowMs, windowCount: 1 }
    : { ...state, windowCount: state.windowCount + 1 };
  return { shouldClose: next.windowCount > RATE_LIMIT_MESSAGES, state: next };
}

export function recordInvalidMessage(state: ConnectionLimitState): LimitResult {
  const next = { ...state, invalidCount: state.invalidCount + 1 };
  return { shouldClose: next.invalidCount >= MAX_INVALID_MESSAGES, state: next };
}
