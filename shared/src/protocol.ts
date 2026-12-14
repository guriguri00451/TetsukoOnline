import { z } from 'zod';

export const ROOM_NAME_MAX_LENGTH = 32;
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

const ROOM_NAME_PATTERN = /^[a-z0-9-]+$/;

const finiteNumber = z.number().finite();
const expressionWeight = z.number().min(0).max(1);
const quaternion = z.tuple([finiteNumber, finiteNumber, finiteNumber, finiteNumber]);
const vector3 = z.tuple([finiteNumber, finiteNumber, finiteNumber]);

export const roomNameSchema = z.string().min(1).max(ROOM_NAME_MAX_LENGTH).regex(ROOM_NAME_PATTERN);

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

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('join'), room: roomNameSchema }),
  z.strictObject({ type: z.literal('signal'), payload: signalPayloadSchema }),
  z.strictObject({
    type: z.literal('queue'),
    preference: z.enum(['host', 'guest', 'any']),
    isRecordingOk: z.boolean(),
  }),
  z.strictObject({ type: z.literal('leave') }),
]);

export const serverMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('joined'), role: z.enum(['host', 'guest']) }),
  z.strictObject({ type: z.literal('peer-joined') }),
  z.strictObject({ type: z.literal('queued') }),
  z.strictObject({
    type: z.literal('matched'),
    role: z.enum(['host', 'guest']),
    // 双方が録画 OK のときだけ true（Worker が判定する）。
    isRecordingAllowed: z.boolean(),
    iceServers: z.array(iceServerSchema).max(ICE_SERVERS_MAX_COUNT),
  }),
  z.strictObject({ type: z.literal('signal'), payload: signalPayloadSchema }),
  z.strictObject({ type: z.literal('peer-left') }),
  z.strictObject({ type: z.literal('error'), code: z.enum(['room-full', 'invalid-message']) }),
]);

export const peerMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('pose'),
    neck: quaternion,
    head: quaternion,
    translation: vector3,
    jawOpen: expressionWeight,
    mouthPucker: expressionWeight,
    mouthSmile: expressionWeight,
    sentAt: finiteNumber,
  }),
  z.strictObject({ type: z.literal('face:lost'), sentAt: finiteNumber }),
]);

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
