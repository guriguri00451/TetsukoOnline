export {
  createPlaceholderAvatar,
  FACE_ANCHOR_SCALE,
  GUEST_TORSO_COLOR,
  HOST_TORSO_COLOR,
  type PlaceholderAvatarOptions,
} from './avatar';
export {
  AVATAR_MODEL_URL,
  createAvatarFactory,
  isGlb,
  loadAvatarTemplate,
  type AvatarFactory,
  type AvatarFetch,
  type AvatarParser,
  type ParsedAvatarModel,
} from './avatarModel';
export {
  applyGuestLook,
  createGuestAvatarFactory,
  createPlaceholderGuestParts,
  GUEST_PARTS_URL,
  loadGuestPartsTemplate,
  validateGuestParts,
  type GuestAvatarFactory,
} from './guestAvatar';
export { loadRoom, ROOM_MODEL_URL, type ParsedRoomModel, type RoomParser } from './roomModel';
export {
  createSeats,
  SEAT_LAYOUT,
  type SeatPlacement,
  findSeatNodes,
  SEAT_NODE_NAMES,
  seatAvatars,
  type SeatAvatarFactories,
  type SeatedAvatars,
  type SeatNodes,
} from './seats';
export { createVideoFaceTexture } from './videoTexture';
export {
  createCheckerTexture,
  createFaceGeometry,
  createFaceMesh,
  DEFAULT_EXPRESSION_STRENGTH,
  DEFAULT_MAX_JAW_DROP_CM,
  DEFAULT_MOUTH_COLOR,
  DEFAULT_MOUTH_MAX_OPACITY,
  resolveExpressionStrength,
  resolveMaxJawDropCm,
  resolveMouthStyle,
  type ExpressionStrength,
  type FaceMesh,
  type FaceMeshOptions,
  type MouthStyle,
} from './faceMesh';
export { setHeadPose, type HeadPoseInput } from './headPose';
export { findRequiredNodes, REQUIRED_NODE_NAMES, type StudioNodes } from './nodes';
export {
  createStudioScene,
  WIDE_SHOT,
  type PictureInPicture,
  type ScreenRect,
  type StudioScene,
  type StudioSceneOptions,
} from './scene';
export {
  CAMERA_NODE_NAMES,
  createCameraNodes,
  findCameraNodes,
  type CameraCut,
  type CameraNodes,
} from './cameras';
