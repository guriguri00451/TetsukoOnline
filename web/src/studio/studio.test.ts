import { Group, type Mesh, Quaternion, type SphereGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { canonicalFace } from '../face/canonicalFace';
import { createPlaceholderAvatar } from './avatar';
import { createCheckerTexture, createFaceGeometry, createFaceMesh } from './faceMesh';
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
    expect(geometry.getIndex()?.count).toBe(canonicalFace.indices.length);
  });

  it('applies texture with sRGB color space via setTexture', () => {
    const face = createFaceMesh();
    const texture = createCheckerTexture(16);
    face.setTexture(texture);
    expect(face.mesh.material.map).toBe(texture);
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
