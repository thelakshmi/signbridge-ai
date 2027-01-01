import * as THREE from "three";
import rigSpecJson from "./rigSpec.json";

export type PartShape = "sphere" | "capsule" | "cylinder" | "box";

export interface BodyPartSpec {
  shape: PartShape;
  id?: string;
  color: string;
  offset: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  radius?: number;
  length?: number;
  radiusTop?: number;
  radiusBottom?: number;
  height?: number;
  size?: [number, number, number];
}

export interface JointSpec {
  name: string;
  parent: string | null;
  offset: [number, number, number];
  parts: BodyPartSpec[];
}

export interface BuiltSkeleton {
  /** Root group to mount in the scene (feet near y = 0). */
  group: THREE.Group;
  /** Joint name → Object3D pivot. */
  joints: Map<string, THREE.Object3D>;
  /** Named meshes (eyebrows, …) for direct access. */
  parts: Map<string, THREE.Object3D>;
  /** Rest positions of named meshes (used to lift brows etc.). */
  restPositions: Map<string, THREE.Vector3>;
}

const spec: { joints: JointSpec[] } = rigSpecJson as unknown as {
  joints: JointSpec[];
};

function createGeometry(part: BodyPartSpec): THREE.BufferGeometry {
  switch (part.shape) {
    case "sphere":
      return new THREE.SphereGeometry(part.radius ?? 0.1, 24, 16);
    case "capsule":
      return new THREE.CapsuleGeometry(
        part.radius ?? 0.05,
        part.length ?? 0.2,
        6,
        16,
      );
    case "cylinder":
      return new THREE.CylinderGeometry(
        part.radiusTop ?? 0.1,
        part.radiusBottom ?? 0.1,
        part.height ?? 0.2,
        24,
      );
    case "box":
      return new THREE.BoxGeometry(...(part.size ?? [0.1, 0.1, 0.1]));
    default:
      return new THREE.SphereGeometry(0.05, 12, 8);
  }
}

/**
 * Builds the humanoid FK hierarchy from `rigSpec.json`:
 * joints are Object3D pivots; each joint carries smooth anatomical
 * mesh parts (spheres, capsules, tapered cylinders) so the figure
 * reads as a human rather than a blocky robot.
 */
export function buildSkeleton(): BuiltSkeleton {
  const group = new THREE.Group();
  const joints = new Map<string, THREE.Object3D>();
  const parts = new Map<string, THREE.Object3D>();
  const restPositions = new Map<string, THREE.Vector3>();
  const created = new Map<string, THREE.Object3D>();

  for (const jointSpec of spec.joints) {
    const pivot = new THREE.Object3D();
    pivot.name = jointSpec.name;
    pivot.position.set(...jointSpec.offset);

    const parent = jointSpec.parent
      ? (created.get(jointSpec.parent) ?? group)
      : group;
    parent.add(pivot);

    created.set(jointSpec.name, pivot);
    joints.set(jointSpec.name, pivot);

    for (const part of jointSpec.parts ?? []) {
      const material = new THREE.MeshStandardMaterial({
        color: part.color,
        roughness: 0.75,
        metalness: 0.02,
      });
      const mesh = new THREE.Mesh(createGeometry(part), material);
      mesh.position.set(...part.offset);
      if (part.rotation) mesh.rotation.set(...part.rotation);
      if (part.scale) mesh.scale.set(...part.scale);
      pivot.add(mesh);

      if (part.id) {
        parts.set(part.id, mesh);
        restPositions.set(part.id, mesh.position.clone());
      }
    }
  }

  return { group, joints, parts, restPositions };
}
