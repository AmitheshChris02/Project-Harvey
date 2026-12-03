import React, { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Line, Sparkles } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import * as THREE from "three";
import type { MotionValue } from "framer-motion";

/**
 * Ambient 3D backdrop for the hero: a rotating seal/coin representing a
 * tokenised asset, orbited by a ring of network nodes (participants on the
 * rail). Pointer-reactive parallax, kept deliberately low-poly and capped
 * in pixel ratio so it stays smooth on modest hardware.
 */

function usePointerParallax() {
  const target = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const handle = (e: PointerEvent) => {
      target.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      target.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", handle, { passive: true });
    return () => window.removeEventListener("pointermove", handle);
  }, []);
  return target;
}

const GOLD = "#d8b765";
const GOLD_EMISSIVE = "#4a3414";
const GREEN = "#1f6854";
const GREEN_EMISSIVE = "#0d2c22";

const Coin: React.FC = () => {
  const mesh = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (mesh.current) mesh.current.rotation.z += delta * 0.18;
  });
  return (
    <group ref={mesh} rotation={[Math.PI / 2.25, 0, 0]}>
      <mesh>
        <cylinderGeometry args={[0.6, 0.6, 0.09, 72]} />
        <meshStandardMaterial color={GOLD} metalness={0.9} roughness={0.32} emissive={GOLD_EMISSIVE} emissiveIntensity={0.12} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.645, 0.016, 16, 100]} />
        <meshStandardMaterial color={GREEN} metalness={0.6} roughness={0.35} emissive={GREEN_EMISSIVE} emissiveIntensity={0.3} />
      </mesh>
      {[-0.165, 0, 0.165].map((x, i) => (
        <mesh key={i} position={[x, 0.048, 0]}>
          <sphereGeometry args={[0.039, 20, 20]} />
          <meshStandardMaterial color={GREEN} metalness={0.5} roughness={0.3} emissive={GREEN_EMISSIVE} emissiveIntensity={0.4} />
        </mesh>
      ))}
    </group>
  );
};

const MINT = "#3fbf9a";

/**
 * A tilted orbit — a faint path plus nodes riding it. Two of these, tilted on
 * different axes and spinning opposite ways, wrap around the hero card like a
 * gyroscope: the asset at the centre of the participant network.
 */
const Orbit: React.FC<{
  radius: number;
  tilt: [number, number, number];
  spin: number;
  count: number;
  color: string;
  phase?: number;
}> = ({ radius, tilt, spin, count, color, phase = 0 }) => {
  const spinner = useRef<THREE.Group>(null);

  const path = useMemo(
    () =>
      Array.from({ length: 129 }, (_, i) => {
        const a = (i / 128) * Math.PI * 2;
        return [Math.cos(a) * radius, 0, Math.sin(a) * radius] as [number, number, number];
      }),
    [radius]
  );
  const nodes = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const a = phase + (i / count) * Math.PI * 2;
        return [Math.cos(a) * radius, 0, Math.sin(a) * radius] as [number, number, number];
      }),
    [count, radius, phase]
  );

  useFrame((_, delta) => {
    if (spinner.current) spinner.current.rotation.y += delta * spin;
  });

  return (
    <group rotation={tilt}>
      <Line points={path} color={color} transparent opacity={0.2} lineWidth={1} />
      <group ref={spinner}>
        {nodes.map((p, i) => (
          <mesh key={i} position={p}>
            <icosahedronGeometry args={[i % 3 === 0 ? 0.075 : 0.05, 1]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.95} metalness={0.3} roughness={0.35} />
          </mesh>
        ))}
      </group>
    </group>
  );
};

const ParallaxRig: React.FC<{
  pointer: React.MutableRefObject<{ x: number; y: number }>;
  scrollProgress?: MotionValue<number>;
}> = ({ pointer, scrollProgress }) => {
  const group = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!group.current) return;
    const s = scrollProgress?.get() ?? 0;
    const targetRotY = pointer.current.x * 0.22 + s * 1.4;
    const targetRotX = -pointer.current.y * 0.14 + s * 0.9;
    group.current.rotation.y += (targetRotY - group.current.rotation.y) * 0.06;
    group.current.rotation.x += (targetRotX - group.current.rotation.x) * 0.06;
    const targetScale = 1 + s * 0.65;
    group.current.scale.setScalar(group.current.scale.x + (targetScale - group.current.scale.x) * 0.08);
    state.camera.position.x += (pointer.current.x * 0.5 - state.camera.position.x) * 0.03;
    state.camera.position.y += (-pointer.current.y * 0.3 + s * 0.8 - state.camera.position.y) * 0.05;
    state.camera.lookAt(0, 0, 0);
  });
  return (
    <group ref={group}>
      <Coin />
      <Orbit radius={2.05} tilt={[1.12, 0, 0.38]} spin={0.24} count={6} color={GOLD} />
      <Orbit radius={2.6} tilt={[-0.78, 0, -0.52]} spin={-0.15} count={8} color={MINT} phase={0.4} />
    </group>
  );
};

export const HeroScene3D: React.FC<{ scrollProgress?: MotionValue<number>; active?: boolean }> = ({
  scrollProgress,
  active = true,
}) => {
  const pointer = usePointerParallax();

  return (
    <Canvas
      className="hero-scene-canvas"
      frameloop={active ? "always" : "never"}
      dpr={[1, 1.6]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ position: [0, 0.3, 7.6], fov: 28 }}
    >
      <ambientLight intensity={0.4} color="#dff5ec" />
      <directionalLight position={[4, 5, 2]} intensity={1.1} color="#fff2d0" />
      <pointLight position={[-3, -2, 3]} intensity={0.4} color="#2ec9a1" />

      <ParallaxRig pointer={pointer} scrollProgress={scrollProgress} />

      <Sparkles count={45} scale={[5, 3.6, 3]} size={1.4} speed={0.25} color="#8fe3c8" opacity={0.35} position={[0, 0, -1.2]} />

      <EffectComposer multisampling={0}>
        <Bloom luminanceThreshold={0.42} luminanceSmoothing={0.75} intensity={0.3} mipmapBlur />
      </EffectComposer>
    </Canvas>
  );
};

export default HeroScene3D;
