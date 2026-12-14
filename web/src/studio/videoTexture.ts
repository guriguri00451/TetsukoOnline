import { SRGBColorSpace, VideoTexture } from 'three';

/**
 * 相手の <video> から顔メッシュ用のテクスチャを作る（TECH 8.2）。
 * 色空間は faceMesh 側の setTexture も設定するが、単体で使われても崩れないようここでも指定する。
 */
export function createVideoFaceTexture(video: HTMLVideoElement): VideoTexture {
  const texture = new VideoTexture(video);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
