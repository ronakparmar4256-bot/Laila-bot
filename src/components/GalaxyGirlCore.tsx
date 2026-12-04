import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AssistantState } from '../types';
import galaxyGirlImg from '../assets/images/laila_cosmic_muse_1796042559674.jpg';

interface GalaxyGirlCoreProps {
  state: AssistantState;
  animationsEnabled?: boolean;
  onClick?: () => void;
}

function createHudRingTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Outer precision star-dial ticks
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2;
    const isMajor = i % 6 === 0;
    const rIn = isMajor ? 228 : 236;
    const rOut = 247;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * rIn, cy + Math.sin(angle) * rIn);
    ctx.lineTo(cx + Math.cos(angle) * rOut, cy + Math.sin(angle) * rOut);
    ctx.strokeStyle = isMajor ? 'rgba(125, 211, 252, 0.95)' : 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = isMajor ? 2.4 : 1.1;
    ctx.stroke();
  }

  // Glowing orbital HUD arcs
  const arcSegments = [
    [0.15, 1.3],
    [1.75, 2.85],
    [3.3, 4.45],
    [4.9, 6.0],
  ];
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
  arcSegments.forEach(([start, end]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 210, start, end);
    ctx.stroke();
  });

  // Fine inner celestial ring
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(99, 102, 241, 0.6)';
  ctx.beginPath();
  ctx.arc(cx, cy, 190, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default function GalaxyGirlCore({
  state,
  animationsEnabled = true,
  onClick,
}: GalaxyGirlCoreProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<AssistantState>(state);
  const animEnabledRef = useRef<boolean>(animationsEnabled);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const dragOffsetRef = useRef<{ yaw: number; pitch: number }>({ yaw: 0, pitch: 0 });
  const targetLookRef = useRef<{ yaw: number; pitch: number }>({ yaw: 0, pitch: 0 });
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [webglReady, setWebglReady] = useState<boolean>(true);
  const [imgFailed, setImgFailed] = useState<boolean>(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    animEnabledRef.current = animationsEnabled;
  }, [animationsEnabled]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param) || '');
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = container.clientWidth || 360;
    const height = container.clientHeight || 360;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglReady(false);
      return;
    }

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 0.08, 4.35);
    camera.lookAt(0, 0, 0);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Cosmic lighting for orbital holographic rings
    const hemiLight = new THREE.HemisphereLight(0x67e8f9, 0x020617, 1.0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.0);
    keyLight.position.set(3, 3.5, 4);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 2.0);
    rimLight.position.set(-3.5, -1, -3);
    scene.add(rimLight);

    const disposableGeos: THREE.BufferGeometry[] = [];
    const disposableMats: THREE.Material[] = [];
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposableGeos.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      disposableMats.push(m);
      return m;
    };

    // --- 1. HOLOGRAPHIC AI GALAXY GIRL CENTER CORE ---
    const heroGroup = new THREE.Group();
    scene.add(heroGroup);

    const texLoader = new THREE.TextureLoader();
    const portraitTex = texLoader.load(galaxyGirlImg);
    portraitTex.colorSpace = THREE.SRGBColorSpace;
    portraitTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    // Custom soft circular radial fade shader so the cosmos edge blends effortlessly into 3D space
    const portraitGeo = trackGeo(new THREE.CircleGeometry(1.16, 64));
    const portraitMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: portraitTex },
          uPulse: { value: 1.0 },
          uTint: { value: new THREE.Color(0x67e8f9) },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D uMap;
          uniform float uPulse;
          uniform vec3 uTint;
          varying vec2 vUv;
          void main() {
            vec4 tex = texture2D(uMap, vUv);
            float dist = distance(vUv, vec2(0.5, 0.5)) * 2.0;
            float edgeFade = 1.0 - smoothstep(0.66, 0.97, dist);
            float rimGlow = smoothstep(0.62, 0.86, dist) * (1.0 - smoothstep(0.86, 1.0, dist));
            vec3 color = tex.rgb * (0.98 + 0.08 * uPulse) + uTint * rimGlow * 0.42 * uPulse;
            gl_FragColor = vec4(color, edgeFade);
          }
        `,
        transparent: true,
        depthWrite: false,
      })
    );
    const portraitDisc = new THREE.Mesh(portraitGeo, portraitMat);
    portraitDisc.position.z = 0.02;
    heroGroup.add(portraitDisc);

    // Subtle cosmic aura behind the AI Galaxy Girl
    const auraGeo = trackGeo(new THREE.CircleGeometry(1.36, 64));
    const auraMat = trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uColorA: { value: new THREE.Color(0x22d3ee) },
          uColorB: { value: new THREE.Color(0x2563eb) },
          uIntensity: { value: 1.0 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          uniform float uIntensity;
          varying vec2 vUv;
          void main() {
            float d = distance(vUv, vec2(0.5)) * 2.0;
            float ring = exp(-pow((d - 0.82) * 5.2, 2.0));
            vec3 col = mix(uColorB, uColorA, ring);
            gl_FragColor = vec4(col, ring * 0.55 * uIntensity);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const auraDisc = new THREE.Mesh(auraGeo, auraMat);
    auraDisc.position.z = -0.05;
    heroGroup.add(auraDisc);

    // --- 2. 3D SWIRLING SPIRAL GALAXY ARMS AROUND HER ---
    const galaxyGroup = new THREE.Group();
    galaxyGroup.rotation.x = 0.34;
    galaxyGroup.rotation.z = -0.14;
    scene.add(galaxyGroup);

    const starCount = 720;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const colorCyan = new THREE.Color(0x22d3ee);
    const colorBlue = new THREE.Color(0x3b82f6);
    const colorViolet = new THREE.Color(0x818cf8);
    const colorWhite = new THREE.Color(0xe0f2fe);
    const mixedColor = new THREE.Color();

    const branches = 3;
    for (let i = 0; i < starCount; i++) {
      const i3 = i * 3;
      const radius = 0.95 + Math.pow(Math.random(), 0.85) * 1.45;
      const branchAngle = ((i % branches) / branches) * Math.PI * 2;
      const spinAngle = radius * 1.95;

      const scatter = 0.14 * (radius * 0.55);
      const rx = (Math.random() - 0.5) * scatter;
      const ry = (Math.random() - 0.5) * (scatter * 0.45);
      const rz = (Math.random() - 0.5) * scatter;

      positions[i3] = Math.cos(branchAngle + spinAngle) * radius + rx;
      positions[i3 + 1] = ry;
      positions[i3 + 2] = Math.sin(branchAngle + spinAngle) * radius + rz - 0.25;

      const t = (radius - 0.95) / 1.45;
      if (i % 9 === 0) {
        mixedColor.copy(colorWhite);
      } else if (t < 0.45) {
        mixedColor.copy(colorCyan).lerp(colorBlue, t / 0.45);
      } else {
        mixedColor.copy(colorBlue).lerp(colorViolet, (t - 0.45) / 0.55);
      }

      colors[i3] = mixedColor.r;
      colors[i3 + 1] = mixedColor.g;
      colors[i3 + 2] = mixedColor.b;
    }

    const galaxyGeo = trackGeo(new THREE.BufferGeometry());
    galaxyGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    galaxyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const galaxyMat = trackMat(
      new THREE.PointsMaterial({
        size: 0.032,
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const spiralGalaxy = new THREE.Points(galaxyGeo, galaxyMat);
    galaxyGroup.add(spiralGalaxy);

    // Ambient distant starfield
    const bgStarCount = 180;
    const bgPos = new Float32Array(bgStarCount * 3);
    for (let i = 0; i < bgStarCount; i++) {
      const r = 1.65 + Math.random() * 1.5;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      bgPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      bgPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      bgPos[i * 3 + 2] = r * Math.cos(phi) - 0.4;
    }
    const bgStarsGeo = trackGeo(new THREE.BufferGeometry());
    bgStarsGeo.setAttribute('position', new THREE.BufferAttribute(bgPos, 3));
    const bgStarsMat = trackMat(
      new THREE.PointsMaterial({
        color: 0xa5f3fc,
        size: 0.024,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const bgStars = new THREE.Points(bgStarsGeo, bgStarsMat);
    scene.add(bgStars);

    // --- 3. CIRCULAR HOLOGRAPHIC HUD RINGS AROUND THE GALAXY GIRL ---
    const hudRingTex = createHudRingTexture();
    const hudPlaneGeo = trackGeo(new THREE.PlaneGeometry(2.92, 2.92));
    const hudPlaneMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: hudRingTex,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const hudDisc = new THREE.Mesh(hudPlaneGeo, hudPlaneMat);
    hudDisc.position.z = -0.12;
    heroGroup.add(hudDisc);

    const gyroMat1 = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.45,
        metalness: 0.85,
        roughness: 0.2,
        transparent: true,
        opacity: 0.72,
      })
    );
    const gyroRing1 = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.42, 0.009, 12, 96)),
      gyroMat1
    );
    gyroRing1.rotation.x = Math.PI * 0.44;
    gyroRing1.rotation.y = 0.22;
    scene.add(gyroRing1);

    const gyroMat2 = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        emissive: 0x6366f1,
        emissiveIntensity: 1.3,
        metalness: 0.9,
        roughness: 0.18,
        transparent: true,
        opacity: 0.56,
      })
    );
    const gyroRing2 = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.56, 0.007, 12, 96)),
      gyroMat2
    );
    gyroRing2.rotation.x = -Math.PI * 0.38;
    gyroRing2.rotation.y = -0.26;
    scene.add(gyroRing2);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 360;
      const nh = container.clientHeight || 360;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglReady(false);
    };
    const onContextRestored = () => {
      setWebglReady(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } catch {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const delta = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const activeState = stateRef.current;
      const animOn = animEnabledRef.current;

      if (animOn) {
        elapsed += delta;

        // Gentle celestial levitation
        const bobAmp = activeState === 'speaking' ? 0.04 : 0.025;
        heroGroup.position.y = Math.sin(elapsed * 1.9) * bobAmp;

        // Swirling spiral galaxy rotation
        const galaxySpeed =
          activeState === 'processing'
            ? 0.62
            : activeState === 'speaking'
            ? 0.44
            : activeState === 'listening'
            ? 0.34
            : 0.2;
        spiralGalaxy.rotation.y += delta * galaxySpeed;
        bgStars.rotation.y -= delta * 0.04;

        // Circular HUD & orbital gyro ring rotation
        hudDisc.rotation.z -= delta * (activeState === 'processing' ? 0.48 : 0.16);
        gyroRing1.rotation.z += delta * (activeState === 'speaking' ? 0.65 : 0.24);
        gyroRing2.rotation.z -= delta * (activeState === 'processing' ? 0.72 : 0.19);
      }

      // Smooth pointer look + drag parallax
      heroGroup.rotation.y = THREE.MathUtils.damp(
        heroGroup.rotation.y,
        dragOffsetRef.current.yaw + targetLookRef.current.yaw * 0.35,
        6,
        delta
      );
      heroGroup.rotation.x = THREE.MathUtils.damp(
        heroGroup.rotation.x,
        dragOffsetRef.current.pitch + targetLookRef.current.pitch * 0.25,
        6,
        delta
      );
      galaxyGroup.rotation.y = THREE.MathUtils.damp(
        galaxyGroup.rotation.y,
        dragOffsetRef.current.yaw * 0.65,
        5,
        delta
      );

      // State-reactive holographic energy pulse
      if (activeState === 'speaking') {
        const pulse = 1.18 + Math.sin(elapsed * 12) * 0.22;
        portraitMat.uniforms.uPulse.value = pulse;
        auraMat.uniforms.uIntensity.value = 1.35 + Math.sin(elapsed * 10) * 0.25;
        gyroMat1.emissiveIntensity = 1.9;
      } else if (activeState === 'processing') {
        portraitMat.uniforms.uPulse.value = 1.15 + Math.sin(elapsed * 7) * 0.15;
        auraMat.uniforms.uIntensity.value = 1.3;
        gyroMat1.emissiveIntensity = 1.75;
      } else if (activeState === 'listening') {
        portraitMat.uniforms.uPulse.value = 1.12;
        auraMat.uniforms.uIntensity.value = 1.2 + Math.sin(elapsed * 4) * 0.14;
        gyroMat1.emissiveIntensity = 1.6;
      } else {
        portraitMat.uniforms.uPulse.value = 1.0 + Math.sin(elapsed * 2) * 0.05;
        auraMat.uniforms.uIntensity.value = 0.95;
        gyroMat1.emissiveIntensity = 1.35;
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      renderer.render(scene, camera);
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      portraitTex.dispose();
      hudRingTex.dispose();
      envTarget.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = true;
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    targetLookRef.current = {
      yaw: THREE.MathUtils.clamp(nx * 0.35, -0.35, 0.35),
      pitch: THREE.MathUtils.clamp(ny * 0.22, -0.22, 0.22),
    };

    if (!isDraggingRef.current) return;
    const dx = e.clientX - lastPointerRef.current.x;
    const dy = e.clientY - lastPointerRef.current.y;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    dragOffsetRef.current.yaw = THREE.MathUtils.clamp(
      dragOffsetRef.current.yaw + dx * 0.007,
      -0.65,
      0.65
    );
    dragOffsetRef.current.pitch = THREE.MathUtils.clamp(
      dragOffsetRef.current.pitch + dy * 0.004,
      -0.25,
      0.25
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerDownPosRef.current;
    isDraggingRef.current = false;
    pointerDownPosRef.current = null;
    if (start) {
      const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (moved < 8 && onClick) {
        onClick();
      }
    }
  };

  const stateDisplay =
    state === 'idle'
      ? 'ONLINE'
      : state === 'listening'
      ? 'LISTENING'
      : state === 'processing'
      ? 'COMPUTING'
      : 'SPEAKING';

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      {/* Top Semantic Brand Title (unobstructed above portrait) */}
      <div className="pointer-events-none flex flex-col items-center text-center mb-1">
        <span
          className="text-xl sm:text-2xl font-sans font-bold tracking-[0.36em] text-white ml-[0.36em]"
          style={{
            textShadow:
              '0 0 16px rgba(34, 211, 238, 0.95), 0 0 32px rgba(37, 99, 235, 0.75)',
          }}
        >
          laila AI
        </span>
      </div>

      {/* Interactive 3D Galaxy AI Girl Stage */}
      <div
        role="button"
        tabIndex={0}
        aria-label="laila AI Cosmic Galaxy Core - Drag to tilt or click to toggle voice link"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick?.();
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          isDraggingRef.current = false;
          pointerDownPosRef.current = null;
          targetLookRef.current = { yaw: 0, pitch: 0 };
        }}
        className="relative w-[300px] h-[300px] sm:w-[340px] sm:h-[340px] md:w-[375px] md:h-[375px] cursor-grab active:cursor-grabbing touch-none focus-visible:outline-2 focus-visible:outline-cyan-400 rounded-full"
      >
        {/* WebGL Mount Container */}
        <div ref={mountRef} className="w-full h-full" />

        {/* Fallback Portrait Layer if WebGL fails */}
        {!webglReady && !imgFailed && (
          <div className="absolute inset-4 rounded-full overflow-hidden border border-cyan-400/40 shadow-[0_0_35px_rgba(34,211,238,0.35)]">
            <img
              src={galaxyGirlImg}
              alt="laila AI Galaxy Core"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          </div>
        )}
      </div>

      {/* Core Readout Below Galaxy */}
      <div className="font-mono flex flex-col items-center gap-1 mt-1">
        <div className="text-[11px] tracking-[0.28em] text-cyan-200 uppercase font-semibold">
          EVOLVE TOGETHER.
        </div>
        <div className="text-xs tracking-[0.24em] text-cyan-300 uppercase font-bold">
          AI CORE // {stateDisplay}
        </div>
        <div className="text-[10px] text-sky-300/60 tracking-[0.2em] uppercase">
          CREATED BY MAJNU
        </div>
      </div>
    </div>
  );
}
