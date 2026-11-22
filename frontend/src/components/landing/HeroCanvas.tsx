import React, { useEffect, useRef } from "react";

export const HeroCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mouseRef = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationId: number;
    let width = (canvas.width = canvas.parentElement?.clientWidth || window.innerWidth);
    let height = (canvas.height = canvas.parentElement?.clientHeight || 600);

    const handleResize = () => {
      if (!canvas || !canvas.parentElement) return;
      width = canvas.width = canvas.parentElement.clientWidth;
      height = canvas.height = canvas.parentElement.clientHeight || 600;
    };

    window.addEventListener("resize", handleResize);

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / height - 0.5) * 2;
      mouseRef.current.targetX = nx;
      mouseRef.current.targetY = ny;
    };

    window.addEventListener("mousemove", handleMouseMove);

    // Subtle 3D constellation nodes representing the network
    const nodes = [
      { x: -320, y: -90, z: -50, color: "#2dd4bf" },
      { x: -160, y: 120, z: 20, color: "#38bdf8" },
      { x: -50, y: -140, z: 40, color: "#60a5fa" },
      { x: 80, y: 20, z: 0, color: "#2dd4bf" },
      { x: 260, y: -80, z: -30, color: "#38bdf8" },
      { x: 300, y: 110, z: 50, color: "#818cf8" },
      { x: 0, y: 150, z: -20, color: "#2dd4bf" },
    ];

    const edges: [number, number][] = [
      [0, 1],
      [1, 2],
      [2, 3],
      [0, 3],
      [3, 4],
      [4, 5],
      [3, 6],
      [6, 1],
      [4, 6],
    ];

    // Smooth data pulses along connections
    const pulses = edges.map(([from, to], i) => ({
      from,
      to,
      progress: (i * 0.18) % 1,
      speed: 0.0035 + (i % 3) * 0.001,
      size: 2.5 + (i % 2),
    }));

    // Ambient floating star dust (quiet, slow, out of the way)
    const dustCount = 45;
    const dust = Array.from({ length: dustCount }, () => ({
      x: (Math.random() - 0.5) * 850,
      y: (Math.random() - 0.5) * 550,
      z: (Math.random() - 0.5) * 350,
      size: Math.random() * 1.5 + 0.6,
      alpha: Math.random() * 0.35 + 0.1,
      speedZ: (Math.random() * 0.2 + 0.1) * (Math.random() > 0.5 ? 1 : -1),
    }));

    let frame = 0;

    const render = () => {
      frame++;
      // Smooth mouse easing for subtle parallax
      mouseRef.current.x += (mouseRef.current.targetX - mouseRef.current.x) * 0.04;
      mouseRef.current.y += (mouseRef.current.targetY - mouseRef.current.y) * 0.04;

      const rotY = mouseRef.current.x * 0.18;
      const rotX = -mouseRef.current.y * 0.14;

      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const fov = 650;

      const project = (x: number, y: number, z: number) => {
        const cosY = Math.cos(rotY);
        const sinY = Math.sin(rotY);
        const x1 = x * cosY - z * sinY;
        const z1 = z * cosY + x * sinY;

        const cosX = Math.cos(rotX);
        const sinX = Math.sin(rotX);
        const y2 = y * cosX - z1 * sinX;
        const z2 = z1 * cosX + y * sinX;

        const distance = fov + z2;
        const scale = fov / Math.max(distance, 100);
        return {
          px: cx + x1 * scale,
          py: cy + y2 * scale,
          scale,
        };
      };

      // 1. Draw subtle background particles
      dust.forEach((d) => {
        d.z += d.speedZ;
        if (d.z > 175) d.z = -175;
        if (d.z < -175) d.z = 175;

        const p = project(d.x, d.y, d.z);
        if (p.px >= 0 && p.px <= width && p.py >= 0 && p.py <= height) {
          ctx.beginPath();
          ctx.arc(p.px, p.py, d.size * p.scale, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(56, 189, 248, ${d.alpha * Math.min(p.scale, 1)})`;
          ctx.fill();
        }
      });

      // 2. Project nodes
      const projected = nodes.map((n, i) => {
        const floatY = Math.sin(frame * 0.02 + i) * 4;
        return {
          ...n,
          ...project(n.x, n.y + floatY, n.z),
        };
      });

      // 3. Draw clean, subtle network lines
      edges.forEach(([i1, i2]) => {
        const p1 = projected[i1];
        const p2 = projected[i2];

        ctx.beginPath();
        ctx.moveTo(p1.px, p1.py);
        ctx.lineTo(p2.px, p2.py);
        ctx.strokeStyle = "rgba(45, 212, 191, 0.08)";
        ctx.lineWidth = 1.2 * Math.min(p1.scale, p2.scale);
        ctx.stroke();
      });

      // 4. Draw gentle light pulses
      pulses.forEach((pkt) => {
        pkt.progress += pkt.speed;
        if (pkt.progress >= 1) pkt.progress = 0;

        const p1 = projected[pkt.from];
        const p2 = projected[pkt.to];
        const x = p1.px + (p2.px - p1.px) * pkt.progress;
        const y = p1.py + (p2.py - p1.py) * pkt.progress;
        const scale = (p1.scale + p2.scale) / 2;

        ctx.beginPath();
        ctx.arc(x, y, pkt.size * scale, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(45, 212, 191, 0.65)";
        ctx.shadowColor = "#2dd4bf";
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
      });

      // 5. Draw minimal glowing node points (no text labels for maximum cleanliness)
      projected.forEach((node, i) => {
        const { px, py, scale, color } = node;

        // Subtle ring
        ctx.beginPath();
        ctx.arc(px, py, (7 + Math.sin(frame * 0.04 + i) * 2) * scale, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.2;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalAlpha = 1.0;

        // Node dot
        ctx.beginPath();
        ctx.arc(px, py, 3.5 * scale, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;
      });

      animationId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("mousemove", handleMouseMove);
    };
  }, []);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
      <canvas ref={canvasRef} className="w-full h-full block opacity-70" />
      {/* Soft gradient fades */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#060b14]/50 via-transparent to-[#060b14]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,rgba(15,157,145,0.06)_0%,transparent_70%)]" />
    </div>
  );
};
