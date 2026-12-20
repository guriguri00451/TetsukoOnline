import { type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  createCameraNodes,
  findCameraNodes,
  findPortraitCameraNodes,
  retargetGuestCamera,
} from './cameras';

const HOST_FACE = new Vector3(2, 1.5, -0.5);
const GUEST_FACE = new Vector3(-2, 1.5, -0.7);

describe('retargetGuestCamera', () => {
  it('aims CamGuest at the new face position after the face moves', () => {
    const rig = createCameraNodes({ host: HOST_FACE, guest: GUEST_FACE });
    const movedFace = GUEST_FACE.clone().setY(1.9);

    retargetGuestCamera(rig, movedFace);

    const { guest } = findCameraNodes(rig);
    const forward = new Vector3(0, 0, -1).applyQuaternion(guest.quaternion);
    const toFace = movedFace.clone().sub(guest.position).normalize();
    expect(forward.dot(toFace)).toBeCloseTo(1, 5);
  });

  it('keeps CamWide and CamHost where they were', () => {
    const rig = createCameraNodes({ host: HOST_FACE, guest: GUEST_FACE });
    const { wide, host } = findCameraNodes(rig);
    const snapshot = (node: Object3D) => [node.position.toArray(), node.quaternion.toArray()];
    const before = [snapshot(wide), snapshot(host)];

    retargetGuestCamera(rig, GUEST_FACE.clone().setY(1.9));

    expect([snapshot(wide), snapshot(host)]).toEqual(before);
  });
});

describe('portrait camera nodes', () => {
  it('aims the portrait CamGuest at the new face position too', () => {
    const rig = createCameraNodes({ host: HOST_FACE, guest: GUEST_FACE });
    const movedFace = GUEST_FACE.clone().setY(1.9);

    retargetGuestCamera(rig, movedFace);

    const { guest } = findPortraitCameraNodes(rig);
    expect(guest.position.y).toBeCloseTo(1.9);
  });
});
