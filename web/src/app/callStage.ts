import type { Texture } from 'three';
import type { ExpressionWeights } from '../face/expression';
import {
  createFaceMesh,
  findRequiredNodes,
  setHeadPose,
  type FaceMesh,
  type FaceMeshOptions,
  type SeatedAvatars,
  type StudioNodes,
} from '../studio';
import { LOST_EXPRESSION, stepExpression } from './expression';
import { createRestTarget, stepTowardTarget, type HeadTarget } from './headTarget';
import { opposite, seatForRole, type Seat } from './callLogic';
import type { Role } from '../net/signalingState';
import type { PoseSample } from './remotePose';

interface SeatView {
  nodes: StudioNodes;
  faceMesh: FaceMesh;
}

export interface CallStageOptions {
  avatars: SeatedAvatars;
  localTexture: Texture;
  remoteTexture: Texture;
  faceMeshOptions: FaceMeshOptions;
}

export interface CallStage {
  setRole: (role: Role | null) => void;
  /** false の間は相手の顔メッシュを隠す（映像が無いと白い顔になるため） */
  setRemoteVideoActive: (isActive: boolean) => void;
  applyLocal: (pose: HeadTarget, expression: ExpressionWeights) => void;
  /** sample があれば目標を更新し、毎フレーム目標へ補間して相手のアバターへ反映する */
  stepRemote: (sample: PoseSample | null, dtMs: number) => void;
  getLocalJawDropCm: () => number;
  /** 自分が座っている席（縦画面の自分の小窓で使う） */
  getLocalSeat: () => Seat;
  dispose: () => void;
}

/**
 * 2 席ぶんのアバターに、自分（CanvasTexture）と相手（VideoTexture）を割り当てる。
 * 役割は peer-left で guest → host に変わりうるので、席は役割に追従して付け替える。
 */
export function createCallStage(options: CallStageOptions): CallStage {
  const createView = (avatar: SeatedAvatars[Seat]): SeatView => {
    const nodes = findRequiredNodes(avatar);
    const faceMesh = createFaceMesh(undefined, options.faceMeshOptions);
    nodes.faceAnchor.add(faceMesh.mesh);
    return { nodes, faceMesh };
  };
  const views: Record<Seat, SeatView> = {
    host: createView(options.avatars.host),
    guest: createView(options.avatars.guest),
  };

  let localSeat: Seat = 'host';
  let isRemoteVideoActive = false;
  let remoteTarget: HeadTarget = createRestTarget();
  let remoteCurrent: HeadTarget = createRestTarget();
  let remoteTargetExpression: ExpressionWeights = LOST_EXPRESSION;
  let remoteCurrentExpression: ExpressionWeights = LOST_EXPRESSION;

  const assignTextures = (): void => {
    const remoteSeat = opposite(localSeat);
    views[localSeat].faceMesh.setTexture(options.localTexture);
    views[remoteSeat].faceMesh.setTexture(options.remoteTexture);
    views[localSeat].faceMesh.mesh.visible = true;
    views[remoteSeat].faceMesh.mesh.visible = isRemoteVideoActive;
  };
  assignTextures();

  const applyRemote = (): void => {
    const view = views[opposite(localSeat)];
    setHeadPose(view.nodes, remoteCurrent);
    view.faceMesh.setExpression(remoteCurrentExpression);
  };

  return {
    setRole: (role) => {
      const nextSeat = seatForRole(role);
      if (nextSeat === localSeat) return;
      localSeat = nextSeat;
      assignTextures();
    },
    setRemoteVideoActive: (isActive) => {
      isRemoteVideoActive = isActive;
      assignTextures();
    },
    applyLocal: (pose, expression) => {
      const view = views[localSeat];
      setHeadPose(view.nodes, pose);
      view.faceMesh.setExpression(expression);
    },
    stepRemote: (sample, dtMs) => {
      if (sample) {
        remoteTarget = sample.target;
        remoteTargetExpression = sample.expression;
      }
      remoteCurrent = stepTowardTarget(remoteCurrent, remoteTarget, dtMs);
      remoteCurrentExpression = stepExpression(
        remoteCurrentExpression,
        remoteTargetExpression,
        dtMs,
      );
      applyRemote();
    },
    getLocalJawDropCm: () => views[localSeat].faceMesh.getJawDropCm(),
    getLocalSeat: () => localSeat,
    dispose: () => {
      views.host.faceMesh.dispose();
      views.guest.faceMesh.dispose();
    },
  };
}
