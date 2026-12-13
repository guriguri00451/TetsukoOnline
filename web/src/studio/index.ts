export { createPlaceholderAvatar, FACE_ANCHOR_SCALE } from './avatar';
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
export { createStudioScene, type StudioScene } from './scene';
