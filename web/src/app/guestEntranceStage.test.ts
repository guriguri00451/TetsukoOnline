import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ENTRANCE_START_MS, SEATED_MS, SIT_DOWN_START_MS } from '../show/guestEntrance';
import { createAnimatedGuestAvatarFactory } from '../studio/guestAvatar';
import { findRequiredNodes } from '../studio/nodes';
import { createSeats, findSeatNodes, SEAT_LAYOUT } from '../studio/seats';
import { createGuestEntranceStage, type GuestEntranceScene } from './guestEntranceStage';

const ACTUAL_CAM_GUEST = {
  position: [-0.1, 1.3, 0.9] as [number, number, number],
  target: [-0.5, 1.3, -0.7] as [number, number, number],
};

/** glb 無し（仮パーツ＋簡易 animator）のゲストを、本番と同じ席ノードの子に置く */
function setup() {
  const seats = createSeats();
  const { avatar, animator } = createAnimatedGuestAvatarFactory(null)();
  findSeatNodes(seats).guest.add(avatar);
  seats.updateMatrixWorld(true);
  const scene = {
    setCameraCut: vi.fn(),
    setCameraPath: vi.fn(),
    updateCameraPath: vi.fn(),
    getGuestCameraPose: vi.fn(() => ACTUAL_CAM_GUEST),
    refreshGuestCamera: vi.fn(),
  } satisfies GuestEntranceScene;
  const setTime = vi.spyOn(animator, 'setTime');
  const stage = createGuestEntranceStage({ avatar, animator, scene });
  const worldPosition = (): Vector3 => {
    avatar.updateWorldMatrix(true, false);
    return avatar.getWorldPosition(new Vector3());
  };
  return { stage, scene, avatar, setTime, worldPosition };
}

const [SEAT_X, SEAT_Y, SEAT_Z] = SEAT_LAYOUT.guest.position;

describe('ゲストの入場（OP の経過時間ごと）', () => {
  it('0s は袖で非表示、パスは先頭のポーズで始まる', () => {
    const { stage, avatar, scene } = setup();

    stage.update(0);

    expect(avatar.visible).toBe(false);
    expect(scene.setCameraPath).toHaveBeenCalledTimes(1);
    expect(scene.updateCameraPath).toHaveBeenLastCalledWith(0);
  });

  it('3s は袖から現れて Walk の先頭を再生する', () => {
    const { stage, avatar, setTime, worldPosition } = setup();

    stage.update(ENTRANCE_START_MS);

    expect(avatar.visible).toBe(true);
    expect(setTime).toHaveBeenLastCalledWith('Walk', 0);
    expect(worldPosition().x).toBeCloseTo(-3.4, 5);
    expect(worldPosition().z).toBeCloseTo(1.0, 5);
  });

  it('10s はワールド座標でテーブル手前を歩く（席ノード経由でも位置が合う）', () => {
    const { stage, setTime, worldPosition } = setup();

    stage.update(10_000);

    expect(setTime).toHaveBeenLastCalledWith('Walk', 7);
    expect(worldPosition().z).toBeGreaterThan(0.9);
    expect(worldPosition().x).toBeGreaterThan(-1.0);
  });

  it('15s は座面に着いて SitDown を始める', () => {
    const { stage, setTime, worldPosition } = setup();

    stage.update(SIT_DOWN_START_MS);

    expect(setTime).toHaveBeenLastCalledWith('SitDown', 0);
    expect(worldPosition().distanceTo(new Vector3(SEAT_X, SEAT_Y, SEAT_Z))).toBeLessThan(1e-9);
  });

  it('18s で着席し、パスを解除する前にゲストカットへ切り替える', () => {
    const { stage, scene, setTime } = setup();
    stage.update(10_000);
    const order: string[] = [];
    scene.setCameraCut.mockImplementation(() => order.push('cut'));
    scene.setCameraPath.mockImplementation(() => order.push('path'));

    stage.update(SEATED_MS);

    expect(setTime).toHaveBeenLastCalledWith('Seated', 0);
    expect(scene.setCameraCut).toHaveBeenCalledWith('guest');
    expect(scene.setCameraPath).toHaveBeenLastCalledWith(undefined);
    expect(order).toEqual(['cut', 'path']);
  });

  it('33s（OP 終了直前）でも着席のままで、パスは設定し直さない', () => {
    const { stage, scene, avatar } = setup();
    stage.update(10_000);
    stage.update(SEATED_MS);
    scene.setCameraPath.mockClear();

    stage.update(33_000);

    expect(avatar.visible).toBe(true);
    expect(scene.setCameraPath).not.toHaveBeenCalled();
  });
});

describe('着席後の位置', () => {
  it('着席中・OP の外（null）は SEAT_LAYOUT.guest と完全に同じ位置・向き', () => {
    const { stage, avatar, worldPosition } = setup();
    stage.update(10_000);

    stage.update(null);

    expect(avatar.position.toArray()).toEqual([0, 0, 0]);
    expect(avatar.rotation.y).toBe(0);
    expect(worldPosition().distanceTo(new Vector3(SEAT_X, SEAT_Y, SEAT_Z))).toBeLessThan(1e-9);
  });

  it('OP の外では常に表示され、カメラパスを使わない', () => {
    const { stage, avatar, scene } = setup();

    stage.update(null);

    expect(avatar.visible).toBe(true);
    expect(scene.setCameraPath).not.toHaveBeenCalled();
  });

  it('入場中でも FaceAnchor は Head の子のままゲストに追従する', () => {
    const { stage, avatar, worldPosition } = setup();

    stage.update(10_000);
    const { faceAnchor, head } = findRequiredNodes(avatar);

    expect(faceAnchor.parent).toBe(head);
    avatar.updateWorldMatrix(true, true);
    expect(faceAnchor.getWorldPosition(new Vector3()).distanceTo(worldPosition())).toBeLessThan(2);
  });
});

describe('カメラパスの終点', () => {
  it('実際の CamGuest の姿勢で作り直した終点を持つ', () => {
    const { stage, scene } = setup();

    stage.update(1000);

    const path = scene.setCameraPath.mock.calls[0]?.[0];
    const last = path?.[path.length - 1];
    expect(last?.position).toEqual(ACTUAL_CAM_GUEST.position);
    expect(last?.target).toEqual(ACTUAL_CAM_GUEST.target);
  });

  it('OP の途中で打ち切られたら、ゲストカットへ切り替えずパスだけ解除する', () => {
    const { stage, scene } = setup();
    stage.update(5000);

    stage.update(null);

    expect(scene.setCameraCut).not.toHaveBeenCalled();
    expect(scene.setCameraPath).toHaveBeenLastCalledWith(undefined);
  });

  it('入場中のカメラ置き直しは着席姿勢で行い、終わったら入場中の姿勢へ戻す', () => {
    const { stage, scene, avatar } = setup();
    stage.update(10_000);
    const walking = avatar.position.clone();
    let positionDuringRefresh: Vector3 | null = null;
    scene.refreshGuestCamera.mockImplementation(() => {
      positionDuringRefresh = avatar.position.clone();
    });

    stage.refreshGuestCamera();

    expect(positionDuringRefresh).toEqual(new Vector3(0, 0, 0));
    expect(avatar.position.distanceTo(walking)).toBeLessThan(1e-9);
  });
});

describe('glb が無いとき（仮パーツ）', () => {
  it('歩行中も破綻せず、Walk の間だけ上下に揺れて着席で 0 に戻る', () => {
    const { stage, avatar } = setup();

    stage.update(3300);
    const walkingY = avatar.position.y;
    stage.update(SEATED_MS);

    expect(walkingY).toBeGreaterThan(0);
    expect(avatar.position.y).toBe(0);
    expect(Number.isFinite(avatar.position.x)).toBe(true);
  });
});
