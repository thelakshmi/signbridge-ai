import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useActiveSync } from "../../hooks/useActiveSync";
import { AvatarRig } from "./AvatarRig";
import { StatusStrip } from "./StatusStrip";

/**
 * 3D avatar viewport: React Three Fiber canvas with the humanoid rig
 * driven by sign animation clips, plus a status strip showing the
 * active gloss token and non-manual markers.
 */
export function AvatarCanvas() {
  const { activeSegment, activeToken, tokenProgress } = useActiveSync();

  return (
    <section className="flex flex-col gap-2" aria-label="ISL avatar viewport">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          ISL Avatar
        </h2>
        <span className="text-[11px] text-gray-400">3D viewport</span>
      </div>

      {/* Waist-up framing: hands and face fill the viewport */}
      <div className="relative aspect-video max-h-[40vh] w-full overflow-hidden rounded-sm border border-gray-300 bg-white">
        <Canvas
          camera={{ position: [0, 0.48, 1.75], fov: 45 }}
          dpr={[1, 2]}
          style={{ width: "100%", height: "100%" }}
        >
          <color attach="background" args={["#f9fafb"]} />
          <ambientLight intensity={0.9} />
          <directionalLight position={[3, 5, 4]} intensity={1.1} />
          <directionalLight position={[-3, 2, -2]} intensity={0.35} />

          <group position={[0, -1.0, 0]}>
            <AvatarRig activeToken={activeToken} tokenProgress={tokenProgress} />
          </group>

          <OrbitControls
            target={[0, 0.4, 0]}
            enablePan={false}
            minDistance={0.9}
            maxDistance={4.5}
            maxPolarAngle={Math.PI / 1.9}
          />
        </Canvas>
      </div>

      <StatusStrip
        activeToken={activeToken}
        tokenProgress={tokenProgress}
        segmentLabel={activeSegment ? `#${activeSegment.id}` : null}
      />
    </section>
  );
}
