import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Pause, Play, RotateCcw } from 'lucide-react';

type LightingMood = 'orbital' | 'daylight' | 'amber';

function createSolarCellTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0c1f3f';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(96, 165, 250, 0.16)';
    for (let y = 4; y < 256; y += 32) {
      for (let x = 4; x < 256; x += 32) {
        ctx.fillRect(x, y, 24, 24);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createPlatformTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(256, 256, 24, 256, 256, 256);
    grad.addColorStop(0, '#1e293b');
    grad.addColorStop(0.65, '#0f172a');
    grad.addColorStop(1, '#091122');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(59, 130, 246, 0.25)';
    ctx.lineWidth = 2;
    [70, 140, 210].forEach((r) => {
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.stroke();
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const ThreeStudioScene: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [mood, setMood] = useState<LightingMood>('orbital');
  const [speed, setSpeed] = useState(1);
  const [autoRotate, setAutoRotate] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);

  const moodRef = useRef<LightingMood>(mood);
  const speedRef = useRef(speed);
  const autoRotateRef = useRef(autoRotate);
  const resetCameraFnRef = useRef<(() => void) | null>(null);
  const applyMoodFnRef = useRef<((m: LightingMood) => void) | null>(null);

  moodRef.current = mood;
  speedRef.current = speed;
  autoRotateRef.current = autoRotate;

  useEffect(() => {
    applyMoodFnRef.current?.(mood);
  }, [mood]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });

    // Software WebGL guard
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(rendererStr);

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#091326');
    scene.fog = new THREE.Fog('#091326', 16, 46);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(6.5, 4.2, 8.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.2;
    controls.maxDistance = 18;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.target.set(0, 1.35, 0);
    controls.update();

    resetCameraFnRef.current = () => {
      camera.position.set(6.5, 4.2, 8.2);
      controls.target.set(0, 1.35, 0);
      controls.update();
    };

    // Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight('#cfe8ff', '#162136', 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff2d6', 2.2);
    keyLight.position.set(7, 11, 6);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 30;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#3b82f6', 1.4);
    rimLight.position.set(-7, 5, -6);
    scene.add(rimLight);

    // Procedural Textures
    const solarTex = createSolarCellTexture();
    const platformTex = createPlatformTexture();

    // Grounded Studio Pedestal
    const pedestalMat = new THREE.MeshStandardMaterial({
      map: platformTex,
      roughness: 0.55,
      metalness: 0.35,
    });
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.6, 0.45, 64), pedestalMat);
    pedestal.position.y = -0.25;
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    // Composite Multi-Part Hero Model: Deep Connect Orbital Relay Station
    const stationGroup = new THREE.Group();
    stationGroup.position.y = 1.6;
    scene.add(stationGroup);

    const hullMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.28,
      metalness: 0.85,
    });
    const darkAlloyMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.4,
      metalness: 0.75,
    });
    const accentGlowMat = new THREE.MeshStandardMaterial({
      color: '#3b82f6',
      emissive: '#4338CA',
      emissiveIntensity: 1.8,
      roughness: 0.2,
      metalness: 0.1,
    });
    const glassDomeMat = new THREE.MeshPhysicalMaterial({
      color: '#93c5fd',
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.72,
      ior: 1.45,
      thickness: 0.6,
    });
    const panelMat = new THREE.MeshStandardMaterial({
      map: solarTex,
      roughness: 0.25,
      metalness: 0.65,
    });

    // 1. Central Core Chassis
    const coreHub = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.12, 1.6, 24), hullMat);
    coreHub.castShadow = true;
    stationGroup.add(coreHub);

    // 2. Top & Bottom Collars
    const topCollar = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.09, 16, 48), darkAlloyMat);
    topCollar.rotation.x = Math.PI / 2;
    topCollar.position.y = 0.72;
    stationGroup.add(topCollar);

    const botCollar = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.1, 16, 48), darkAlloyMat);
    botCollar.rotation.x = Math.PI / 2;
    botCollar.position.y = -0.72;
    stationGroup.add(botCollar);

    // 3. Optical Glass Dome + Inner Glowing Beacon
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.82, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.55),
      glassDomeMat,
    );
    dome.position.y = 0.72;
    stationGroup.add(dome);

    const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 1), accentGlowMat);
    beacon.position.y = 1.05;
    stationGroup.add(beacon);

    // 4. Lower Communication Dish & Spire
    const lowerDish = new THREE.Mesh(
      new THREE.ConeGeometry(0.85, 0.55, 32, 1, true),
      darkAlloyMat,
    );
    lowerDish.position.y = -1.05;
    stationGroup.add(lowerDish);

    const antennaSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.08, 1.2, 12), hullMat);
    antennaSpire.position.y = -1.5;
    stationGroup.add(antennaSpire);

    // 5. Outer Counter-Rotating Telemetry Rings
    const outerRingGroup = new THREE.Group();
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.075, 20, 96), hullMat);
    ringMesh.rotation.x = Math.PI / 2;
    outerRingGroup.add(ringMesh);

    const innerGlowRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.22, 0.025, 12, 96),
      accentGlowMat,
    );
    innerGlowRing.rotation.x = Math.PI / 2;
    outerRingGroup.add(innerGlowRing);

    // 4 Solar Relay Wings mounted around ring
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2;
      const arm = new THREE.Group();
      arm.rotation.y = angle;

      const strut = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.14), darkAlloyMat);
      strut.position.x = 1.65;
      arm.add(strut);

      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.04, 0.68), panelMat);
      wing.position.x = 3.1;
      wing.rotation.x = 0.25;
      wing.castShadow = true;
      arm.add(wing);

      outerRingGroup.add(arm);
    }
    stationGroup.add(outerRingGroup);

    // 6. Tilted Gyro Ring + Orbiting Data Satellites
    const gyroRingGroup = new THREE.Group();
    gyroRingGroup.rotation.z = 0.42;
    const gyroMesh = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.045, 16, 72), darkAlloyMat);
    gyroMesh.rotation.x = Math.PI / 2;
    gyroRingGroup.add(gyroMesh);

    const satellites: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const sat = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), accentGlowMat);
      gyroRingGroup.add(sat);
      satellites.push(sat);
    }
    stationGroup.add(gyroRingGroup);

    const applyMood = (nextMood: LightingMood) => {
      if (nextMood === 'daylight') {
        scene.background = new THREE.Color('#dde7f5');
        scene.fog = new THREE.Fog('#dde7f5', 18, 52);
        keyLight.color.set('#ffffff');
        keyLight.intensity = 2.5;
        rimLight.color.set('#60a5fa');
        rimLight.intensity = 1.0;
        hemiLight.color.set('#ffffff');
        hemiLight.groundColor.set('#64748b');
        hemiLight.intensity = 1.1;
      } else if (nextMood === 'amber') {
        scene.background = new THREE.Color('#181320');
        scene.fog = new THREE.Fog('#181320', 15, 44);
        keyLight.color.set('#ffb36b');
        keyLight.intensity = 2.6;
        rimLight.color.set('#38bdf8');
        rimLight.intensity = 1.5;
        hemiLight.color.set('#fde68a');
        hemiLight.groundColor.set('#1e1b4b');
        hemiLight.intensity = 0.65;
      } else {
        scene.background = new THREE.Color('#091326');
        scene.fog = new THREE.Fog('#091326', 16, 46);
        keyLight.color.set('#fff2d6');
        keyLight.intensity = 2.2;
        rimLight.color.set('#3b82f6');
        rimLight.intensity = 1.4;
        hemiLight.color.set('#cfe8ff');
        hemiLight.groundColor.set('#162136');
        hemiLight.intensity = 0.75;
      }
    };
    applyMoodFnRef.current = applyMood;
    applyMood(moodRef.current);

    // ResizeObserver for responsive container
    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Animation loop with software GL pacing
    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let elapsed = 0;
    let lastTime = performance.now();

    const animate = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const mult = speedRef.current;
      elapsed += dt * mult;

      stationGroup.position.y = 1.6 + Math.sin(elapsed * 1.4) * 0.14;
      outerRingGroup.rotation.y += dt * 0.45 * mult;
      gyroRingGroup.rotation.y -= dt * 0.7 * mult;
      beacon.rotation.y += dt * 1.3 * mult;
      beacon.rotation.x += dt * 0.6 * mult;

      satellites.forEach((sat, idx) => {
        const theta = elapsed * 1.35 + (idx * Math.PI * 2) / 3;
        sat.position.set(Math.cos(theta) * 1.75, 0, Math.sin(theta) * 1.75);
      });

      controls.autoRotate = autoRotateRef.current;
      controls.autoRotateSpeed = 0.9 * mult;
      controls.update();

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        timerId = window.setTimeout(() => {
          rafId = requestAnimationFrame(animate);
        }, 45);
      } else {
        rafId = requestAnimationFrame(animate);
      }
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      resizeObserver.disconnect();
      controls.dispose();
      solarTex.dispose();
      platformTex.dispose();
      envTarget.dispose();
      pmrem.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m.dispose());
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full min-h-[460px] bg-[#091326] overflow-hidden select-none">
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal Top-Left Scene Label (no backdrop-filter over WebGL) */}
      <div className="absolute top-4 left-4 bg-[#111115] border border-white/15 rounded-lg px-3.5 py-2 text-white pointer-events-none">
        <p className="text-xs font-bold tracking-tight">Deep Connect Orbital Relay — 3D Studio</p>
        <p className="text-[11px] text-slate-400">Drag to orbit · Scroll to zoom · PBR RoomEnvironment</p>
      </div>

      {/* Collapsible Bottom Control Dock (solid matte surface, zero backdrop-blur) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[92%] max-w-xl bg-[#111115] border border-white/15 rounded-xl text-white shadow-xl">
        <div className="px-4 py-2 flex items-center justify-between border-b border-white/10">
          <span className="text-xs font-semibold text-slate-200">Scene Controls</span>
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="p-1 rounded hover:bg-white/10 text-slate-300 cursor-pointer"
            aria-label="Toggle controls"
          >
            {dockOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>

        {dockOpen && (
          <div className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'orbital', label: 'Orbital Navy' },
                  { id: 'daylight', label: 'Studio Day' },
                  { id: 'amber', label: 'Twilight' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setMood(preset.id)}
                  className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer ${
                    mood === preset.id
                      ? 'bg-[#4338CA] text-white'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-400">Speed</span>
              <input
                type="range"
                min={0}
                max={2.5}
                step={0.1}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="w-20 accent-[#4338CA]"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white/10 hover:bg-white/15 cursor-pointer"
              >
                {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {autoRotate ? 'Orbit On' : 'Orbit Off'}
              </button>
              <button
                type="button"
                onClick={() => resetCameraFnRef.current?.()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white/10 hover:bg-white/15 cursor-pointer"
                title="Reset Camera"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
