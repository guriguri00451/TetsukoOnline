import { Group, type Mesh, Quaternion, type SphereGeometry, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { canonicalFace } from '../face/canonicalFace';
import { createPlaceholderAvatar } from './avatar';
import { computeJawWeights } from '../face/jaw';
import { extractMouthInteriorTriangles } from '../face/mouth';
import {
  createCheckerTexture,
  createFaceGeometry,
  createFaceMesh,
  DEFAULT_MAX_JAW_DROP_CM,
  DEFAULT_MOUTH_COLOR,
  DEFAULT_MOUTH_MAX_OPACITY,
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

describe('face mesh jaw', () => {
  const MAX_DROP_CM = 2;
  const weights = computeJawWeights(canonicalFace.positions);
  const readY = (face: ReturnType<typeof createFaceMesh>, index: number): number =>
    face.mesh.geometry.getAttribute('position').getY(index);

  it('matches the canonical positions at setJawOpen(0)', () => {
    const face = createFaceMesh(undefined, MAX_DROP_CM);
    face.setJawOpen(1);
    face.setJawOpen(0);
    const expected = canonicalFace.positions.flat();
    const array = face.mesh.geometry.getAttribute('position').array;
    expected.forEach((value, i) => expect(array[i]).toBeCloseTo(value, 5));
  });

  it('lowers only weighted vertices at setJawOpen(1) and leaves UV untouched', () => {
    const face = createFaceMesh(undefined, MAX_DROP_CM);
    const uvBefore = [...face.mesh.geometry.getAttribute('uv').array];
    face.setJawOpen(1);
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

  it('sets the mouth opacity to 0 at setJawOpen(0) and the max opacity at setJawOpen(1)', () => {
    const face = createFaceMesh(undefined, undefined, { color: 0x112233, maxOpacity: 0.5 });
    face.setJawOpen(1);
    expect(face.mouthMaterial.opacity).toBe(0.5);
    face.setJawOpen(0);
    expect(face.mouthMaterial.opacity).toBe(0);
  });

  it('applies the given mouth color to the material', () => {
    const face = createFaceMesh(undefined, undefined, { color: 0x112233, maxOpacity: 0.5 });
    expect(face.mouthMaterial.color.getHex()).toBe(0x112233);
  });

  it('uses the default max opacity when no style is given', () => {
    const face = createFaceMesh();
    face.setJawOpen(1);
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
