import { z } from 'zod';
import { guestLookSchema } from './guestLook';

// web からは '@tetsuko/shared'（= protocol.ts）だけを import するので、カタログもここから出す。
export * from './guestLook';

// SDP は音声 1・映像 1・DataChannel 1 でも数 KB。余裕を見つつ巨大ペイロードは弾く。
export const SDP_MAX_LENGTH = 16_384;
export const ICE_CANDIDATE_MAX_LENGTH = 1_024;
// シグナリング全体の受信サイズ上限。JSON.parse 前に弾いて無駄なパースを避ける。
export const MESSAGE_MAX_LENGTH = 32_768;

// TURN/STUN の候補数。Cloudflare は数件しか返さないので余裕を持たせた上限。
export const ICE_SERVERS_MAX_COUNT = 8;
export const ICE_SERVER_URLS_MAX_COUNT = 8;
export const ICE_SERVER_URL_MAX_LENGTH = 256;
// 短命 TURN 認証情報（username/credential）の文字列長上限。
export const ICE_SERVER_CREDENTIAL_MAX_LENGTH = 512;

// ゲスト紹介の文字数上限。web の入力検証も同じ定数を使う。
export const GUEST_NAME_MAX_LENGTH = 20;
export const GUEST_TITLE_MIN_LENGTH = 8;
export const GUEST_TITLE_MAX_LENGTH = 20;
export const GUEST_INTRO_MIN_LENGTH = 15;
export const GUEST_INTRO_MAX_LENGTH = 60;
/** 音声認識の字幕 1 通の上限。画面に出るのは末尾 2 行ぶんなので長く送る意味はない */
export const LIVE_CAPTION_MAX_LENGTH = 80;
// お題本文は送らず ID だけ送る（両者が同じ topics.json を持つ）。
export const TOPIC_ID_MAX_LENGTH = 64;
// 司会が選ぶお題の候補数（4 択）。
export const TOPIC_CHOICE_COUNT = 4;

const finiteNumber = z.number().finite();
const expressionWeight = z.number().min(0).max(1);
const quaternion = z.tuple([finiteNumber, finiteNumber, finiteNumber, finiteNumber]);
// 送信側は web の MAX_TRANSLATION_METERS（0.03m）でクランプする。shared は web に依存できないので、
// プロトコルとしての上限を別に持つ。30 倍以上の余裕を取り、送信側の調整では拒否されず、
// 異常に大きい値だけを不正メッセージとして弾く。
export const POSE_TRANSLATION_LIMIT_METERS = 1;
const translationComponent = finiteNumber
  .min(-POSE_TRANSLATION_LIMIT_METERS)
  .max(POSE_TRANSLATION_LIMIT_METERS);
const translation = z.tuple([translationComponent, translationComponent, translationComponent]);

// サロゲートペア（絵文字など）を 1 文字と数える。z.string().max() は UTF-16 単位で数えるため使わない。
const codePointString = (min: number, max: number) =>
  z.string().refine(
    (value) => {
      const length = Array.from(value).length;
      return length >= min && length <= max;
    },
    { message: `must be ${min} to ${max} characters` },
  );

const roleSchema = z.enum(['host', 'guest']);

export const SESSION_ID_MAX_LENGTH = 32;
// 英数字と '-' のみ。Worker 側の検証も兼ねるので web からも同じ正規表現を使う
export const SESSION_ID_PATTERN = /^[A-Za-z0-9-]+$/;
export const sessionIdSchema = z
  .string()
  .min(1)
  .max(SESSION_ID_MAX_LENGTH)
  .regex(SESSION_ID_PATTERN);

const iceServerUrl = z.string().min(1).max(ICE_SERVER_URL_MAX_LENGTH);

export const iceServerSchema = z.strictObject({
  urls: z.union([iceServerUrl, z.array(iceServerUrl).min(1).max(ICE_SERVER_URLS_MAX_COUNT)]),
  username: z.string().max(ICE_SERVER_CREDENTIAL_MAX_LENGTH).optional(),
  credential: z.string().max(ICE_SERVER_CREDENTIAL_MAX_LENGTH).optional(),
});

export const signalPayloadSchema = z.union([
  z.strictObject({ sdp: z.string().min(1).max(SDP_MAX_LENGTH) }),
  z.strictObject({ candidate: z.string().max(ICE_CANDIDATE_MAX_LENGTH) }),
]);

// セッションの席の状態。spectator には司会・ゲストそれぞれがどうなっているかだけを知らせる。
// absent=いない / waiting=待機中（番組の合間を含む） / paired=番組中
export const seatStatusSchema = z.enum(['absent', 'waiting', 'paired']);

export const clientMessageSchema = z.discriminatedUnion('type', [
  // to を省くと組の相手へ。'spectator' は司会が観戦者へ送るとき（観戦者の signal は常に司会へ届く）
  z.strictObject({
    type: z.literal('signal'),
    payload: signalPayloadSchema,
    to: z.literal('spectator').optional(),
  }),
  // 観戦者としてセッションに入る。カメラ・マイクは使わず、司会の番組画面を受信するだけ
  z.strictObject({ type: z.literal('watch'), session: sessionIdSchema }),
  // 役割は本人が選んだものだけ。もう一方の役割に回されることはない（司会は常に「テチコ」）
  // session があれば同じ ID の相手とだけ組む（ランダムマッチの待機とは混ぜない）
  z.strictObject({
    type: z.literal('queue'),
    role: roleSchema,
    session: sessionIdSchema.optional(),
  }),
  z.strictObject({ type: z.literal('leave') }),
]);

export const serverMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('queued') }),
  z.strictObject({
    type: z.literal('matched'),
    role: roleSchema,
    iceServers: z.array(iceServerSchema).max(ICE_SERVERS_MAX_COUNT),
  }),
  // from='spectator' は観戦者から司会への signal。省略時は組の相手から
  z.strictObject({
    type: z.literal('signal'),
    payload: signalPayloadSchema,
    from: z.literal('spectator').optional(),
  }),
  z.strictObject({ type: z.literal('peer-left') }),
  // 観戦者向け：セッションの司会・ゲストの状態。変わるたびに届く
  z.strictObject({
    type: z.literal('session-status'),
    host: seatStatusSchema,
    guest: seatStatusSchema,
  }),
  // 観戦者向け：司会とつながった。司会が offer を出すので、これを受けて待つ
  z.strictObject({
    type: z.literal('watching'),
    iceServers: z.array(iceServerSchema).max(ICE_SERVERS_MAX_COUNT),
  }),
  // 司会向け：観戦者が来た / 抜けた
  z.strictObject({
    type: z.literal('spectator-joined'),
    iceServers: z.array(iceServerSchema).max(ICE_SERVERS_MAX_COUNT),
  }),
  z.strictObject({ type: z.literal('spectator-left') }),
  z.strictObject({
    type: z.literal('error'),
    code: z.enum(['invalid-message', 'session-role-taken', 'session-spectator-taken']),
  }),
]);

export const peerMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('pose'),
    neck: quaternion,
    head: quaternion,
    translation,
    jawOpen: expressionWeight,
    mouthPucker: expressionWeight,
    mouthSmile: expressionWeight,
    sentAt: finiteNumber,
  }),
  z.strictObject({ type: z.literal('face:lost'), sentAt: finiteNumber }),
  // 以下 5 種の向き（司会→ゲスト / ゲスト→司会）は受信側で検査する。スキーマは向きを問わない。
  z.strictObject({
    type: z.literal('show:segment'),
    index: z.number().int().min(0),
    remainingMs: finiteNumber.min(0),
    sentAt: finiteNumber,
  }),
  // 4 択の候補（司会→ゲスト）。選んだ結果は show:topic で送る。
  z.strictObject({
    type: z.literal('show:topic-choices'),
    topicIds: z.array(z.string().min(1).max(TOPIC_ID_MAX_LENGTH)).min(1).max(TOPIC_CHOICE_COUNT),
    sentAt: finiteNumber,
  }),
  z.strictObject({
    type: z.literal('show:topic'),
    topicId: z.string().min(1).max(TOPIC_ID_MAX_LENGTH),
    sentAt: finiteNumber,
  }),
  z.strictObject({
    type: z.literal('camera'),
    cut: z.enum(['wide', 'host', 'guest']),
    sentAt: finiteNumber,
  }),
  z.strictObject({
    type: z.literal('guest:profile'),
    name: codePointString(1, GUEST_NAME_MAX_LENGTH),
    title: codePointString(GUEST_TITLE_MIN_LENGTH, GUEST_TITLE_MAX_LENGTH),
    intro: codePointString(GUEST_INTRO_MIN_LENGTH, GUEST_INTRO_MAX_LENGTH),
  }),
  // 話した内容の音声認識結果（双方向）。相手の画面と録画の字幕に出す。isFinal=false は認識途中
  z.strictObject({
    type: z.literal('caption:live'),
    text: codePointString(0, LIVE_CAPTION_MAX_LENGTH),
    isFinal: z.boolean(),
    sentAt: finiteNumber,
  }),
  // 描画用の見た目（ゲスト→司会）。DataChannel が開いた直後に 1 回送る。向きは受信側で検査する。
  z.strictObject({ type: z.literal('guest:look'), look: guestLookSchema, sentAt: finiteNumber }),
  // 録画の同意（M3.5）。rec:consent はゲスト→司会、rec:decision は司会→ゲスト。向きは受信側で検査する。
  z.strictObject({ type: z.literal('rec:consent'), accepted: z.boolean(), sentAt: finiteNumber }),
  z.strictObject({
    type: z.literal('rec:decision'),
    isRecording: z.boolean(),
    sentAt: finiteNumber,
  }),
]);

export type Role = z.infer<typeof roleSchema>;
export type SeatStatus = z.infer<typeof seatStatusSchema>;
export type IceServer = z.infer<typeof iceServerSchema>;
export type SignalPayload = z.infer<typeof signalPayloadSchema>;
export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type ServerMessage = z.infer<typeof serverMessageSchema>;
export type PeerMessage = z.infer<typeof peerMessageSchema>;

export type ParseResult<T> = { ok: true; message: T } | { ok: false; reason: string };

function parseMessage<T>(schema: z.ZodType<T>, raw: unknown): ParseResult<T> {
  if (typeof raw !== 'string') return { ok: false, reason: 'message is not a string' };
  if (raw.length > MESSAGE_MAX_LENGTH) return { ok: false, reason: 'message is too long' };

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'message is not valid JSON' };
  }

  const result = schema.safeParse(json);
  if (result.success) return { ok: true, message: result.data };

  const issue = result.error.issues[0];
  if (!issue) return { ok: false, reason: 'invalid message' };
  const path = issue.path.join('.');
  return { ok: false, reason: path ? `${path}: ${issue.message}` : issue.message };
}

export const parseClientMessage = (raw: unknown): ParseResult<ClientMessage> =>
  parseMessage(clientMessageSchema, raw);

export const parseServerMessage = (raw: unknown): ParseResult<ServerMessage> =>
  parseMessage(serverMessageSchema, raw);

export const parsePeerMessage = (raw: unknown): ParseResult<PeerMessage> =>
  parseMessage(peerMessageSchema, raw);
