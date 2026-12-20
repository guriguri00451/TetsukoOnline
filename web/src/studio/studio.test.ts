import {
  CanvasTexture,
  Group,
  type Mesh,
  type MeshStandardMaterial,
  PerspectiveCamera,
  Quaternion,
  type SphereGeometry,
  Vector3,
  VideoTexture,
} from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// jsdom には WebGL が無いので、描画しない範囲（カメラ・シーン構築）だけ検証する
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    setPixelRatio = vi.fn();
    setSize = vi.fn();
    setViewport = vi.fn();
    setScissor = vi.fn();
    setScissorTest = vi.fn();
    clear = vi.fn();
    render = vi.fn();
    dispose = vi.fn();
  }
  return { ...actual, WebGLRenderer: FakeRenderer };
});
import { canonicalFace } from '../face/canonicalFace';
import {
  createPlaceholderAvatar,
  DEFAULT_TORSO_COLOR,
  GUEST_TORSO_COLOR,
  HOST_TORSO_COLOR,
} from './avatar';
import { createCameraNodes, findCameraNodes, findPortraitCameraNodes } from './cameras';
import { createStudioScene, fovForAspect, WIDE_SHOT, type StudioScene } from './scene';
import { createSeats, findSeatNodes, SEAT_LAYOUT, seatAvatars } from './seats';
import { createVideoFaceTexture } from './videoTexture';
import {
  computePuckerWeights,
  computeSmileWeights,
  NEUTRAL_EXPRESSION,
  type ExpressionWeights,
} from '../face/expression';
import { computeJawWeights } from '../face/jaw';
import { extractMouthInteriorTriangles } from '../face/mouth';
import {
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
} from './faceMesh';
import { setHeadPose } from './headPose';
import { findRequiredNodes } from './nodes';

describe('placeholder avatar', () => {
  it('has Neck > Head > FaceAnchor hierarchy', () => {
    const nodes = findRequiredNodes(createPlaceholderAvatar());
    expect(nodes.faceAnchor.parent).toBe(nodes.head);
    expect(nodes.head.parent).toBe(nodes.neck);
  });

  it('scales FaceAnchor from cm to m', () => {
    const { faceAnchor } = findRequiredNodes(createPlaceholderAvatar());
    expect(faceAnchor.scale.x).toBeCloseTo(0.01);
  });
});

describe('placeholder avatar face placement', () => {
  const faceInHeadSpace = (): { vertices: Vector3[]; center: Vector3; radius: number } => {
    const avatar = createPlaceholderAvatar();
    const { faceAnchor } = findRequiredNodes(avatar);
    const skull = avatar.getObjectByName('Skull') as Mesh<SphereGeometry>;
    const vertices = canonicalFace.positions.map(([x, y, z]) =>
      new Vector3(x, y, z).multiply(faceAnchor.scale).add(faceAnchor.position),
    );
    return { vertices, center: skull.position.clone(), radius: skull.geometry.parameters.radius };
  };

  it('keeps at most 5% of face vertices inside the skull sphere', () => {
    const { vertices, center, radius } = faceInHeadSpace();
    const insideCount = vertices.filter((v) => v.distanceTo(center) < radius).length;
    expect(insideCount / vertices.length).toBeLessThanOrEqual(0.05);
  });

  it('puts the nose tip in front of the skull surface', () => {
    const { vertices, center, radius } = faceInHeadSpace();
    const noseTip = vertices.reduce((front, v) => (v.z > front.z ? v : front));
    expect(noseTip.distanceTo(center)).toBeGreaterThan(radius);
    expect(noseTip.z).toBeGreaterThan(center.z + radius);
  });
});

describe('findRequiredNodes', () => {
  it('throws listing every missing node name', () => {
    expect(() => findRequiredNodes(new Group())).toThrow(/Neck.*Head.*FaceAnchor/);
  });

  it('lists only the nodes that are missing', () => {
    const avatar = createPlaceholderAvatar();
    avatar.getObjectByName('FaceAnchor')?.removeFromParent();
    expect(() => findRequiredNodes(avatar)).toThrow(/FaceAnchor/);
    expect(() => findRequiredNodes(avatar)).not.toThrow(/Neck|Head/);
  });
});

describe('face mesh', () => {
  it('builds 468 positions, 468 uvs and matching index length', () => {
    const geometry = createFaceGeometry();
    expect(geometry.getAttribute('position').count).toBe(468);
    expect(geometry.getAttribute('uv').count).toBe(468);
    expect(geometry.groups[0]?.count).toBe(canonicalFace.indices.length);
  });

  it('applies texture with sRGB color space via setTexture', () => {
    const face = createFaceMesh();
    const texture = createCheckerTexture(16);
    face.setTexture(texture);
    expect(face.mesh.material[0]!.map).toBe(texture);
    expect(texture.colorSpace).toBe('srgb');
  });

  it('marks the top of the checker texture (v=1) in red', () => {
    const size = 16;
    const data = createCheckerTexture(size).image.data as Uint8Array;
    const topRowStart = (size - 1) * size * 4;
    const bottomRowStart = 0;
    // 左上セルは緑、下端は赤帯ではない
    expect([...data.slice(topRowStart, topRowStart + 3)]).toEqual([40, 200, 60]);
    expect(data[bottomRowStart]).not.toBe(220);
  });
});

describe('setHeadPose', () => {
  it('applies quaternions to neck and head', () => {
    const nodes = findRequiredNodes(createPlaceholderAvatar());
    const neck = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.2);
    const head = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.3);
    setHeadPose(nodes, { neck, head, translation: new Vector3() });
    expect(nodes.neck.quaternion.equals(neck)).toBe(true);
    expect(nodes.head.quaternion.equals(head)).toBe(true);
  });

  it('offsets FaceAnchor from its rest position without accumulating', () => {
    const nodes = findRequiredNodes(createPlaceholderAvatar());
    const rest = nodes.faceAnchor.position.clone();
    const pose = {
      neck: new Quaternion(),
      head: new Quaternion(),
      translation: new Vector3(0.01, 0, 0),
    };
    setHeadPose(nodes, pose);
    setHeadPose(nodes, pose);
    expect(nodes.faceAnchor.position.x).toBeCloseTo(rest.x + 0.01);
  });
});

const jawOnly = (jawOpen: number): ExpressionWeights => ({ ...NEUTRAL_EXPRESSION, jawOpen });

describe('face mesh jaw', () => {
  const MAX_DROP_CM = 2;
  const weights = computeJawWeights(canonicalFace.positions);
  const readY = (face: ReturnType<typeof createFaceMesh>, index: number): number =>
    face.mesh.geometry.getAttribute('position').getY(index);

  it('matches the canonical positions at setExpression({ jawOpen: 0 })', () => {
    const face = createFaceMesh(undefined, { maxJawDropCm: MAX_DROP_CM });
    face.setExpression(jawOnly(1));
    face.setExpression(jawOnly(0));
    const expected = canonicalFace.positions.flat();
    const array = face.mesh.geometry.getAttribute('position').array;
    expected.forEach((value, i) => expect(array[i]).toBeCloseTo(value, 5));
  });

  it('lowers only weighted vertices at setExpression({ jawOpen: 1 }) and leaves UV untouched', () => {
    const face = createFaceMesh(undefined, { maxJawDropCm: MAX_DROP_CM });
    const uvBefore = [...face.mesh.geometry.getAttribute('uv').array];
    face.setExpression(jawOnly(1));
    canonicalFace.positions.forEach(([, y], index) => {
      const expected = y - MAX_DROP_CM * weights[index]!;
      expect(readY(face, index)).toBeCloseTo(expected, 4);
    });
    expect(weights.some((weight) => weight === 0)).toBe(true);
    expect(weights.some((weight) => weight > 0)).toBe(true);
    expect([...face.mesh.geometry.getAttribute('uv').array]).toEqual(uvBefore);
    expect(face.getJawDropCm()).toBe(MAX_DROP_CM);
  });
});

describe('face mesh pucker and smile', () => {
  const STRENGTH = { puckerXRatio: 0.5, puckerZCm: 1, smileUpCm: 1, smileXCm: 0.5 };
  const LEFT_CORNER = 61;
  const RIGHT_CORNER = 291;
  const NOSE_TIP = 1;
  const puckerWeights = computePuckerWeights(canonicalFace.positions);
  const smileWeights = computeSmileWeights(canonicalFace.positions);
  const read = (face: ReturnType<typeof createFaceMesh>, index: number): number[] => {
    const attribute = face.mesh.geometry.getAttribute('position');
    return [attribute.getX(index), attribute.getY(index), attribute.getZ(index)];
  };
  const makeFace = (): ReturnType<typeof createFaceMesh> =>
    createFaceMesh(undefined, { expressionStrength: STRENGTH });

  it('matches the canonical positions when all weights are 0', () => {
    const face = makeFace();
    face.setExpression({ jawOpen: 1, mouthPucker: 1, mouthSmile: 1 });
    face.setExpression(NEUTRAL_EXPRESSION);
    const array = face.mesh.geometry.getAttribute('position').array;
    canonicalFace.positions.flat().forEach((value, i) => expect(array[i]).toBeCloseTo(value, 5));
  });

  it('pulls mouth vertices toward x=0 and forward at mouthPucker=1, leaving far vertices alone', () => {
    const face = makeFace();
    face.setExpression({ ...NEUTRAL_EXPRESSION, mouthPucker: 1 });
    const [cornerX, , cornerZ] = read(face, LEFT_CORNER);
    const [restX, , restZ] = canonicalFace.positions[LEFT_CORNER]!;
    expect(Math.abs(cornerX!)).toBeLessThan(Math.abs(restX));
    expect(cornerZ).toBeGreaterThan(restZ);
    read(face, NOSE_TIP).forEach((value, axis) =>
      expect(value).toBeCloseTo(canonicalFace.positions[NOSE_TIP]![axis]!, 4),
    );
    expect(puckerWeights[NOSE_TIP]).toBe(0);
  });

  it('raises and widens the mouth corners at mouthSmile=1', () => {
    const face = makeFace();
    face.setExpression({ ...NEUTRAL_EXPRESSION, mouthSmile: 1 });
    [LEFT_CORNER, RIGHT_CORNER].forEach((index) => {
      const [x, y] = read(face, index);
      const [restX, restY] = canonicalFace.positions[index]!;
      expect(y).toBeCloseTo(restY + STRENGTH.smileUpCm * smileWeights[index]!, 4);
      expect(Math.abs(x!)).toBeGreaterThan(Math.abs(restX));
    });
  });

  it('keeps UV untouched and clamps out-of-range weights', () => {
    const face = makeFace();
    const uvBefore = [...face.mesh.geometry.getAttribute('uv').array];
    face.setExpression({ jawOpen: 5, mouthPucker: -1, mouthSmile: 9 });
    expect([...face.mesh.geometry.getAttribute('uv').array]).toEqual(uvBefore);
    expect(face.getJawDropCm()).toBe(DEFAULT_MAX_JAW_DROP_CM);
  });
});

describe('resolveExpressionStrength', () => {
  it('uses the defaults when no parameters are given', () => {
    expect(resolveExpressionStrength('')).toEqual(DEFAULT_EXPRESSION_STRENGTH);
  });
  it('reads valid values', () => {
    expect(resolveExpressionStrength('?puckerX=0.6&puckerZ=2&smileUp=1.5&smileX=0')).toEqual({
      puckerXRatio: 0.6,
      puckerZCm: 2,
      smileUpCm: 1.5,
      smileXCm: 0,
    });
  });
  it.each(['?puckerX=0.9', '?puckerZ=4', '?smileUp=-1', '?smileX=abc', '?smileX='])(
    'falls back to the default with a warning for %s',
    (search) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      expect(resolveExpressionStrength(search)).toEqual(DEFAULT_EXPRESSION_STRENGTH);
      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
    },
  );
});

describe('face mesh mouth interior', () => {
  const geometry = createFaceGeometry();
  const groups = geometry.groups;
  const index = geometry.getIndex()!;

  const mouthTriangles = extractMouthInteriorTriangles(canonicalFace.indices);

  it('covers all triangles with the texture group and only mouth triangles with the black group', () => {
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ start: 0, count: canonicalFace.indices.length });
    expect(groups[1]!.start).toBe(canonicalFace.indices.length);
    expect(groups[1]!.count).toBe(mouthTriangles.length * 3);
    expect(groups[1]!.count).toBe(54);
    expect(index.count).toBe(groups[1]!.start + groups[1]!.count);
  });

  it('draws only mouth interior vertices in the black group', () => {
    const mouthVertices = new Set(mouthTriangles.flat());
    for (let i = groups[1]!.start; i < index.count; i++) {
      expect(mouthVertices.has(index.getX(i))).toBe(true);
    }
  });

  it('keeps the original index order in the texture group', () => {
    const texturePart = Array.from({ length: groups[0]!.count }, (_, i) => index.getX(i));
    expect(texturePart).toEqual([...canonicalFace.indices]);
  });

  it('renders the mouth group with a transparent default-colored material that is invisible when closed', () => {
    const face = createFaceMesh();
    expect(face.mesh.material[1]).toBe(face.mouthMaterial);
    expect(face.mouthMaterial.transparent).toBe(true);
    expect(face.mouthMaterial.color.getHex()).toBe(DEFAULT_MOUTH_COLOR);
    expect(face.mouthMaterial.opacity).toBe(0);
    expect(face.mouthMaterial.polygonOffset).toBe(true);
  });

  it('sets the mouth opacity to 0 at setExpression({ jawOpen: 0 }) and the max opacity at setExpression({ jawOpen: 1 })', () => {
    const face = createFaceMesh(undefined, { mouthStyle: { color: 0x112233, maxOpacity: 0.5 } });
    face.setExpression(jawOnly(1));
    expect(face.mouthMaterial.opacity).toBe(0.5);
    face.setExpression(jawOnly(0));
    expect(face.mouthMaterial.opacity).toBe(0);
  });

  it('applies the given mouth color to the material', () => {
    const face = createFaceMesh(undefined, { mouthStyle: { color: 0x112233, maxOpacity: 0.5 } });
    expect(face.mouthMaterial.color.getHex()).toBe(0x112233);
  });

  it('uses the default max opacity when no style is given', () => {
    const face = createFaceMesh();
    face.setExpression(jawOnly(1));
    expect(face.mouthMaterial.opacity).toBe(DEFAULT_MOUTH_MAX_OPACITY);
  });

  it('disposes the mouth material', () => {
    const face = createFaceMesh();
    const onDispose = vi.fn();
    face.mouthMaterial.addEventListener('dispose', onDispose);
    face.dispose();
    expect(onDispose).toHaveBeenCalledOnce();
  });
});

describe('resolveMaxJawDropCm', () => {
  it('uses the default when the parameter is absent', () => {
    expect(resolveMaxJawDropCm('')).toBe(DEFAULT_MAX_JAW_DROP_CM);
  });
  it('reads a valid value in cm', () => {
    expect(resolveMaxJawDropCm('?jawDrop=1.5')).toBe(1.5);
  });
  it.each(['?jawDrop=abc', '?jawDrop=-1', '?jawDrop=', '?jawDrop=999'])(
    'falls back to the default with a warning for %s',
    (search) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      expect(resolveMaxJawDropCm(search)).toBe(DEFAULT_MAX_JAW_DROP_CM);
      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
    },
  );
});

describe('resolveMouthStyle', () => {
  const defaults = { color: DEFAULT_MOUTH_COLOR, maxOpacity: DEFAULT_MOUTH_MAX_OPACITY };

  it('uses the defaults when no parameter is given', () => {
    expect(resolveMouthStyle('')).toEqual(defaults);
  });
  it('reads valid color and opacity', () => {
    expect(resolveMouthStyle('?mouthColor=FF8800&mouthOpacity=0.4')).toEqual({
      color: 0xff8800,
      maxOpacity: 0.4,
    });
  });
  it('accepts the boundary opacities 0 and 1', () => {
    expect(resolveMouthStyle('?mouthOpacity=0').maxOpacity).toBe(0);
    expect(resolveMouthStyle('?mouthOpacity=1').maxOpacity).toBe(1);
  });
  it.each([
    '?mouthColor=fff',
    '?mouthColor=1234567',
    '?mouthColor=gggggg',
    '?mouthColor=%23ff0000',
  ])('falls back to the default color with a warning for %s', (search) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(resolveMouthStyle(search)).toEqual(defaults);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
  it.each(['?mouthOpacity=-0.1', '?mouthOpacity=1.5', '?mouthOpacity=abc', '?mouthOpacity='])(
    'falls back to the default opacity with a warning for %s',
    (search) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      expect(resolveMouthStyle(search)).toEqual(defaults);
      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
    },
  );
});

describe('seats', () => {
  it('finds SeatHost and SeatGuest in the studio', () => {
    const seats = findSeatNodes(createSeats());
    expect(seats.host.name).toBe('SeatHost');
    expect(seats.guest.name).toBe('SeatGuest');
  });

  it('lists every missing seat name in the error', () => {
    expect(() => findSeatNodes(new Group())).toThrow(/SeatHost.*SeatGuest/);
  });

  it('lists only the missing seat', () => {
    const studio = createSeats();
    studio.getObjectByName('SeatGuest')?.removeFromParent();
    expect(() => findSeatNodes(studio)).toThrow(/SeatGuest/);
    expect(() => findSeatNodes(studio)).not.toThrow(/SeatHost/);
  });

  it('puts the host in the armchair (right) and the guest on the sofa (left)', () => {
    const seats = findSeatNodes(createSeats());
    expect(seats.host.position.x).toBeGreaterThan(seats.guest.position.x);
    expect(seats.host.position.toArray()).toEqual([...SEAT_LAYOUT.host.position]);
    expect(seats.guest.position.toArray()).toEqual([...SEAT_LAYOUT.guest.position]);
  });

  it('seats two avatars that each have Neck, Head and FaceAnchor', () => {
    const studio = createSeats();
    const { host, guest } = seatAvatars(studio);
    [host, guest].forEach((avatar) => {
      const nodes = findRequiredNodes(avatar);
      expect(nodes.neck).toBeDefined();
      expect(nodes.head).toBeDefined();
      expect(nodes.faceAnchor).toBeDefined();
    });
  });

  it('puts each avatar under its own seat', () => {
    const studio = createSeats();
    const { host, guest } = seatAvatars(studio);
    const seats = findSeatNodes(studio);
    expect(host.parent).toBe(seats.host);
    expect(guest.parent).toBe(seats.guest);
  });

  it('uses a separate factory for each seat', () => {
    const createHostAvatar = vi.fn(() => new Group());
    const createGuestAvatar = vi.fn(() => new Group());
    seatAvatars(createSeats(), { createHostAvatar, createGuestAvatar });
    expect(createHostAvatar).toHaveBeenCalledTimes(1);
    expect(createGuestAvatar).toHaveBeenCalledTimes(1);
  });

  it('colors the host and guest torsos differently', () => {
    const { host, guest } = seatAvatars(createSeats());
    const torsoColor = (avatar: Group): number =>
      ((avatar.getObjectByName('Torso') as Mesh).material as MeshStandardMaterial).color.getHex();
    expect(torsoColor(host)).toBe(HOST_TORSO_COLOR);
    expect(torsoColor(guest)).toBe(GUEST_TORSO_COLOR);
  });

  it('keeps the default torso color when no option is given', () => {
    const torso = createPlaceholderAvatar().getObjectByName('Torso') as Mesh;
    expect((torso.material as MeshStandardMaterial).color.getHex()).toBe(DEFAULT_TORSO_COLOR);
  });
});

describe('video face texture', () => {
  it('creates a VideoTexture with sRGB color space', () => {
    const texture = createVideoFaceTexture({} as HTMLVideoElement);
    expect(texture).toBeInstanceOf(VideoTexture);
    expect(texture.colorSpace).toBe('srgb');
  });

  it('can be passed to createFaceMesh as the face texture', () => {
    const texture = createVideoFaceTexture({} as HTMLVideoElement);
    const face = createFaceMesh(texture);
    expect(face.mesh.material[0]!.map).toBe(texture);
  });

  it('still accepts a CanvasTexture', () => {
    const texture = new CanvasTexture({} as HTMLCanvasElement);
    const face = createFaceMesh(texture);
    expect(face.mesh.material[0]!.map).toBe(texture);
    expect(texture.colorSpace).toBe('srgb');
  });
});

describe('camera nodes', () => {
  it('finds CamWide, CamHost and CamGuest in the studio', () => {
    const cams = findCameraNodes(createCameraNodes());
    expect([cams.wide.name, cams.host.name, cams.guest.name]).toEqual([
      'CamWide',
      'CamHost',
      'CamGuest',
    ]);
  });

  it('lists every missing camera name in the error', () => {
    expect(() => findCameraNodes(new Group())).toThrow(/CamWide.*CamHost.*CamGuest/);
  });

  it('lists only the missing camera', () => {
    const rig = createCameraNodes();
    rig.getObjectByName('CamGuest')?.removeFromParent();
    expect(() => findCameraNodes(rig)).toThrow(/CamGuest/);
    expect(() => findCameraNodes(rig)).not.toThrow(/CamWide|CamHost/);
  });

  it('puts CamWide at the WIDE_SHOT position', () => {
    const { wide } = findCameraNodes(createCameraNodes());
    expect(wide.position.toArray()).toEqual([...WIDE_SHOT.position]);
  });
});

describe('close-up cameras with custom face positions', () => {
  it('aims CamHost at the given face position instead of the placeholder estimate', () => {
    const face = new Vector3(2, 1.5, -0.5);
    const rig = createCameraNodes({ host: face, guest: new Vector3(-2, 1.5, -0.7) });
    const { host } = findCameraNodes(rig);
    const camera = new PerspectiveCamera(30, 1, 0.1, 50);
    camera.position.copy(host.position);
    camera.quaternion.copy(host.quaternion);
    camera.updateMatrixWorld(true);
    const ndc = face.clone().project(camera);
    expect(ndc.x).toBeCloseTo(0, 5);
    expect(ndc.y).toBeCloseTo(0, 5);
  });
});

describe('room', () => {
  beforeAll(() => vi.stubGlobal('window', { devicePixelRatio: 1 }));
  afterAll(() => vi.unstubAllGlobals());

  it('adds the room to the scene and hides it together with the seats', () => {
    const room = new Group();
    const studio = createStudioScene({} as HTMLCanvasElement, { seated: true, room });
    expect(room.parent).toBe(studio.scene);
    studio.setSeatsVisible(false);
    expect(room.visible).toBe(false);
    studio.setSeatsVisible(true);
    expect(room.visible).toBe(true);
  });

  it('ignores the room for a non-seated studio', () => {
    const room = new Group();
    const studio = createStudioScene({} as HTMLCanvasElement, { room });
    expect(room.parent).toBeNull();
    expect(studio.scene.children).not.toContain(room);
  });
});

describe('camera cuts', () => {
  beforeAll(() => vi.stubGlobal('window', { devicePixelRatio: 1 }));
  afterAll(() => vi.unstubAllGlobals());

  const createStudio = (): StudioScene =>
    createStudioScene({} as HTMLCanvasElement, { seated: true });

  it('copies the node world position to the camera on setCameraCut', () => {
    const studio = createStudio();
    const nodes = findCameraNodes(studio.scene);
    (['wide', 'host', 'guest'] as const).forEach((cut) => {
      studio.setCameraCut(cut);
      const expected = nodes[cut].getWorldPosition(new Vector3());
      expect(studio.camera.position.distanceTo(expected)).toBeLessThan(1e-6);
    });
  });

  it('keeps the wide cut identical to the seated default camera', () => {
    const studio = createStudio();
    const before = studio.camera.quaternion.clone();
    studio.setCameraCut('wide');
    expect(studio.camera.quaternion.angleTo(before)).toBeLessThan(1e-6);
  });

  it.each([
    ['host', 'host'],
    ['guest', 'guest'],
  ] as const)('keeps the %s FaceAnchor near the center of the %s cut', (cut, who) => {
    const studio = createStudio();
    const avatars = studio.seatedAvatars!;
    studio.scene.updateMatrixWorld(true);
    studio.setCameraCut(cut);
    studio.camera.updateMatrixWorld(true);
    const ndc = avatars[who]
      .getObjectByName('FaceAnchor')!
      .getWorldPosition(new Vector3())
      .project(studio.camera);
    expect(Math.abs(ndc.x)).toBeLessThan(0.3);
    expect(Math.abs(ndc.y)).toBeLessThan(0.3);
  });

  it('throws on setCameraCut for a non-seated studio', () => {
    const studio = createStudioScene({} as HTMLCanvasElement);
    expect(() => studio.setCameraCut('host')).toThrow(/seated/);
  });

  describe('camera path', () => {
    const path = [
      { timeMs: 0, position: [0, 1, 5], target: [0, 1, 0], easing: 'linear' },
      { timeMs: 1000, position: [4, 1, 5], target: [4, 1, 0], easing: 'linear' },
    ] as const;

    it('overrides the fixed cut while a path is set', () => {
      const studio = createStudio();
      studio.setCameraPath(path);
      studio.updateCameraPath(500);
      studio.setCameraCut('host');
      expect(studio.camera.position.toArray()).toEqual([2, 1, 5]);
    });

    it('restores the last fixed cut when the path is cleared', () => {
      const studio = createStudio();
      studio.setCameraCut('host');
      const hostPosition = studio.camera.position.clone();
      studio.setCameraPath(path);
      studio.updateCameraPath(1000);
      studio.setCameraPath(undefined);
      expect(studio.camera.position.distanceTo(hostPosition)).toBeLessThan(1e-6);
    });

    it('applies a cut chosen during the path once the path is cleared', () => {
      const studio = createStudio();
      studio.setCameraPath(path);
      studio.setCameraCut('guest');
      studio.setCameraPath(undefined);
      const expected = findCameraNodes(studio.scene).guest.getWorldPosition(new Vector3());
      expect(studio.camera.position.distanceTo(expected)).toBeLessThan(1e-6);
    });

    it('throws when the path keyframes are not ascending', () => {
      const studio = createStudio();
      expect(() => studio.setCameraPath([path[1], path[0]])).toThrow(/昇順/);
    });

    it('throws on updateCameraPath without a path', () => {
      const studio = createStudio();
      expect(() => studio.updateCameraPath(0)).toThrow(/カメラパス/);
    });
  });

  it('getGuestCameraPose returns the CamGuest world position with a target at face height', () => {
    const studio = createStudio();
    const node = findCameraNodes(studio.scene).guest;

    const pose = studio.getGuestCameraPose();

    const distance = new Vector3(...pose.position).distanceTo(node.getWorldPosition(new Vector3()));
    expect(distance).toBeLessThan(1e-6);
    expect(pose.target[1]).toBeCloseTo(pose.position[1], 6);
  });
});

describe('portrait layout', () => {
  beforeAll(() => vi.stubGlobal('window', { devicePixelRatio: 1 }));
  afterAll(() => vi.unstubAllGlobals());

  const PORTRAIT = [412, 915] as const;
  const LANDSCAPE = [915, 412] as const;
  const createStudio = (): StudioScene =>
    createStudioScene({} as HTMLCanvasElement, { seated: true });
  const renderedCameras = (studio: StudioScene): PerspectiveCamera[] =>
    vi.mocked(studio.renderer.render).mock.calls.map(([, camera]) => camera as PerspectiveCamera);
  const nodePosition = (studio: StudioScene, cut: 'wide' | 'host' | 'guest', isPortrait: boolean) =>
    (isPortrait ? findPortraitCameraNodes : findCameraNodes)(studio.scene)[cut].getWorldPosition(
      new Vector3(),
    );

  it('switches the display camera to the portrait cut when the screen is taller than wide', () => {
    const studio = createStudio();
    studio.setCameraCut('guest');

    studio.resize(...PORTRAIT);

    expect(studio.camera.position.distanceTo(nodePosition(studio, 'guest', true))).toBeLessThan(
      1e-6,
    );
  });

  it('keeps the landscape cut on a tall window when allowPortrait is false (PC)', () => {
    const studio = createStudioScene({} as HTMLCanvasElement, {
      seated: true,
      allowPortrait: false,
    });
    studio.setCameraCut('guest');

    studio.resize(...PORTRAIT);

    expect(studio.isPortrait()).toBe(false);
    expect(studio.camera.position.distanceTo(nodePosition(studio, 'guest', false))).toBeLessThan(
      1e-6,
    );
  });

  it('goes back to the landscape cut after rotating back', () => {
    const studio = createStudio();
    studio.setCameraCut('host');
    studio.resize(...PORTRAIT);

    studio.resize(...LANDSCAPE);

    expect(studio.camera.position.distanceTo(nodePosition(studio, 'host', false))).toBeLessThan(
      1e-6,
    );
  });

  it('records a 1280x720 region drawn with the landscape cut while portrait', () => {
    const studio = createStudio();
    studio.setCameraCut('host');
    studio.resize(...PORTRAIT);
    const onRecordFrame = vi.fn();

    studio.renderFrame({ onRecordFrame });

    const [recordCamera] = renderedCameras(studio);
    expect(recordCamera?.position.distanceTo(nodePosition(studio, 'host', false))).toBeLessThan(
      1e-6,
    );
    expect(recordCamera?.aspect).toBeCloseTo(16 / 9);
    expect(onRecordFrame.mock.calls[0]?.[0].region).toEqual({
      x: 0,
      y: 0,
      width: 1280,
      height: 720,
    });
  });

  it('records the whole screen while landscape', () => {
    const studio = createStudio();
    studio.resize(...LANDSCAPE);
    const onRecordFrame = vi.fn();

    studio.renderFrame({ onRecordFrame });

    expect(onRecordFrame.mock.calls[0]?.[0].region).toEqual({
      x: 0,
      y: 0,
      width: 915,
      height: 412,
    });
  });

  it('draws the picture-in-picture when the main cut is someone else', () => {
    const studio = createStudio();
    studio.setCameraCut('guest');
    studio.resize(...PORTRAIT);
    const rect = { left: 280, top: 60, width: 120, height: 160 };

    const result = studio.renderFrame({ pictureInPicture: { seat: 'host', rect } });

    expect(result.isPictureInPictureVisible).toBe(true);
  });

  it('skips the picture-in-picture when the main cut already shows that seat', () => {
    const studio = createStudio();
    studio.setCameraCut('host');
    studio.resize(...PORTRAIT);
    const rect = { left: 280, top: 60, width: 120, height: 160 };

    const result = studio.renderFrame({ pictureInPicture: { seat: 'host', rect } });

    expect(result.isPictureInPictureVisible).toBe(false);
  });

  it('skips the picture-in-picture while landscape', () => {
    const studio = createStudio();
    studio.setCameraCut('guest');
    studio.resize(...LANDSCAPE);
    const rect = { left: 280, top: 60, width: 120, height: 160 };

    const result = studio.renderFrame({ pictureInPicture: { seat: 'host', rect } });

    expect(result.isPictureInPictureVisible).toBe(false);
  });
});

describe('preview in the mirror', () => {
  beforeAll(() => vi.stubGlobal('window', { devicePixelRatio: 1 }));
  afterAll(() => vi.unstubAllGlobals());

  it('draws the preview only inside the mirror while the seats are hidden', () => {
    const studio = createStudioScene({} as HTMLCanvasElement, { seated: true });
    studio.setSeatsVisible(false);
    studio.resize(412, 915);

    studio.renderFrame({ previewRect: { left: 126, top: 52, width: 160, height: 200 } });

    // WebGL の viewport は左下原点：915 - 52 - 200 = 663
    expect(vi.mocked(studio.renderer.setViewport).mock.lastCall).toEqual([126, 663, 160, 200]);
  });
});

describe('fovForAspect', () => {
  it('keeps the 30 degree fov for landscape', () => {
    expect(fovForAspect(16 / 9)).toBe(30);
  });

  it('widens the vertical fov so the horizontal angle stays 34 degrees for portrait', () => {
    const aspect = 0.45;
    const verticalRad = (fovForAspect(aspect) * Math.PI) / 180;
    const horizontalDeg = (2 * Math.atan(Math.tan(verticalRad / 2) * aspect) * 180) / Math.PI;
    expect(horizontalDeg).toBeCloseTo(34);
  });
});

describe('camera path with the record camera and portrait screen', () => {
  beforeAll(() => vi.stubGlobal('window', { devicePixelRatio: 1 }));
  afterAll(() => vi.unstubAllGlobals());

  const PORTRAIT = [412, 915] as const;
  const LANDSCAPE_PATH = [
    { timeMs: 0, position: [0, 1, 5], target: [0, 1, 0], easing: 'linear' },
    { timeMs: 1000, position: [4, 1, 5], target: [4, 1, 0], easing: 'linear' },
  ] as const;
  const PORTRAIT_PATH = [
    { timeMs: 0, position: [0, 1, 9], target: [0, 1, 0], easing: 'linear' },
    { timeMs: 1000, position: [4, 1, 9], target: [4, 1, 0], easing: 'linear' },
  ] as const;
  const createStudio = (): StudioScene =>
    createStudioScene({} as HTMLCanvasElement, { seated: true });
  const renderedCameras = (studio: StudioScene): PerspectiveCamera[] =>
    vi.mocked(studio.renderer.render).mock.calls.map(([, camera]) => camera as PerspectiveCamera);

  it('draws the record camera along the same path while portrait (recording shows the entrance)', () => {
    const studio = createStudio();
    studio.resize(...PORTRAIT);
    studio.setCameraPath(LANDSCAPE_PATH, PORTRAIT_PATH);
    studio.updateCameraPath(500);

    studio.renderFrame({ onRecordFrame: vi.fn() });

    const [recordCamera] = renderedCameras(studio);
    expect(recordCamera?.position.toArray()).toEqual([2, 1, 5]);
  });

  it('keeps the record camera landscape (16:9) even when the screen uses the portrait path', () => {
    const studio = createStudio();
    studio.resize(...PORTRAIT);
    studio.setCameraPath(LANDSCAPE_PATH, PORTRAIT_PATH);
    studio.updateCameraPath(500);

    studio.renderFrame({ onRecordFrame: vi.fn() });

    const [recordCamera, displayCamera] = renderedCameras(studio);
    expect([recordCamera?.aspect, displayCamera?.position.toArray()]).toEqual([
      1280 / 720,
      [2, 1, 9],
    ]);
  });

  it('uses the landscape keyframes on the screen while landscape', () => {
    const studio = createStudio();
    studio.setCameraPath(LANDSCAPE_PATH, PORTRAIT_PATH);
    studio.updateCameraPath(500);

    expect(studio.camera.position.toArray()).toEqual([2, 1, 5]);
  });

  it('uses the landscape keyframes on the screen too when no portrait keyframes are given', () => {
    const studio = createStudio();
    studio.resize(...PORTRAIT);
    studio.setCameraPath(LANDSCAPE_PATH);
    studio.updateCameraPath(500);

    expect(studio.camera.position.toArray()).toEqual([2, 1, 5]);
  });

  it('switches the screen to the portrait keyframes when rotated during the path', () => {
    const studio = createStudio();
    studio.setCameraPath(LANDSCAPE_PATH, PORTRAIT_PATH);
    studio.updateCameraPath(500);

    studio.resize(...PORTRAIT);

    expect(studio.camera.position.toArray()).toEqual([2, 1, 9]);
  });

  it('does not let a cut change overwrite the record camera during the path', () => {
    const studio = createStudio();
    studio.resize(...PORTRAIT);
    studio.setCameraPath(LANDSCAPE_PATH, PORTRAIT_PATH);
    studio.updateCameraPath(500);
    studio.setCameraCut('host');

    studio.renderFrame({ onRecordFrame: vi.fn() });

    expect(renderedCameras(studio)[0]?.position.toArray()).toEqual([2, 1, 5]);
  });

  it('returns both cameras to the fixed cut when the path is cleared', () => {
    const studio = createStudio();
    studio.resize(...PORTRAIT);
    studio.setCameraCut('host');
    studio.setCameraPath(LANDSCAPE_PATH, PORTRAIT_PATH);
    studio.updateCameraPath(1000);

    studio.setCameraPath(undefined);
    studio.renderFrame({ onRecordFrame: vi.fn() });

    const hostLandscape = findCameraNodes(studio.scene).host.getWorldPosition(new Vector3());
    const hostPortrait = findPortraitCameraNodes(studio.scene).host.getWorldPosition(new Vector3());
    const [recordCamera, displayCamera] = renderedCameras(studio);
    expect([
      recordCamera?.position.distanceTo(hostLandscape),
      displayCamera?.position.distanceTo(hostPortrait),
    ]).toEqual([expect.closeTo(0, 6), expect.closeTo(0, 6)]);
  });

  it('hides the guest picture-in-picture while the path runs and shows it again after', () => {
    const studio = createStudio();
    studio.resize(...PORTRAIT);
    studio.setCameraCut('host');
    const rect = { left: 10, top: 10, width: 100, height: 140 };
    studio.setCameraPath(LANDSCAPE_PATH, PORTRAIT_PATH);
    studio.updateCameraPath(500);

    const during = studio.renderFrame({ pictureInPicture: { seat: 'guest', rect } });
    studio.setCameraPath(undefined);
    const after = studio.renderFrame({ pictureInPicture: { seat: 'guest', rect } });

    expect([during.isPictureInPictureVisible, after.isPictureInPictureVisible]).toEqual([
      false,
      true,
    ]);
  });

  it('getPortraitCameraPoses returns the portrait wide and guest camera positions', () => {
    const studio = createStudio();
    const nodes = findPortraitCameraNodes(studio.scene);

    const poses = studio.getPortraitCameraPoses();

    expect([
      new Vector3(...poses.wide.position).distanceTo(nodes.wide.getWorldPosition(new Vector3())),
      new Vector3(...poses.guest.position).distanceTo(nodes.guest.getWorldPosition(new Vector3())),
    ]).toEqual([expect.closeTo(0, 6), expect.closeTo(0, 6)]);
  });
});
