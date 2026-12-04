import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AssistantState } from '../types';

interface EarthCoreProps {
  state: AssistantState;
  animationsEnabled?: boolean;
  onClick?: () => void;
}

interface GeoPoint {
  name: string;
  lat: number;
  lon: number;
}

const GLOBAL_HUBS: GeoPoint[] = [
  { name: 'Assam / India', lat: 26.1, lon: 91.7 },
  { name: 'New Delhi', lat: 28.6, lon: 77.2 },
  { name: 'Mumbai', lat: 19.1, lon: 72.9 },
  { name: 'London', lat: 51.5, lon: -0.1 },
  { name: 'New York', lat: 40.7, lon: -74.0 },
  { name: 'San Francisco', lat: 37.8, lon: -122.4 },
  { name: 'Tokyo', lat: 35.7, lon: 139.7 },
  { name: 'Singapore', lat: 1.3, lon: 103.8 },
  { name: 'Dubai', lat: 25.2, lon: 55.3 },
  { name: 'Sydney', lat: -33.9, lon: 151.2 },
  { name: 'Sao Paulo', lat: -23.5, lon: -46.6 },
  { name: 'Johannesburg', lat: -26.2, lon: 28.0 },
  { name: 'Frankfurt', lat: 50.1, lon: 8.7 },
  { name: 'Seoul', lat: 37.6, lon: 127.0 },
];

const NETWORK_LINKS: Array<[number, number]> = [
  [0, 1],
  [1, 8],
  [8, 3],
  [3, 4],
  [4, 5],
  [0, 7],
  [7, 6],
  [6, 13],
  [7, 9],
  [2, 11],
  [11, 10],
  [10, 4],
  [3, 12],
  [12, 1],
  [6, 5],
];

// Simplified recognizable world landmass polygons [lon, lat] for procedural Earth texture
const CONTINENT_POLYGONS: Array<Array<[number, number]>> = [
  // North America
  [
    [-168, 65], [-160, 71], [-135, 70], [-125, 71], [-100, 70], [-82, 65], [-64, 60],
    [-55, 50], [-65, 44], [-75, 35], [-81, 25], [-88, 21], [-97, 26], [-95, 18],
    [-84, 10], [-78, 8], [-85, 11], [-93, 15], [-105, 20], [-112, 29], [-118, 34],
    [-124, 42], [-128, 52], [-145, 60], [-165, 60],
  ],
  // Greenland
  [[-55, 60], [-42, 60], [-20, 72], [-22, 81], [-50, 82], [-68, 76], [-56, 68]],
  // South America
  [
    [-79, 10], [-68, 11], [-52, 5], [-35, -6], [-38, -15], [-42, -23], [-52, -34],
    [-64, -42], [-68, -54], [-74, -52], [-73, -38], [-71, -18], [-79, -5], [-80, 2],
  ],
  // Europe
  [
    [-9, 37], [-9, 43], [-2, 44], [-5, 48], [2, 51], [8, 54], [10, 58], [5, 61],
    [16, 69], [28, 71], [32, 66], [28, 60], [22, 55], [14, 54], [24, 46], [28, 41],
    [22, 38], [15, 38], [12, 43], [3, 43], [-5, 36],
  ],
  // Africa
  [
    [-17, 15], [-15, 28], [-6, 36], [10, 37], [25, 32], [33, 31], [43, 12], [51, 11],
    [41, -2], [40, -14], [35, -26], [26, -34], [18, -35], [14, -22], [12, -6],
    [9, 4], [-5, 5], [-14, 10],
  ],
  // Madagascar
  [[44, -25], [47, -25], [50, -13], [47, -15], [44, -21]],
  // Asia + India + SE Asia
  [
    [28, 41], [36, 37], [36, 31], [44, 13], [58, 22], [62, 25], [68, 24], [73, 19],
    [77, 8], [82, 16], [89, 22], [94, 19], [99, 13], [103, 2], [106, 10], [109, 20],
    [120, 24], [122, 32], [118, 39], [128, 41], [134, 44], [141, 52], [152, 60],
    [172, 66], [178, 69], [140, 73], [105, 77], [75, 73], [58, 69], [42, 67], [34, 58],
    [36, 46],
  ],
  // Japan
  [[130, 32], [136, 34], [141, 38], [145, 44], [140, 41], [135, 36], [130, 34]],
  // Indonesia / Borneo / Sumatra
  [[96, 5], [105, -6], [114, -8], [117, 4], [108, 1], [100, 1]],
  // Australia
  [
    [114, -22], [122, -17], [131, -12], [136, -15], [142, -11], [146, -18], [153, -27],
    [150, -37], [140, -38], [131, -32], [122, -34], [115, -34], [114, -26],
  ],
  // Antarctica subtle rim
  [[-180, -73], [-120, -72], [-60, -68], [0, -71], [60, -69], [120, -68], [180, -73], [180, -88], [-180, -88]],
];

function latLonToVec3(lat: number, lon: number, radius: number, out: THREE.Vector3): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  out.set(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
  return out;
}

function generateCyberEarthTextures(): {
  albedo: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const aCtx = albedoCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = w;
  emissiveCanvas.height = h;
  const eCtx = emissiveCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;

  const toX = (lon: number) => ((lon + 180) / 360) * w;
  const toY = (lat: number) => ((90 - lat) / 180) * h;

  // Deep ocean gradient
  const oceanGrad = aCtx.createLinearGradient(0, 0, 0, h);
  oceanGrad.addColorStop(0, '#04122b');
  oceanGrad.addColorStop(0.5, '#020919');
  oceanGrad.addColorStop(1, '#04122b');
  aCtx.fillStyle = oceanGrad;
  aCtx.fillRect(0, 0, w, h);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Glossy ocean roughness (darker = shinier)
  rCtx.fillStyle = '#383838';
  rCtx.fillRect(0, 0, w, h);

  // Subtle lat/lon cyber coordinate grid on ocean
  aCtx.strokeStyle = 'rgba(14, 165, 233, 0.14)';
  aCtx.lineWidth = 0.8;
  for (let lon = -180; lon <= 180; lon += 15) {
    const x = toX(lon);
    aCtx.beginPath();
    aCtx.moveTo(x, 0);
    aCtx.lineTo(x, h);
    aCtx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = toY(lat);
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(w, y);
    aCtx.stroke();
  }

  // Draw continents with glowing cyan coastlines
  CONTINENT_POLYGONS.forEach((poly, idx) => {
    const drawPoly = (ctx: CanvasRenderingContext2D) => {
      ctx.beginPath();
      poly.forEach(([lon, lat], pIdx) => {
        const x = toX(lon);
        const y = toY(lat);
        if (pIdx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
    };

    // Albedo land fill + sharp cyan coast
    drawPoly(aCtx);
    aCtx.fillStyle = idx === CONTINENT_POLYGONS.length - 1 ? '#0c2344' : '#0b2548';
    aCtx.fill();
    aCtx.strokeStyle = '#22d3ee';
    aCtx.lineWidth = 1.6;
    aCtx.stroke();

    // Emissive coast & inner digital circuit glow
    drawPoly(eCtx);
    eCtx.fillStyle = 'rgba(6, 182, 212, 0.14)';
    eCtx.fill();
    eCtx.strokeStyle = '#38bdf8';
    eCtx.lineWidth = 1.8;
    eCtx.stroke();

    // Matte land in roughness map
    drawPoly(rCtx);
    rCtx.fillStyle = '#c8c8c8';
    rCtx.fill();
  });

  // Glowing urban node clusters around global hubs
  GLOBAL_HUBS.forEach((hub) => {
    const cx = toX(hub.lon);
    const cy = toY(hub.lat);
    const radial = eCtx.createRadialGradient(cx, cy, 0, cx, cy, 18);
    radial.addColorStop(0, 'rgba(103, 232, 249, 0.95)');
    radial.addColorStop(0.4, 'rgba(59, 130, 246, 0.45)');
    radial.addColorStop(1, 'rgba(0, 0, 0, 0)');
    eCtx.fillStyle = radial;
    eCtx.beginPath();
    eCtx.arc(cx, cy, 18, 0, Math.PI * 2);
    eCtx.fill();

    // Micro city cluster dots
    for (let k = 0; k < 12; k++) {
      const ox = cx + (Math.random() - 0.5) * 26;
      const oy = cy + (Math.random() - 0.5) * 18;
      eCtx.fillStyle = k % 3 === 0 ? '#a5f3fc' : '#38bdf8';
      eCtx.fillRect(ox, oy, 1.8, 1.8);
    }
  });

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;

  const emissive = new THREE.CanvasTexture(emissiveCanvas);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = THREE.RepeatWrapping;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;

  return { albedo, emissive, roughness };
}

// Reusable scratch vectors outside animation loop (zero GC)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _dummy = new THREE.Object3D();

export default function EarthCore({
  state,
  animationsEnabled = true,
  onClick,
}: EarthCoreProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<AssistantState>(state);
  const animEnabledRef = useRef<boolean>(animationsEnabled);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const dragVelocityRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    animEnabledRef.current = animationsEnabled;
  }, [animationsEnabled]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL cleanly from GPU renderer string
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

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 0.25, 4.15);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    // Studio environment reflection for ocean & metallic orbital rings
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Warm/cool 3-point lighting rig
    const hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x020617, 1.1);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.2);
    keyLight.position.set(4, 2.5, 4);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x06b6d4, 1.8);
    rimLight.position.set(-4, -1.5, -3);
    scene.add(rimLight);

    // Composite Hero Group (6+ distinct procedural parts)
    const globeGroup = new THREE.Group();
    globeGroup.rotation.z = 0.22; // Realistic axial tilt
    globeGroup.rotation.y = -1.7; // Frame Asia/India & Europe first
    scene.add(globeGroup);

    const earthRadius = 1.12;
    const { albedo, emissive, roughness } = generateCyberEarthTextures();
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    albedo.anisotropy = maxAniso;
    emissive.anisotropy = maxAniso;

    // 1. Primary Earth Sphere
    const earthGeo = new THREE.SphereGeometry(earthRadius, 56, 42);
    const earthMat = new THREE.MeshStandardMaterial({
      map: albedo,
      emissiveMap: emissive,
      emissive: new THREE.Color(0x22d3ee),
      emissiveIntensity: 0.95,
      roughnessMap: roughness,
      roughness: 0.85,
      metalness: 0.22,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    globeGroup.add(earthMesh);

    // 2. Outer Cyber Wireframe Lattice Shell
    const latticeGeo = new THREE.SphereGeometry(earthRadius * 1.032, 24, 18);
    const latticeMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      wireframe: true,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const latticeMesh = new THREE.Mesh(latticeGeo, latticeMat);
    globeGroup.add(latticeMesh);

    // 3. Fresnel Atmospheric Rim Glow Shader
    const atmoGeo = new THREE.SphereGeometry(earthRadius * 1.14, 48, 36);
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x22d3ee) },
        uIntensity: { value: 1.0 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vec3 viewDir = normalize(vViewPos);
          float fresnel = pow(clamp(0.74 - dot(vNormal, viewDir), 0.0, 1.0), 2.8);
          gl_FragColor = vec4(uColor, fresnel * 0.85 * uIntensity);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    globeGroup.add(atmoMesh);

    // 4. Instanced City Hub Beacons on Earth surface
    const hubGeo = new THREE.SphereGeometry(0.022, 10, 10);
    const hubMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
    const hubInstances = new THREE.InstancedMesh(hubGeo, hubMat, GLOBAL_HUBS.length);
    GLOBAL_HUBS.forEach((hub, i) => {
      latLonToVec3(hub.lat, hub.lon, earthRadius * 1.01, _vA);
      _dummy.position.copy(_vA);
      _dummy.scale.setScalar(i === 0 ? 1.45 : 1.0);
      _dummy.updateMatrix();
      hubInstances.setMatrixAt(i, _dummy.matrix);
    });
    hubInstances.instanceMatrix.needsUpdate = true;
    hubInstances.computeBoundingSphere();
    globeGroup.add(hubInstances);

    // 5. Glowing Global Network Arcs + Traveling Data Pulses
    const arcCurves: THREE.QuadraticBezierCurve3[] = [];
    const arcMeshes: THREE.Line[] = [];
    const arcGeos: THREE.BufferGeometry[] = [];
    const arcMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
    });

    NETWORK_LINKS.forEach(([fromIdx, toIdx]) => {
      const from = GLOBAL_HUBS[fromIdx];
      const to = GLOBAL_HUBS[toIdx];
      latLonToVec3(from.lat, from.lon, earthRadius * 1.01, _vA);
      latLonToVec3(to.lat, to.lon, earthRadius * 1.01, _vB);
      const dist = _vA.distanceTo(_vB);
      _vMid.addVectors(_vA, _vB).multiplyScalar(0.5).normalize().multiplyScalar(earthRadius + 0.14 + dist * 0.28);

      const curve = new THREE.QuadraticBezierCurve3(_vA.clone(), _vMid.clone(), _vB.clone());
      arcCurves.push(curve);
      const points = curve.getPoints(36);
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      arcGeos.push(geo);
      const line = new THREE.Line(geo, arcMat);
      arcMeshes.push(line);
      globeGroup.add(line);
    });

    const pulseGeo = new THREE.SphereGeometry(0.02, 8, 8);
    const pulseMat = new THREE.MeshBasicMaterial({ color: 0xa5f3fc });
    const pulseInstances = new THREE.InstancedMesh(pulseGeo, pulseMat, arcCurves.length);
    pulseInstances.frustumCulled = false;
    globeGroup.add(pulseInstances);

    // 6. Dual Inclined Cyber Orbital Rings
    const ringGeo1 = new THREE.TorusGeometry(earthRadius * 1.32, 0.008, 12, 96);
    const ringMat1 = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.2,
      metalness: 0.85,
      roughness: 0.2,
      transparent: true,
      opacity: 0.72,
    });
    const ring1 = new THREE.Mesh(ringGeo1, ringMat1);
    ring1.rotation.x = Math.PI * 0.42;
    ring1.rotation.y = 0.28;
    scene.add(ring1);

    const ringGeo2 = new THREE.TorusGeometry(earthRadius * 1.44, 0.006, 12, 96);
    const ringMat2 = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.0,
      metalness: 0.9,
      roughness: 0.18,
      transparent: true,
      opacity: 0.55,
    });
    const ring2 = new THREE.Mesh(ringGeo2, ringMat2);
    ring2.rotation.x = -Math.PI * 0.36;
    ring2.rotation.y = -0.35;
    scene.add(ring2);

    // 7. Ambient Orbital Particle Cloud
    const starCount = 160;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 1.65 + Math.random() * 1.6;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPos[i * 3 + 2] = r * Math.cos(phi);
    }
    const starsGeo = new THREE.BufferGeometry();
    starsGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starsMat = new THREE.PointsMaterial({
      color: 0x67e8f9,
      size: 0.025,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const stars = new THREE.Points(starsGeo, starsMat);
    scene.add(stars);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ResizeObserver for responsive mobile & desktop sizing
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

    // WebGL Context Loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    // Animation loop (paced via fenceSync on software WebGL)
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
        const speed =
          activeState === 'processing'
            ? 0.52
            : activeState === 'speaking'
            ? 0.36
            : activeState === 'listening'
            ? 0.28
            : 0.16;

        globeGroup.rotation.y += delta * speed + dragVelocityRef.current.x;
        globeGroup.rotation.x = THREE.MathUtils.clamp(
          globeGroup.rotation.x + dragVelocityRef.current.y,
          -0.45,
          0.45
        );
        latticeMesh.rotation.y += delta * 0.08;
        ring1.rotation.z += delta * (activeState === 'processing' ? 0.65 : 0.24);
        ring2.rotation.z -= delta * (activeState === 'speaking' ? 0.55 : 0.18);
        stars.rotation.y -= delta * 0.035;
      } else {
        globeGroup.rotation.y += dragVelocityRef.current.x;
        globeGroup.rotation.x = THREE.MathUtils.clamp(
          globeGroup.rotation.x + dragVelocityRef.current.y,
          -0.45,
          0.45
        );
      }

      // Exponentially damp manual drag velocity
      dragVelocityRef.current.x = THREE.MathUtils.damp(dragVelocityRef.current.x, 0, 6, delta);
      dragVelocityRef.current.y = THREE.MathUtils.damp(dragVelocityRef.current.y, 0, 6, delta);

      // State-reactive glow & pulse speed
      const pulseSpeed =
        activeState === 'processing' ? 0.65 : activeState === 'speaking' ? 0.52 : 0.28;
      for (let i = 0; i < arcCurves.length; i++) {
        const t = ((elapsed * pulseSpeed + i * 0.17) % 1 + 1) % 1;
        arcCurves[i].getPoint(t, _vA);
        _dummy.position.copy(_vA);
        const s = activeState === 'speaking' ? 1.35 : 1.0;
        _dummy.scale.setScalar(s);
        _dummy.updateMatrix();
        pulseInstances.setMatrixAt(i, _dummy.matrix);
      }
      pulseInstances.instanceMatrix.needsUpdate = true;

      // Update atmospheric tint & intensity subtly by state
      if (activeState === 'speaking') {
        atmoMat.uniforms.uColor.value.setHex(0x67e8f9);
        atmoMat.uniforms.uIntensity.value = 1.25 + Math.sin(elapsed * 7) * 0.2;
      } else if (activeState === 'processing') {
        atmoMat.uniforms.uColor.value.setHex(0x38bdf8);
        atmoMat.uniforms.uIntensity.value = 1.15;
      } else if (activeState === 'listening') {
        atmoMat.uniforms.uColor.value.setHex(0x22d3ee);
        atmoMat.uniforms.uIntensity.value = 1.1 + Math.sin(elapsed * 4) * 0.12;
      } else {
        atmoMat.uniforms.uColor.value.setHex(0x0ea5e9);
        atmoMat.uniforms.uIntensity.value = 0.95;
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

      earthGeo.dispose();
      earthMat.dispose();
      albedo.dispose();
      emissive.dispose();
      roughness.dispose();
      latticeGeo.dispose();
      latticeMat.dispose();
      atmoGeo.dispose();
      atmoMat.dispose();
      hubGeo.dispose();
      hubMat.dispose();
      arcGeos.forEach((g) => g.dispose());
      arcMat.dispose();
      pulseGeo.dispose();
      pulseMat.dispose();
      ringGeo1.dispose();
      ringMat1.dispose();
      ringGeo2.dispose();
      ringMat2.dispose();
      starsGeo.dispose();
      starsMat.dispose();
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
    if (!isDraggingRef.current) return;
    const dx = e.clientX - lastPointerRef.current.x;
    const dy = e.clientY - lastPointerRef.current.y;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    dragVelocityRef.current.x = dx * 0.004;
    dragVelocityRef.current.y = dy * 0.003;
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
      {/* Interactive 3D WebGL Globe Stage */}
      <div
        role="button"
        tabIndex={0}
        aria-label="laila AI 3D Earth Core - Drag to spin or click to toggle voice link"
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
        }}
        className="relative w-[310px] h-[310px] sm:w-[350px] sm:h-[350px] md:w-[390px] md:h-[390px] cursor-grab active:cursor-grabbing touch-none focus-visible:outline-2 focus-visible:outline-cyan-400 rounded-full"
      >
        {/* Dedicated empty WebGL mount container */}
        <div ref={mountRef} className="w-full h-full" />

        {/* Semantic Center Overlay (no backdrop-blur over WebGL) */}
        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center text-center px-4">
          <span
            className="text-3xl sm:text-4xl font-sans font-bold tracking-[0.34em] text-white ml-[0.34em]"
            style={{
              textShadow:
                '0 0 18px rgba(34, 211, 238, 0.9), 0 0 36px rgba(37, 99, 235, 0.65)',
            }}
          >
            laila
          </span>
          <span className="mt-1.5 text-[10px] sm:text-[11px] font-mono tracking-[0.28em] text-cyan-300/90 uppercase">
            CONNECTING WORLD...
          </span>
        </div>
      </div>

      {/* Core Readout Below Globe */}
      <div className="font-mono flex flex-col items-center gap-1 -mt-2">
        <div className="text-xs tracking-[0.24em] text-cyan-300 uppercase font-bold">
          CORE_STATE // {stateDisplay}
        </div>
        <div className="text-[10px] text-sky-300/55 tracking-[0.2em] uppercase">
          CREATED BY majnu · GLOBAL NETWORK // ONLINE
        </div>
      </div>
    </div>
  );
}
