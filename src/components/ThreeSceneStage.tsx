import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import type { TikoGesture } from './TikoAvatar';

export type ThreeSceneMode = 'classroom' | 'solar_system' | 'fractions_3d';

interface ThreeSceneStageProps {
  initialMode?: ThreeSceneMode;
  isSpeaking?: boolean;
  isWalking?: boolean;
  gesture?: TikoGesture;
  whiteboardTitle?: string;
  whiteboardLines?: string[];
  heightClass?: string;
}

const _tmpVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function drawGlassBoardTexture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  title: string,
  lines: string[],
  revealRatio: number
) {
  ctx.clearRect(0, 0, w, h);

  // Subtle translucent glass tint & specular diagonal sheen
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, 'rgba(15, 23, 42, 0.34)');
  bgGrad.addColorStop(0.5, 'rgba(30, 58, 138, 0.20)');
  bgGrad.addColorStop(1, 'rgba(14, 116, 144, 0.28)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w * 0.42, 0);
  ctx.lineTo(w * 0.16, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Holographic glass border + corner brackets
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  // Glowing knowledge ring + hexagon node diagram on the right side (matching futuristic glass board)
  const cx = w * 0.78;
  const cy = h * 0.56;
  ctx.save();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.88)';
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, 96, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Hexagonal node cluster connected with glowing data lines
  const nodes = [
    [cx - 145, cy - 62],
    [cx - 155, cy + 48],
    [cx + 115, cy - 52],
    [cx + 110, cy + 58],
  ];
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
  ctx.lineWidth = 1.6;
  for (const [nx, ny] of nodes) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(nx, ny);
    ctx.stroke();

    ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.9)';
    ctx.beginPath();
    for (let s = 0; s < 6; s++) {
      const ang = (s * Math.PI) / 3;
      const hx = nx + Math.cos(ang) * 20;
      const hy = ny + Math.sin(ang) * 20;
      if (s === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Central luminous neural core
  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ZUVORA', cx, cy - 4);
  ctx.font = '14px sans-serif';
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText('AI GLASS LAB', cx, cy + 18);
  ctx.restore();

  // Luminous handwritten-style glass notes on the left half
  ctx.save();
  ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#7dd3fc';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(title.slice(0, 34), 34, 60);

  // Underline stroke drawn across
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(34, 74);
  ctx.lineTo(34 + Math.min(360, title.length * 14) * revealRatio, 74);
  ctx.stroke();

  const fallbackLines = [
    '01. Fractions: a / b = Part / Whole',
    '02. Orbit Gravity: F = G(m₁·m₂)/r²',
    '03. Interactive Bilingual Notes',
  ];
  const activeLines = lines.length > 0 ? lines.slice(0, 4) : fallbackLines;
  const maxWidth = w * 0.52;

  ctx.font = '21px sans-serif';
  ctx.fillStyle = '#f8fafc';
  let y = 122;
  activeLines.forEach((rawLine, idx) => {
    const lineThreshold = idx / activeLines.length;
    if (revealRatio < lineThreshold) return;
    const localRatio = Math.min(1, (revealRatio - lineThreshold) * activeLines.length);
    const trimmed = rawLine.length > 48 ? `${rawLine.slice(0, 46)}…` : rawLine;
    const visibleChars = Math.max(1, Math.floor(trimmed.length * localRatio));
    const shown = trimmed.slice(0, visibleChars);
    ctx.fillText(shown, 34, y, maxWidth);
    y += 52;
  });
  ctx.restore();
}

export function ThreeSceneStage({
  initialMode = 'classroom',
  isSpeaking = false,
  isWalking = false,
  gesture = 'explaining',
  whiteboardTitle = 'ZUVORA Glass Board',
  whiteboardLines = [],
  heightClass = 'h-[440px]',
}: ThreeSceneStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [sceneMode, setSceneMode] = useState<ThreeSceneMode>(initialMode);
  const [dockOpen, setDockOpen] = useState(true);
  const [fractionParts, setFractionParts] = useState(4);
  const [selectedSlices, setSelectedSlices] = useState(3);
  const [orbitSpeed, setOrbitSpeed] = useState(1);
  const [selectedPlanet, setSelectedPlanet] = useState('Click any planet in 3D to inspect');
  const [webglError, setWebglError] = useState(false);

  const liveStateRef = useRef({
    sceneMode,
    isSpeaking,
    isWalking,
    gesture,
    fractionParts,
    selectedSlices,
    orbitSpeed,
    whiteboardTitle,
    whiteboardLines,
  });
  liveStateRef.current = {
    sceneMode,
    isSpeaking,
    isWalking,
    gesture,
    fractionParts,
    selectedSlices,
    orbitSpeed,
    whiteboardTitle,
    whiteboardLines,
  };

  const resetCamRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 440);
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1220);
    scene.fog = new THREE.FogExp2(0x0b1220, 0.02);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || 800) / (container.clientHeight || 440),
      0.1,
      160
    );
    camera.position.set(0.2, 2.5, 7.6);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.5;
    controls.maxDistance = 24;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.target.set(0.25, 1.3, 0);

    // Architectural studio lighting matching bright glass classroom
    const hemi = new THREE.HemisphereLight(0xcffafe, 0x1e293b, 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.85);
    keyLight.position.set(5, 8, 6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 6;
    keyLight.shadow.camera.bottom = -6;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const glassGlowLight = new THREE.DirectionalLight(0x38bdf8, 1.25);
    glassGlowLight.position.set(-4, 3.5, 4);
    scene.add(glassGlowLight);

    // ==========================================
    // GROUP 1: 3D TEACHER + TRANSLUCENT HOLOGRAPHIC GLASS BOARD
    // ==========================================
    const classroomGroup = new THREE.Group();
    scene.add(classroomGroup);

    // Architectural studio floor + glass reflection ring
    const stageFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 5.8, 0.25, 48),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.28 })
    );
    stageFloor.position.y = -0.125;
    stageFloor.receiveShadow = true;
    classroomGroup.add(stageFloor);

    const stageRing = new THREE.Mesh(
      new THREE.TorusGeometry(5.35, 0.04, 12, 64),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.75,
        roughness: 0.2,
        metalness: 0.7,
      })
    );
    stageRing.rotation.x = Math.PI / 2;
    stageRing.position.y = 0.02;
    classroomGroup.add(stageRing);

    // Subtle classroom backdrop pillars visible *through* the translucent glass board
    const backWallPillarMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.65,
      metalness: 0.2,
    });
    for (let px = -3.6; px <= 3.6; px += 1.8) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.6, 0.18), backWallPillarMat);
      pillar.position.set(px, 1.8, -2.5);
      classroomGroup.add(pillar);
    }

    // Translucent Holographic Glass Board positioned slightly in front of teacher's writing arc
    const glassBoardGroup = new THREE.Group();
    glassBoardGroup.position.set(1.15, 1.58, 0.25);
    glassBoardGroup.rotation.y = -0.14;

    const glassFrameMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.65,
      metalness: 0.6,
      roughness: 0.2,
    });

    // Sleek minimal glass edge rails (top, bottom, left, right)
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.045, 0.055), glassFrameMat);
    topRail.position.y = 1.15;
    const bottomRail = topRail.clone();
    bottomRail.position.y = -1.15;
    const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 2.34, 0.055), glassFrameMat);
    leftRail.position.x = -1.91;
    const rightRail = leftRail.clone();
    rightRail.position.x = 1.91;
    glassBoardGroup.add(topRail, bottomRail, leftRail, rightRail);

    // Clear Frosted Glass Pane (translucent!)
    const glassPane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.78, 2.26),
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.16,
        roughness: 0.12,
        metalness: 0.25,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    glassBoardGroup.add(glassPane);

    // Glowing Canvas Writing Overlay on the Glass Surface
    const boardCanvas = document.createElement('canvas');
    boardCanvas.width = 768;
    boardCanvas.height = 460;
    const bCtx = boardCanvas.getContext('2d')!;
    drawGlassBoardTexture(bCtx, 768, 460, whiteboardTitle, whiteboardLines, 1);

    const boardTex = new THREE.CanvasTexture(boardCanvas);
    boardTex.colorSpace = THREE.SRGBColorSpace;
    boardTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const glassWritingOverlay = new THREE.Mesh(
      new THREE.PlaneGeometry(3.74, 2.22),
      new THREE.MeshBasicMaterial({
        map: boardTex,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    glassWritingOverlay.position.z = 0.025;
    glassBoardGroup.add(glassWritingOverlay);

    // Glass floor mounts
    const mountMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 });
    const mountL = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.45, 16), mountMat);
    mountL.position.set(-1.55, -1.35, 0);
    const mountR = mountL.clone();
    mountR.position.set(1.55, -1.35, 0);
    glassBoardGroup.add(mountL, mountR);
    classroomGroup.add(glassBoardGroup);

    // ==========================================
    // 3D TEACHER CHARACTER (Smart Dark Blazer + White Shirt + Notes in Left Hand + Stylus Writing on Glass)
    // ==========================================
    const tikoGroup = new THREE.Group();
    tikoGroup.position.set(-1.32, 0, -0.15);
    tikoGroup.rotation.y = 0.34;

    const suitMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.14 });
    const trouserMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65, metalness: 0.08 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xdf9f74, roughness: 0.52, metalness: 0.02 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32, metalness: 0.04 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.8, metalness: 0.05 });

    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.18, 0.86, 0);
    const legGeo = new THREE.CapsuleGeometry(0.105, 0.56, 8, 16);
    const leftLeg = new THREE.Mesh(legGeo, trouserMat);
    leftLeg.position.y = -0.38;
    leftLeg.castShadow = true;
    leftLegPivot.add(leftLeg);
    tikoGroup.add(leftLegPivot);

    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.18, 0.86, 0);
    const rightLeg = new THREE.Mesh(legGeo, trouserMat);
    rightLeg.position.y = -0.38;
    rightLeg.castShadow = true;
    rightLegPivot.add(rightLeg);
    tikoGroup.add(rightLegPivot);

    // Tailored dark blazer torso + crisp white collared shirt V-front
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.27, 0.86, 24), suitMat);
    torso.position.y = 1.33;
    torso.castShadow = true;
    tikoGroup.add(torso);

    const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.64, 0.08), shirtMat);
    shirtFront.position.set(0, 1.38, 0.25);
    tikoGroup.add(shirtFront);

    const collarL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.09), shirtMat);
    collarL.position.set(-0.08, 1.72, 0.25);
    collarL.rotation.z = -0.35;
    const collarR = collarL.clone();
    collarR.position.x = 0.08;
    collarR.rotation.z = 0.35;
    tikoGroup.add(collarL, collarR);

    // Left Arm: Forearm raised slightly holding crisp white Lesson Notes Sheet
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.39, 1.66, 0.02);
    const armGeo = new THREE.CapsuleGeometry(0.085, 0.44, 8, 14);
    const leftArm = new THREE.Mesh(armGeo, suitMat);
    leftArm.position.set(0.04, -0.22, 0.14);
    leftArm.rotation.x = -0.95;
    leftArm.castShadow = true;
    leftArmPivot.add(leftArm);

    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 14), skinMat);
    leftHand.position.set(0.08, -0.32, 0.42);
    leftArmPivot.add(leftHand);

    // Crisp white lesson note sheet held in left hand
    const notesSheet = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.42, 0.014),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
    );
    notesSheet.position.set(0.14, -0.22, 0.46);
    notesSheet.rotation.set(-0.45, 0.35, -0.22);
    notesSheet.castShadow = true;
    leftArmPivot.add(notesSheet);
    tikoGroup.add(leftArmPivot);

    // Right Arm: Raised toward the glass board gripping a glowing Cyan Stylus Pen
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.39, 1.66, 0.04);
    const rightUpperArm = new THREE.Mesh(armGeo, suitMat);
    rightUpperArm.position.set(0.08, -0.1, 0.22);
    rightUpperArm.rotation.set(-1.32, 0.15, 0.22);
    rightUpperArm.castShadow = true;
    rightArmPivot.add(rightUpperArm);

    const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 14), skinMat);
    rightHand.position.set(0.18, 0.03, 0.48);
    rightArmPivot.add(rightHand);

    // Sleek dark stylus barrel + glowing cyan optical nib
    const stylusGroup = new THREE.Group();
    stylusGroup.position.set(0.22, 0.07, 0.56);
    stylusGroup.rotation.set(1.15, 0.1, -0.35);
    const stylusBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.02, 0.3, 12),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.2 })
    );
    stylusGroup.add(stylusBody);

    const stylusTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.022, 0.06, 12),
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x38bdf8,
        emissiveIntensity: 2.2,
      })
    );
    stylusTip.position.y = 0.17;
    stylusGroup.add(stylusTip);
    rightArmPivot.add(stylusGroup);
    tikoGroup.add(rightArmPivot);

    // Head + Hair + Eyes + Mouth
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 2.02, 0);
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.285, 28, 24), skinMat);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.54),
      hairMat
    );
    hairCap.rotation.x = -0.22;
    hairCap.position.y = 0.03;
    headGroup.add(hairCap);

    const eyeGeo = new THREE.SphereGeometry(0.035, 12, 12);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15 });
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.098, 0.03, 0.258);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.098;
    headGroup.add(eyeL, eyeR);

    const mouthMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.024, 0.068, 4, 8),
      new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.4 })
    );
    mouthMesh.rotation.z = Math.PI / 2;
    mouthMesh.position.set(0, -0.098, 0.262);
    headGroup.add(mouthMesh);

    tikoGroup.add(headGroup);
    classroomGroup.add(tikoGroup);

    // ==========================================
    // GROUP 2: 3D SOLAR SYSTEM EXPLORER
    // ==========================================
    const solarGroup = new THREE.Group();
    solarGroup.visible = false;
    scene.add(solarGroup);

    const sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 32, 32),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.6,
        roughness: 0.3,
      })
    );
    solarGroup.add(sunMesh);

    const planetDefs = [
      { name: 'Mercury · Closest rocky planet (88-day orbit)', r: 0.15, dist: 1.7, speed: 1.8, color: 0x94a3b8 },
      { name: 'Venus · Thick CO₂ atmosphere, hottest planet', r: 0.22, dist: 2.35, speed: 1.35, color: 0xf59e0b },
      { name: 'Earth · Our home planet with liquid water & 1 moon', r: 0.25, dist: 3.1, speed: 1.0, color: 0x2563eb },
      { name: 'Mars · The Red Planet with iron-oxide dust', r: 0.19, dist: 3.9, speed: 0.78, color: 0xdc2626 },
      { name: 'Jupiter · Largest gas giant with Great Red Spot', r: 0.48, dist: 5.2, speed: 0.48, color: 0xd97706 },
      { name: 'Saturn · Gas giant famous for icy ring system', r: 0.41, dist: 6.7, speed: 0.35, color: 0xeab308, ring: true },
      { name: 'Uranus · Tilted ice giant spinning on its side', r: 0.3, dist: 8.1, speed: 0.24, color: 0x38bdf8 },
      { name: 'Neptune · Deep azure ice giant with supersonic winds', r: 0.29, dist: 9.4, speed: 0.18, color: 0x4f46e5 },
    ];

    const planetMeshes: Array<{ mesh: THREE.Mesh; dist: number; speed: number; angle: number }> = [];
    const clickablePlanets: THREE.Object3D[] = [];

    planetDefs.forEach((pd, idx) => {
      const orbitRing = new THREE.Mesh(
        new THREE.RingGeometry(pd.dist - 0.018, pd.dist + 0.018, 96),
        new THREE.MeshBasicMaterial({ color: 0x334155, side: THREE.DoubleSide })
      );
      orbitRing.rotation.x = Math.PI / 2;
      solarGroup.add(orbitRing);

      const pMesh = new THREE.Mesh(
        new THREE.SphereGeometry(pd.r, 24, 24),
        new THREE.MeshStandardMaterial({ color: pd.color, roughness: 0.5, metalness: 0.12 })
      );
      pMesh.userData.planetName = pd.name;
      if (pd.ring) {
        const satRing = new THREE.Mesh(
          new THREE.RingGeometry(pd.r * 1.35, pd.r * 2.1, 48),
          new THREE.MeshStandardMaterial({
            color: 0xfde68a,
            side: THREE.DoubleSide,
            roughness: 0.6,
            transparent: true,
            opacity: 0.8,
          })
        );
        satRing.rotation.x = Math.PI * 0.4;
        pMesh.add(satRing);
      }
      solarGroup.add(pMesh);
      planetMeshes.push({ mesh: pMesh, dist: pd.dist, speed: pd.speed, angle: idx * 0.9 });
      clickablePlanets.push(pMesh);
    });

    // InstancedMesh Asteroid Belt (220 rocks)
    const asteroidGeo = new THREE.DodecahedronGeometry(0.055, 0);
    const asteroidMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
    const asteroidBelt = new THREE.InstancedMesh(asteroidGeo, asteroidMat, 220);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 220; i++) {
      const ang = (i / 220) * Math.PI * 2;
      const rad = 4.45 + Math.sin(i * 17.3) * 0.25;
      dummy.position.set(Math.cos(ang) * rad, Math.cos(i * 9.1) * 0.14, Math.sin(ang) * rad);
      dummy.rotation.set(i, i * 0.5, 0);
      const sc = 0.7 + (i % 5) * 0.15;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      asteroidBelt.setMatrixAt(i, dummy.matrix);
    }
    asteroidBelt.computeBoundingSphere();
    solarGroup.add(asteroidBelt);

    // ==========================================
    // GROUP 3: 3D FRACTIONS & GEOMETRY LAB
    // ==========================================
    const fractionsGroup = new THREE.Group();
    fractionsGroup.visible = false;
    scene.add(fractionsGroup);

    const fracBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.7, 0.2, 48),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.2 })
    );
    fracBase.position.y = -0.1;
    fractionsGroup.add(fracBase);

    const sliceHolder = new THREE.Group();
    sliceHolder.position.y = 0.25;
    fractionsGroup.add(sliceHolder);

    let lastBuiltParts = -1;
    let lastBuiltSelected = -1;
    const slicePivots: Array<{ mesh: THREE.Mesh; dirAngle: number; active: boolean; dist: number }> = [];

    function rebuildFractionSlices(parts: number, selected: number) {
      while (sliceHolder.children.length > 0) {
        const child = sliceHolder.children[0] as THREE.Mesh;
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
        sliceHolder.remove(child);
      }
      slicePivots.length = 0;
      const theta = (Math.PI * 2) / parts;
      for (let i = 0; i < parts; i++) {
        const isSelected = i < selected;
        const wedgeShape = new THREE.Shape();
        wedgeShape.moveTo(0, 0);
        const startA = i * theta + 0.03;
        const endA = (i + 1) * theta - 0.03;
        wedgeShape.absarc(0, 0, 1.9, startA, endA, false);
        wedgeShape.lineTo(0, 0);

        const geo = new THREE.ExtrudeGeometry(wedgeShape, {
          depth: 0.45,
          bevelEnabled: true,
          bevelThickness: 0.04,
          bevelSize: 0.04,
          bevelSegments: 2,
        });
        geo.rotateX(-Math.PI / 2);

        const mat = new THREE.MeshStandardMaterial({
          color: isSelected ? 0x3b82f6 : 0x6d28d9,
          roughness: isSelected ? 0.22 : 0.6,
          metalness: isSelected ? 0.35 : 0.1,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        sliceHolder.add(mesh);
        slicePivots.push({
          mesh,
          dirAngle: (startA + endA) / 2,
          active: isSelected,
          dist: 0,
        });
      }
      lastBuiltParts = parts;
      lastBuiltSelected = selected;
    }

    resetCamRef.current = () => {
      const mode = liveStateRef.current.sceneMode;
      if (mode === 'solar_system') {
        camera.position.set(0, 8.5, 13.5);
        controls.target.set(0, 0, 0);
      } else if (mode === 'fractions_3d') {
        camera.position.set(0, 4.2, 5.6);
        controls.target.set(0, 0.3, 0);
      } else {
        camera.position.set(0.2, 2.5, 7.6);
        controls.target.set(0.25, 1.3, 0);
      }
      controls.update();
    };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (ev: PointerEvent) => {
      if (liveStateRef.current.sceneMode !== 'solar_system') return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickablePlanets, false);
      if (hits.length > 0) {
        const info = hits[0].object.userData.planetName as string;
        if (info) setSelectedPlanet(info);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 440;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    let prevMode: ThreeSceneMode = liveStateRef.current.sceneMode;
    let lastBoardSig = '';
    let writeProgress = 1;
    let lastRedrawAt = 0;

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.08);
      const elapsed = clock.getElapsedTime();
      const st = liveStateRef.current;

      if (st.sceneMode !== prevMode) {
        prevMode = st.sceneMode;
        classroomGroup.visible = st.sceneMode === 'classroom';
        solarGroup.visible = st.sceneMode === 'solar_system';
        fractionsGroup.visible = st.sceneMode === 'fractions_3d';
        resetCamRef.current?.();
      }

      if (st.sceneMode === 'classroom') {
        const boardSig = `${st.whiteboardTitle}|${st.whiteboardLines.join('~')}`;
        const activelyWriting =
          st.isSpeaking || st.gesture === 'pointing_board' || st.gesture === 'explaining';

        if (boardSig !== lastBoardSig) {
          lastBoardSig = boardSig;
          writeProgress = activelyWriting ? 0.18 : 1;
          drawGlassBoardTexture(bCtx, 768, 460, st.whiteboardTitle, st.whiteboardLines, writeProgress);
          boardTex.needsUpdate = true;
          lastRedrawAt = elapsed;
        } else if (writeProgress < 1 && elapsed - lastRedrawAt > 0.12) {
          writeProgress = Math.min(1, writeProgress + 0.1);
          drawGlassBoardTexture(bCtx, 768, 460, st.whiteboardTitle, st.whiteboardLines, writeProgress);
          boardTex.needsUpdate = true;
          lastRedrawAt = elapsed;
        }

        const walkActive = st.isWalking || st.gesture === 'walking';
        if (walkActive) {
          tikoGroup.position.x = THREE.MathUtils.damp(
            tikoGroup.position.x,
            -1.32 + Math.sin(elapsed * 2.1) * 0.55,
            5,
            dt
          );
          leftLegPivot.rotation.x = Math.sin(elapsed * 6.5) * 0.4;
          rightLegPivot.rotation.x = -Math.sin(elapsed * 6.5) * 0.4;
        } else {
          tikoGroup.position.x = THREE.MathUtils.damp(tikoGroup.position.x, -1.32, 4, dt);
          leftLegPivot.rotation.x = THREE.MathUtils.damp(leftLegPivot.rotation.x, 0, 6, dt);
          rightLegPivot.rotation.x = THREE.MathUtils.damp(rightLegPivot.rotation.x, 0, 6, dt);
        }

        // Right arm sweeps stylus gracefully across the glass board when explaining/pointing/speaking
        if (activelyWriting) {
          rightArmPivot.rotation.z = THREE.MathUtils.damp(
            rightArmPivot.rotation.z,
            0.22 + Math.sin(elapsed * 3.1) * 0.14,
            6,
            dt
          );
          rightArmPivot.rotation.y = THREE.MathUtils.damp(
            rightArmPivot.rotation.y,
            Math.cos(elapsed * 2.3) * 0.18,
            6,
            dt
          );
          rightArmPivot.rotation.x = THREE.MathUtils.damp(
            rightArmPivot.rotation.x,
            -0.12 + Math.sin(elapsed * 4.2) * 0.08,
            6,
            dt
          );
        } else {
          rightArmPivot.rotation.z = THREE.MathUtils.damp(rightArmPivot.rotation.z, 0.05, 5, dt);
          rightArmPivot.rotation.y = THREE.MathUtils.damp(rightArmPivot.rotation.y, 0, 5, dt);
          rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, 0, 5, dt);
        }

        // Left arm gently steadies the lesson notes pad
        leftArmPivot.rotation.z = Math.sin(elapsed * 1.4) * 0.03;

        mouthMesh.scale.y = st.isSpeaking ? 1 + Math.abs(Math.sin(elapsed * 16)) * 1.4 : 1;
        headGroup.rotation.y = activelyWriting
          ? 0.25 + Math.sin(elapsed * 1.1) * 0.08
          : Math.sin(elapsed * 0.9) * 0.1;
      } else if (st.sceneMode === 'solar_system') {
        sunMesh.rotation.y += dt * 0.25;
        asteroidBelt.rotation.y += dt * 0.05 * st.orbitSpeed;
        for (const p of planetMeshes) {
          p.angle += dt * p.speed * 0.55 * st.orbitSpeed;
          _tmpVec.set(Math.cos(p.angle) * p.dist, 0, Math.sin(p.angle) * p.dist);
          p.mesh.position.copy(_tmpVec);
          p.mesh.rotation.y += dt * 0.7;
        }
      } else if (st.sceneMode === 'fractions_3d') {
        if (st.fractionParts !== lastBuiltParts || st.selectedSlices !== lastBuiltSelected) {
          rebuildFractionSlices(st.fractionParts, Math.min(st.selectedSlices, st.fractionParts));
        }
        sliceHolder.rotation.y += dt * 0.22;
        for (const sp of slicePivots) {
          const targetDist = sp.active ? 0.38 : 0.0;
          sp.dist = THREE.MathUtils.damp(sp.dist, targetDist, 6, dt);
          sp.mesh.position.set(
            Math.cos(sp.dirAngle) * sp.dist,
            sp.active ? 0.18 : 0,
            -Math.sin(sp.dirAngle) * sp.dist
          );
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      envTex.dispose();
      boardTex.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="flex h-72 items-center justify-center rounded-xl border border-slate-200 bg-slate-900 p-6 text-center text-sm text-slate-300">
        WebGL 3D rendering is unavailable in this browser session. Switch back to 2D Glass Board View.
      </div>
    );
  }

  return (
    <div className={`relative w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950 ${heightClass}`}>
      {/* Isolated WebGL Mount Container */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Minimal Top-Left Title Overlay (No backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute top-4 left-4 z-10 rounded-lg border border-cyan-500/40 bg-slate-900/90 px-3.5 py-2 text-white">
        <p className="text-[11px] font-semibold text-cyan-300">
          Three.js Glass Board 3D · {whiteboardTitle}
        </p>
        <p className="text-xs text-slate-200">
          {sceneMode === 'classroom'
            ? 'Drag to orbit 360° around TIKO writing on the holographic glass board'
            : sceneMode === 'solar_system'
              ? selectedPlanet
              : `Fraction Model: ${Math.min(selectedSlices, fractionParts)} / ${fractionParts} highlighted`}
        </p>
      </div>

      {/* Collapsible Bottom Control Dock (Zero Center Occlusion) */}
      <div className="absolute bottom-3 left-1/2 z-10 w-[94%] max-w-3xl -translate-x-1/2">
        <div className="mb-1.5 flex justify-center">
          <button
            onClick={() => setDockOpen((o) => !o)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/95 px-3 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
          >
            {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            {dockOpen ? 'Hide 3D Controls' : 'Show 3D Controls'}
          </button>
        </div>

        {dockOpen && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/90 bg-slate-900/95 px-4 py-2.5 text-xs text-white">
            <div className="flex items-center gap-1 rounded-lg bg-slate-800 p-1">
              {[
                { id: 'classroom', label: '3D Glass Board' },
                { id: 'solar_system', label: '3D Solar System' },
                { id: 'fractions_3d', label: '3D Fractions Lab' },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => setSceneMode(m.id as ThreeSceneMode)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    sceneMode === m.id ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {sceneMode === 'solar_system' && (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span>Orbit Speed</span>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.25}
                  value={orbitSpeed}
                  onChange={(e) => setOrbitSpeed(Number(e.target.value))}
                  className="w-24 accent-blue-500"
                />
                <span className="font-mono-num w-8">{orbitSpeed}x</span>
              </label>
            )}

            {sceneMode === 'fractions_3d' && (
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                <label className="flex items-center gap-2">
                  <span>Denominator ({fractionParts})</span>
                  <input
                    type="range"
                    min={2}
                    max={10}
                    value={fractionParts}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setFractionParts(next);
                      if (selectedSlices > next) setSelectedSlices(next);
                    }}
                    className="w-20 accent-purple-500"
                  />
                </label>
                <label className="flex items-center gap-2">
                  <span>Numerator ({Math.min(selectedSlices, fractionParts)})</span>
                  <input
                    type="range"
                    min={1}
                    max={fractionParts}
                    value={Math.min(selectedSlices, fractionParts)}
                    onChange={(e) => setSelectedSlices(Number(e.target.value))}
                    className="w-20 accent-blue-500"
                  />
                </label>
              </div>
            )}

            <button
              onClick={() => resetCamRef.current?.()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3 w-3" />
              Reset View
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
