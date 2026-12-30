import { useEffect, useRef } from 'react';
import * as THREE from 'three';

function createGlowSpriteTexture(innerColor, midColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.45, midColor);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Generates an organic leaf texture with central midrib and natural lateral veins.
 */
function createLeafTexture() {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const g = ctx.createLinearGradient(0, h, 0, 0);
  g.addColorStop(0, '#3C5A21');
  g.addColorStop(0.5, '#587E31');
  g.addColorStop(1, '#719A3E');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Midrib vein
  ctx.strokeStyle = 'rgba(178, 206, 112, 0.72)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w / 2, h - 6);
  ctx.quadraticCurveTo(w / 2 + 2, h * 0.5, w / 2, 10);
  ctx.stroke();

  // Lateral veins
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(165, 196, 102, 0.45)';
  for (let i = 1; i <= 7; i += 1) {
    const y = h - i * 28;
    ctx.beginPath();
    ctx.moveTo(w / 2, y);
    ctx.quadraticCurveTo(w * 0.28, y - 10, 12, y - 24);
    ctx.moveTo(w / 2, y);
    ctx.quadraticCurveTo(w * 0.72, y - 10, w - 12, y - 24);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Rich, continuous Three.js 3D spice scene layered over the hero:
 * 1. Swirling golden turmeric powder vortex & glowing ambient dust
 * 2. Slowly rotating glossy 3D red chillies
 * 3. Floating coriander & cumin seeds
 * 4. Tumbling green spice leaves
 * 5. Moving golden light & subtle camera parallax
 */
export default function HeroSpiceScene3D() {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let animId = 0;
    let renderer;
    let scene;
    let camera;
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };

    try {
      const width = container.clientWidth || 1280;
      const height = container.clientHeight || 500;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
      camera.position.set(0, 0.1, 8.4);

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const ambient = new THREE.AmbientLight('#FFF2DC', 0.95);
      scene.add(ambient);

      const goldenLight = new THREE.PointLight('#FFB94E', 8.0, 26);
      goldenLight.position.set(1.8, 2.4, 4.6);
      scene.add(goldenLight);

      const rimLight = new THREE.DirectionalLight('#FFE4B8', 2.2);
      rimLight.position.set(-2.5, 3.2, 3.5);
      scene.add(rimLight);

      const backRim = new THREE.DirectionalLight('#D94E1F', 1.4);
      backRim.position.set(4.0, -1.5, -2.0);
      scene.add(backRim);

      const stageGroup = new THREE.Group();
      stageGroup.position.set(0.8, 0, 0);
      scene.add(stageGroup);

      // 1. Subtle Peripheral Veined Curry/Bay Leaves (never obscuring the center-right pouches)
      const leafTex = createLeafTexture();
      const leafGeo = new THREE.PlaneGeometry(0.28, 0.54, 6, 12);
      const lPos = leafGeo.attributes.position;
      for (let i = 0; i < lPos.count; i += 1) {
        const lx = lPos.getX(i);
        const ly = lPos.getY(i);
        const normY = (ly + 0.27) / 0.54;
        const widthFactor = Math.sin(normY * Math.PI) * 0.92;
        lPos.setX(i, lx * widthFactor);
        lPos.setZ(i, Math.sin(normY * Math.PI) * 0.04 - Math.abs(lx) * 0.14);
      }
      leafGeo.computeVertexNormals();

      const leafMat = new THREE.MeshStandardMaterial({
        map: leafTex,
        alphaTest: 0.05,
        roughness: 0.52,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });
      const leaves = [
        { x: -4.25, y: 0.65, z: 1.5, s: 0.72 },
        { x: -1.85, y: 1.75, z: 0.9, s: 0.64 },
        { x: 4.35, y: 1.15, z: 1.2, s: 0.74 },
      ].map((cfg, idx) => {
        const m = new THREE.Mesh(leafGeo, leafMat);
        m.position.set(cfg.x, cfg.y, cfg.z);
        m.scale.setScalar(cfg.s);
        stageGroup.add(m);
        return { mesh: m, baseY: cfg.y, phase: idx * 1.4 };
      });

      // 3. Floating Coriander & Cumin Seeds (InstancedMesh)
      const seedCount = 54;
      const seedGeo = new THREE.SphereGeometry(0.045, 8, 8);
      seedGeo.scale(1.55, 0.85, 0.85);
      const seedMat = new THREE.MeshStandardMaterial({ color: '#CFA05A', roughness: 0.72, metalness: 0 });
      const seedMesh = new THREE.InstancedMesh(seedGeo, seedMat, seedCount);
      const seedData = Array.from({ length: seedCount }, (_, i) => ({
        basePos: new THREE.Vector3(
          Math.sin(i * 1.9) * 4.6,
          Math.cos(i * 2.3) * 2.4,
          Math.sin(i * 3.1) * 1.7
        ),
        speed: 0.4 + (i % 5) * 0.12,
        phase: i * 0.65,
        scale: 0.68 + (i % 4) * 0.2,
      }));
      stageGroup.add(seedMesh);

      // 4. Fine Swirling Golden Turmeric Powder Dust
      const vortexCount = 220;
      const vPos = new Float32Array(vortexCount * 3);
      const vMeta = [];
      for (let i = 0; i < vortexCount; i++) {
        const isVortex = i < 130;
        const angle = (i / 130) * Math.PI * 4.2;
        const radius = isVortex ? 0.55 + (i / 130) * 2.8 : 0;
        const px = isVortex ? -0.4 + Math.cos(angle) * radius : (Math.random() - 0.5) * 11;
        const py = isVortex ? -1.4 + (i / 130) * 3.3 : (Math.random() - 0.5) * 5.2;
        const pz = isVortex ? Math.sin(angle) * 1.1 : (Math.random() - 0.5) * 3.5;
        vPos[i * 3] = px;
        vPos[i * 3 + 1] = py;
        vPos[i * 3 + 2] = pz;
        vMeta.push({
          isVortex,
          angle,
          radius,
          x: px,
          y: py,
          z: pz,
          speed: 0.35 + Math.random() * 0.4,
          phase: Math.random() * Math.PI * 2,
        });
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(vPos, 3));
      const pMat = new THREE.PointsMaterial({
        size: 0.13,
        map: createGlowSpriteTexture('rgba(255, 214, 110, 0.85)', 'rgba(239, 175, 37, 0.24)'),
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      stageGroup.add(new THREE.Points(pGeo, pMat));

      const handleMouseMove = (e) => {
        const rect = container.getBoundingClientRect();
        pointer.targetX = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 0.55;
        pointer.targetY = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 0.32;
      };
      window.addEventListener('mousemove', handleMouseMove, { passive: true });

      const handleResize = () => {
        if (!container || !renderer || !camera) return;
        const w = container.clientWidth || 1280;
        const h = container.clientHeight || 500;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener('resize', handleResize);

      const dummy = new THREE.Object3D();
      const clock = new THREE.Clock();
      let isVisible = true;
      const observer = new IntersectionObserver(
        ([entry]) => {
          isVisible = entry?.isIntersecting ?? true;
        },
        { threshold: 0.05 }
      );
      observer.observe(container);

      const animate = () => {
        animId = requestAnimationFrame(animate);
        if (!isVisible) return;

        const t = clock.getElapsedTime();
        pointer.x += (pointer.targetX - pointer.x) * 0.05;
        pointer.y += (pointer.targetY - pointer.y) * 0.05;
        camera.position.x = pointer.x;
        camera.position.y = 0.1 - pointer.y;
        camera.lookAt(0.2, 0, 0);

        goldenLight.position.x = 1.6 + Math.sin(t * 0.75) * 1.4;
        goldenLight.position.y = 2.0 + Math.cos(t * 0.6) * 0.7;

        leaves.forEach((lf) => {
          lf.mesh.rotation.x = Math.sin(t * 0.9 + lf.phase) * 0.4;
          lf.mesh.rotation.y = t * 0.55 + lf.phase;
          lf.mesh.rotation.z = Math.cos(t * 0.7 + lf.phase) * 0.35;
          lf.mesh.position.y = lf.baseY + Math.sin(t * 1.1 + lf.phase) * 0.12;
        });

        for (let i = 0; i < seedCount; i++) {
          const sd = seedData[i];
          dummy.position.set(
            sd.basePos.x + Math.sin(t * sd.speed + sd.phase) * 0.28,
            sd.basePos.y + Math.cos(t * sd.speed * 0.9 + sd.phase) * 0.28,
            sd.basePos.z
          );
          dummy.rotation.set(t * 0.65 + sd.phase, t * 0.8, sd.phase);
          dummy.scale.setScalar(sd.scale);
          dummy.updateMatrix();
          seedMesh.setMatrixAt(i, dummy.matrix);
        }
        seedMesh.instanceMatrix.needsUpdate = true;

        const posAttr = pGeo.getAttribute('position');
        for (let i = 0; i < vortexCount; i++) {
          const m = vMeta[i];
          if (m.isVortex) {
            const swirlAngle = m.angle + t * 0.42;
            const driftY = ((m.y + 1.4 + t * 0.28) % 3.4) - 1.4;
            posAttr.setXYZ(
              i,
              -0.3 + Math.cos(swirlAngle) * m.radius * (0.65 + (driftY + 1.4) * 0.14),
              driftY,
              Math.sin(swirlAngle) * 1.1
            );
          } else {
            posAttr.setXYZ(
              i,
              m.x + Math.cos(t * m.speed * 0.6 + m.phase) * 0.3,
              m.y + Math.sin(t * m.speed + m.phase) * 0.38,
              m.z
            );
          }
        }
        posAttr.needsUpdate = true;

        renderer.render(scene, camera);
      };

      animate();

      return () => {
        cancelAnimationFrame(animId);
        observer.disconnect();
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('resize', handleResize);
        leafTex.dispose();
        pMat.map?.dispose();
        renderer?.dispose();
      };
    } catch {
      return undefined;
    }
  }, []);

  return <div ref={containerRef} className="h-full w-full" aria-hidden="true" />;
}
