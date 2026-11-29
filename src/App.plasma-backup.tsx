import {
  useEffect,
  useRef,
  useState,
} from "react";

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { QRCodeSVG } from "qrcode.react";
import {
  Sparkles,
  Camera,
  Box,
  Video,
  Image as ImageIcon,
  Upload,
  RefreshCw,
  Eye,
  Check,
  Sliders,
  Trash2,
  Download,
  Info,
  Palette,
  ExternalLink,
  Copy,
  Scan,
  Zap,
  Atom,
  Flame,
  Radio,
  Stars,
  CircleDot,
  Wand2,
  Plus,
  Layers,
  FileCode,
  ArrowRight,
} from "lucide-react";

import { supabase } from "./supabaseClient";

const BUCKET = "ar-assets";

const AFRAME_URL = "https://aframe.io/releases/1.6.0/aframe.min.js";
const MINDAR_URL =
  "https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image-aframe.prod.js";

type AssetType = "image" | "glb" | "video" | "gif";
type TrackingMode = "plasma" | "3d" | "2d";
type BackgroundMode = "checkerboard" | "dark" | "light";

// =========================================================
// ELEMENTO / CAPA DE CONTENIDO AR (MULTI-ELEMENTOS)
// =========================================================
export interface ArContentItem {
  id: string;
  name: string;
  file?: File | null;
  url: string;
  type: AssetType;
  x: number;
  y: number;
  z: number;
  scale: number;
  rx: number;
  ry: number;
  rz: number;
  chromaEnabled: boolean;
  chromaColor: string;
  chromaSimilarity: number;
  chromaSmoothness: number;
}

// =========================================================
// DEFINICIÓN DE ANIMACIONES MÁGICAS AR
// =========================================================
export interface MagicEffectDefinition {
  id: string;
  name: string;
  description: string;
  icon: string;
  defaultColor: string;
}

const AVAILABLE_MAGIC_EFFECTS: MagicEffectDefinition[] = [
  {
    id: "atoms",
    name: "Átomos Cuánticos y Colisión",
    description:
      "Órbitas cuánticas delicadas con precesión 3D. Al converger, colisionan generando una tormenta de rayos fractales ramificados, chispas físicas con resistencia de aire e iluminación dinámica.",
    icon: "Atom",
    defaultColor: "#38bdf8",
  },
  {
    id: "lightning",
    name: "Rayos de Plasma y Arcos Tesla",
    description:
      "Filamentos de plasma ionizado fluidos y ondulantes (como una bola de plasma real). Se deslizan suavemente con micro-vibraciones eléctricas y resplandor atmosférico.",
    icon: "Zap",
    defaultColor: "#a855f7",
  },
  {
    id: "portal",
    name: "Vórtice Mágico / Portal Sagrado",
    description:
      "Anillos y runas holográficas concéntricas girando pausadamente con levitación suave, nodos celestiales y respiración mística.",
    icon: "CircleDot",
    defaultColor: "#6366f1",
  },
  {
    id: "stardust",
    name: "Polvo de Estrellas y Nebulosa",
    description:
      "Nebulosa de micro-partículas estelares con ascenso helicoidal suave, deriva browniana y centelleo fotorrealista.",
    icon: "Stars",
    defaultColor: "#fbbf24",
  },
  {
    id: "fire",
    name: "Aura de Fuego Místico",
    description:
      "Aura etérea con convección térmica suave y rescoldos que flotan delicadamente disolviéndose en el aire.",
    icon: "Flame",
    defaultColor: "#f97316",
  },
  {
    id: "shockwave",
    name: "Onda Holográfica Radar",
    description:
      "Pulsos de radar holográfico cinemáticos con ondas concéntricas dobles y desvanecimiento cúbico suave.",
    icon: "Radio",
    defaultColor: "#22c55e",
  },
];

declare global {
  interface Window {
    AFRAME?: any;
    MINDAR?: any;
  }
}

// =========================================================
// HELPER: Determine number of targets in a .mind binary buffer
// =========================================================
function parseMindTargetCount(buffer: ArrayBuffer): number {
  try {
    const u8 = new Uint8Array(buffer);
    if (u8.length < 2) return 1;
    if (u8[0] >= 0x90 && u8[0] <= 0x9f) {
      return Math.max(1, u8[0] & 0x0f);
    }
    if (u8[0] === 0xdc && u8.length >= 3) {
      const count = (u8[1] << 8) | u8[2];
      return Math.max(1, count);
    }
    if (u8[0] === 0xdd && u8.length >= 5) {
      const count = (u8[1] << 24) | (u8[2] << 16) | (u8[3] << 8) | u8[4];
      return Math.max(1, count);
    }
  } catch (err) {
    console.warn("No se pudo leer la cantidad de targets en .mind:", err);
  }
  return 1;
}

// =========================================================
// SCRIPT LOADER (CON RESOLUCIÓN ROBUSTA)
// =========================================================
const loadScript = (src: string) =>
  new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
    document.head.appendChild(script);
  });

// =========================================================
// CARGADOR INTELIGENTE DEL COMPILADOR MINDAR
// =========================================================
async function loadMindARCompilerClass(): Promise<any> {
  if (
    (window as any).MINDAR?.IMAGE?.Compiler ||
    (window as any).MINDAR?.Compiler ||
    (window as any).__MINDAR_COMPILER__
  ) {
    return (
      (window as any).MINDAR?.IMAGE?.Compiler ||
      (window as any).MINDAR?.Compiler ||
      (window as any).__MINDAR_COMPILER__
    );
  }

  const cdnUrls = [
    "https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image.prod.js",
    "https://cdn.jsdelivr.net/gh/hiukim/mind-ar-js@1.2.5/dist/mindar-image.prod.js",
    "https://esm.sh/mind-ar@1.2.5/dist/mindar-image.prod.js",
    "https://unpkg.com/mind-ar@1.2.5/dist/mindar-image.prod.js",
  ];

  for (const url of cdnUrls) {
    try {
      const mod = await import(/* @vite-ignore */ url);
      const Compiler =
        mod.Compiler ||
        mod.default?.Compiler ||
        (window as any).MINDAR?.IMAGE?.Compiler ||
        (window as any).MINDAR?.Compiler;
      if (Compiler) return Compiler;
    } catch (e) {
      console.warn(`Intento ES module falló en ${url}:`, e);
    }
  }

  // Intento de inyección modular con promesa
  try {
    const injectedCompiler = await new Promise((resolve) => {
      const s = document.createElement("script");
      s.type = "module";
      s.textContent = `
        import("https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image.prod.js")
          .then(m => { window.__MINDAR_COMPILER__ = m.Compiler || m.default?.Compiler; })
          .catch(() => {});
      `;
      document.head.appendChild(s);
      setTimeout(() => {
        resolve((window as any).__MINDAR_COMPILER__);
      }, 1200);
    });
    if (injectedCompiler) return injectedCompiler;
  } catch (e) {
    console.warn("Intento script module falló:", e);
  }

  // Fallback con script tag clásico
  try {
    await loadScript(
      "https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image.prod.js"
    );
    const Compiler =
      (window as any).MINDAR?.IMAGE?.Compiler ||
      (window as any).MINDAR?.Compiler;
    if (Compiler) return Compiler;
  } catch (e) {
    console.warn("Intento script tag falló:", e);
  }

  return null;
}

// =========================================================
// REPRODUCTOR DE GIF CON SOPORTE DE FONDO TRANSPARENTE
// Utiliza ImageDecoder nativo de alta performance para decodificar
// cada frame preservando el canal alfa / transparencia en Three.js y A-Frame.
// =========================================================
function createGifTexture(
  THREE_LIB: any,
  url: string,
  onLoaded?: (texture: any, width: number, height: number) => void
) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const texture = new THREE_LIB.CanvasTexture(canvas);
  texture.colorSpace = THREE_LIB.SRGBColorSpace;
  texture.transparent = true;

  let stopped = false;
  let isPaused = false;
  let timerId: any = null;
  let playNextFn: (() => void) | null = null;

  async function startDecode() {
    try {
      if ("ImageDecoder" in window) {
        const resp = await fetch(url);
        const data = resp.body;
        if (!data) throw new Error("No response body");
        const decoder = new (window as any).ImageDecoder({
          data,
          type: "image/gif",
        });

        await decoder.tracks.ready;
        const track = decoder.tracks.selectedTrack;
        const frameCount = track.frameCount || 1;

        // Primer cuadro para dimensiones reales
        const first = await decoder.decode({ frameIndex: 0 });
        const w = first.image.displayWidth || first.image.codedWidth || 256;
        const h = first.image.displayHeight || first.image.codedHeight || 256;
        canvas.width = w;
        canvas.height = h;

        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(first.image, 0, 0);
          texture.needsUpdate = true;
        }
        first.image.close();

        if (onLoaded) {
          onLoaded(texture, w, h);
        }

        let frameIndex = 0;
        async function playNext() {
          if (stopped || isPaused || decoder.closed) return;
          try {
            const { image } = await decoder.decode({ frameIndex });
            if (ctx) {
              ctx.clearRect(0, 0, w, h);
              ctx.drawImage(image, 0, 0);
              texture.needsUpdate = true;
            }
            const dur = image.duration ? image.duration / 1000 : 100;
            image.close();
            frameIndex = (frameIndex + 1) % frameCount;
            timerId = setTimeout(playNext, Math.max(20, dur));
          } catch (e) {
            // Silencioso en frame decode
          }
        }
        playNextFn = playNext;
        playNext();
        return;
      }
    } catch (e) {
      console.warn("ImageDecoder no disponible o bloqueado, usando fallback:", e);
    }

    // Fallback estándar con Image nativo
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      canvas.width = img.width || 256;
      canvas.height = img.height || 256;
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        texture.needsUpdate = true;
      }
      if (onLoaded) onLoaded(texture, canvas.width, canvas.height);
    };
    img.src = url;
  }

  startDecode();

  return {
    texture,
    canvas,
    pause: () => {
      isPaused = true;
      if (timerId) clearTimeout(timerId);
    },
    play: () => {
      if (isPaused) {
        isPaused = false;
        if (playNextFn) playNextFn();
      }
    },
    stop: () => {
      stopped = true;
      isPaused = true;
      if (timerId) clearTimeout(timerId);
    },
  };
}

// =========================================================
// MODELO 3D DE BOLA DE PLASMA PARA EL ESTUDIO DE CALIBRACIÓN
// Representación fotorrealista con base, esfera de cristal translúcida,
// electrodo central y filamentos de plasma activos.
// =========================================================
function create3DPlasmaBallModel(THREE_LIB: any, sizeCm: number = 15) {
  const root = new THREE_LIB.Group();
  root.name = "PLASMA_BALL_REFERENCE_MODEL";

  const scale = Math.max(0.4, Math.min(sizeCm / 15, 2.5));
  const radius = 0.38 * scale;

  // 1. Base plástica cónica negra
  const baseGeo = new THREE_LIB.CylinderGeometry(
    0.22 * scale,
    0.32 * scale,
    0.34 * scale,
    32
  );
  const baseMat = new THREE_LIB.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.7,
    metalness: 0.2,
  });
  const baseMesh = new THREE_LIB.Mesh(baseGeo, baseMat);
  baseMesh.position.set(0, -radius - 0.17 * scale, 0);
  root.add(baseMesh);

  // Anillo de control en la base
  const ringGeo = new THREE_LIB.CylinderGeometry(
    0.225 * scale,
    0.225 * scale,
    0.03 * scale,
    32
  );
  const ringMat = new THREE_LIB.MeshBasicMaterial({ color: 0x38bdf8 });
  const ringMesh = new THREE_LIB.Mesh(ringGeo, ringMat);
  ringMesh.position.set(0, -radius - 0.05 * scale, 0);
  root.add(ringMesh);

  // 2. Cristal esférico exterior translúcido
  const glassGeo = new THREE_LIB.SphereGeometry(radius, 32, 32);
  const glassMat = new THREE_LIB.MeshStandardMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.22,
    roughness: 0.1,
    metalness: 0.1,
    side: THREE_LIB.DoubleSide,
    depthWrite: false,
  });
  const glassSphere = new THREE_LIB.Mesh(glassGeo, glassMat);
  root.add(glassSphere);

  // Malla exterior fina de contorno (resalta el contorno del cristal para calibración exacta)
  const wireGeo = new THREE_LIB.SphereGeometry(radius * 1.008, 24, 24);
  const wireMat = new THREE_LIB.MeshBasicMaterial({
    color: 0x818cf8,
    transparent: true,
    opacity: 0.18,
    wireframe: true,
  });
  const wireSphere = new THREE_LIB.Mesh(wireGeo, wireMat);
  root.add(wireSphere);

  // 3. Electrodo central oscuro
  const stemGeo = new THREE_LIB.CylinderGeometry(
    0.025 * scale,
    0.025 * scale,
    radius * 0.9,
    16
  );
  const stemMat = new THREE_LIB.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.8,
  });
  const stemMesh = new THREE_LIB.Mesh(stemGeo, stemMat);
  stemMesh.position.set(0, -radius * 0.45, 0);
  root.add(stemMesh);

  // Núcleo incandescente del electrodo
  const coreGeo = new THREE_LIB.SphereGeometry(0.08 * scale, 16, 16);
  const coreMat = new THREE_LIB.MeshBasicMaterial({ color: 0xffffff });
  const coreMesh = new THREE_LIB.Mesh(coreGeo, coreMat);
  root.add(coreMesh);

  // 4. Filamentos eléctricos activos dentro del cristal
  const arcCount = 4;
  for (let i = 0; i < arcCount; i++) {
    const angle = (i / arcCount) * Math.PI * 2;
    const target = new THREE_LIB.Vector3(
      Math.cos(angle) * radius * 0.94,
      (Math.random() - 0.2) * radius * 0.8,
      Math.sin(angle) * radius * 0.94
    );
    const mid = new THREE_LIB.Vector3(
      target.x * 0.5 + (Math.random() - 0.5) * 0.1 * scale,
      target.y * 0.5 + (Math.random() - 0.5) * 0.1 * scale,
      target.z * 0.5 + (Math.random() - 0.5) * 0.1 * scale
    );
    const curve = new THREE_LIB.CatmullRomCurve3([
      new THREE_LIB.Vector3(0, 0, 0),
      mid,
      target,
    ]);
    const tubeGeo = new THREE_LIB.TubeGeometry(
      curve,
      12,
      0.006 * scale,
      6,
      false
    );
    const tubeMat = new THREE_LIB.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xc084fc : 0x38bdf8,
      transparent: true,
      opacity: 0.85,
    });
    const tubeMesh = new THREE_LIB.Mesh(tubeGeo, tubeMat);
    root.add(tubeMesh);
  }

  // Luz interna suave que ilumina la esfera
  const innerLight = new THREE_LIB.PointLight(0xa855f7, 1.8, radius * 3.5);
  root.add(innerLight);

  return {
    group: root,
    radius,
    update: (elapsed: number) => {
      const s = 1 + Math.sin(elapsed * 6) * 0.08;
      coreMesh.scale.set(s, s, s);
    },
  };
}

// =========================================================
// TEXTURA PROCEDURAL PARA CHISPAS Y PARTÍCULAS CIRCULARES
// Elimina los cuadrados blancos por defecto de WebGL y genera
// orbes luminosos esféricos y suaves con halo degradado
// =========================================================
let _cachedSparkTexture: any = null;

function getSparkTexture(THREE_INSTANCE: any) {
  if (_cachedSparkTexture) return _cachedSparkTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255, 255, 255, 1.0)");
  grad.addColorStop(0.2, "rgba(255, 255, 255, 0.85)");
  grad.addColorStop(0.48, "rgba(255, 255, 255, 0.35)");
  grad.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(32, 32, 32, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE_INSTANCE.CanvasTexture(canvas);
  texture.minFilter = THREE_INSTANCE.LinearFilter;
  texture.magFilter = THREE_INSTANCE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  _cachedSparkTexture = texture;
  return texture;
}

// =========================================================
// SISTEMA DE ANIMACIONES MÁGICAS POTENCIADAS CON ILUMINACIÓN ELÉCTRICA
// Cinemático, fotorrealista, delicado y con física de partículas fluida
// =========================================================
function createMagicEffectsSystem(
  THREE_INSTANCE: any,
  activeEffects: string[],
  colorHex: string,
  intensity: number = 1.0,
  speed: number = 0.75
) {
  const root = new THREE_INSTANCE.Group();
  root.name = "MAGIC_EFFECTS_ROOT";

  const color = new THREE_INSTANCE.Color(colorHex);
  const updaters: ((elapsed: number, delta: number) => void)[] = [];
  const sFactor = Math.max(0.15, Math.min(speed, 2.5));

  // Luz Eléctrica Dinámica que ilumina la escena, el objeto físico y el entorno
  const electricLight = new THREE_INSTANCE.PointLight(color, 2.2 * intensity, 6);
  electricLight.position.set(0, 0.12, 0);
  root.add(electricLight);

  // -------------------------------------------------------
  // 1. ÁTOMOS CUÁNTICOS EN ÓRBITA Y COLISIÓN CON TORMENTA DE RAYOS
  // -------------------------------------------------------
  if (activeEffects.includes("atoms")) {
    const atomsGroup = new THREE_INSTANCE.Group();
    root.add(atomsGroup);

    // Núcleo cuántico central con 3 capas superpuestas
    const innerCoreGeo = new THREE_INSTANCE.SphereGeometry(0.035, 16, 16);
    const innerCoreMat = new THREE_INSTANCE.MeshBasicMaterial({ color: 0xffffff });
    const innerCore = new THREE_INSTANCE.Mesh(innerCoreGeo, innerCoreMat);
    atomsGroup.add(innerCore);

    const icosaGeo = new THREE_INSTANCE.IcosahedronGeometry(0.075, 1);
    const icosaMat = new THREE_INSTANCE.MeshBasicMaterial({
      color: color,
      wireframe: true,
      transparent: true,
      opacity: 0.65,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const icosaCore = new THREE_INSTANCE.Mesh(icosaGeo, icosaMat);
    atomsGroup.add(icosaCore);

    // Halo exterior translúcido aditivo (respiración suave)
    const haloGeo = new THREE_INSTANCE.SphereGeometry(0.13, 20, 20);
    const haloMat = new THREE_INSTANCE.MeshBasicMaterial({
      color: color,
      transparent: true,
      opacity: 0.22,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const halo = new THREE_INSTANCE.Mesh(haloGeo, haloMat);
    atomsGroup.add(halo);

    // 4 Electrones / Átomos orbitando en planos 3D con precesión suave
    const atomCount = 4;
    const orbitSpeeds = [0.42, -0.36, 0.48, -0.32];
    const orbitRadii = [0.44, 0.54, 0.48, 0.62];
    const orbitInclinations = [
      { x: Math.PI / 4, y: 0.2 },
      { x: -Math.PI / 3, y: 0.5 },
      { x: Math.PI / 2.5, y: -0.4 },
      { x: -Math.PI / 5, y: -0.6 },
    ];

    const electronItems: any[] = [];
    for (let i = 0; i < atomCount; i++) {
      // Anillo orbital fino y etéreo
      const ringGeo = new THREE_INSTANCE.RingGeometry(
        orbitRadii[i] - 0.003,
        orbitRadii[i] + 0.003,
        64
      );
      const ringMat = new THREE_INSTANCE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.22,
        side: THREE_INSTANCE.DoubleSide,
        blending: THREE_INSTANCE.AdditiveBlending,
      });
      const ringMesh = new THREE_INSTANCE.Mesh(ringGeo, ringMat);
      atomsGroup.add(ringMesh);

      // Electrón principal: Corona luminosa de color + núcleo incandescente blanco
      const electronOuter = new THREE_INSTANCE.Mesh(
        new THREE_INSTANCE.SphereGeometry(0.032, 16, 16),
        new THREE_INSTANCE.MeshBasicMaterial({
          color: color.clone().offsetHSL(i * 0.06, 0, 0.1),
          transparent: true,
          opacity: 0.9,
          blending: THREE_INSTANCE.AdditiveBlending,
        })
      );
      const electronCore = new THREE_INSTANCE.Mesh(
        new THREE_INSTANCE.SphereGeometry(0.015, 12, 12),
        new THREE_INSTANCE.MeshBasicMaterial({ color: 0xffffff })
      );
      electronOuter.add(electronCore);
      atomsGroup.add(electronOuter);

      // Estelas etéreas de movimiento (2 ecos por electrón para fluidez orgánica)
      const trail1 = new THREE_INSTANCE.Mesh(
        new THREE_INSTANCE.SphereGeometry(0.02, 10, 10),
        new THREE_INSTANCE.MeshBasicMaterial({
          color: color,
          transparent: true,
          opacity: 0.45,
          blending: THREE_INSTANCE.AdditiveBlending,
        })
      );
      const trail2 = new THREE_INSTANCE.Mesh(
        new THREE_INSTANCE.SphereGeometry(0.014, 8, 8),
        new THREE_INSTANCE.MeshBasicMaterial({
          color: color,
          transparent: true,
          opacity: 0.22,
          blending: THREE_INSTANCE.AdditiveBlending,
        })
      );
      atomsGroup.add(trail1);
      atomsGroup.add(trail2);

      electronItems.push({
        ring: ringMesh,
        electron: electronOuter,
        trail1,
        trail2,
        radius: orbitRadii[i],
        speed: orbitSpeeds[i],
        inc: orbitInclinations[i],
        index: i,
      });
    }

    // RAYOS FRACTALES RAMIFICADOS POR COLISIÓN (ALTA TENSIÓN)
    // 24 rayos principales. Cada rayo posee 6 segmentos de tronco + 4 de sub-ramificación
    const collisionRayCount = 24;
    const trunkSegments = 6;
    const branchSegments = 4;
    const totalSegments = collisionRayCount * (trunkSegments + branchSegments);
    const totalLinePoints = totalSegments * 2;
    const collisionRayPositions = new Float32Array(totalLinePoints * 3);
    const collisionRayGeo = new THREE_INSTANCE.BufferGeometry();
    collisionRayGeo.setAttribute(
      "position",
      new THREE_INSTANCE.BufferAttribute(collisionRayPositions, 3)
    );
    const collisionRayMat = new THREE_INSTANCE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const collisionRays = new THREE_INSTANCE.LineSegments(
      collisionRayGeo,
      collisionRayMat
    );
    collisionRays.visible = false;
    atomsGroup.add(collisionRays);

    // Chispas físicas con resistencia de aire y desaceleración fluida
    const sparkCount = 65;
    const sparkGeo = new THREE_INSTANCE.BufferGeometry();
    const sparkPos = new Float32Array(sparkCount * 3);
    const sparkVel = new Float32Array(sparkCount * 3);
    sparkGeo.setAttribute(
      "position",
      new THREE_INSTANCE.BufferAttribute(sparkPos, 3)
    );
    const sparkMat = new THREE_INSTANCE.PointsMaterial({
      color: 0xffffff,
      size: 0.06,
      map: getSparkTexture(THREE_INSTANCE),
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const sparks = new THREE_INSTANCE.Points(sparkGeo, sparkMat);
    sparks.visible = false;
    atomsGroup.add(sparks);

    // Doble Onda de Choque Cinemática (onda primaria blanca + halo secundario del color del efecto)
    const blastGeo1 = new THREE_INSTANCE.TorusGeometry(0.2, 0.008, 8, 48);
    const blastMat1 = new THREE_INSTANCE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const blastRing1 = new THREE_INSTANCE.Mesh(blastGeo1, blastMat1);
    blastRing1.visible = false;
    atomsGroup.add(blastRing1);

    const blastGeo2 = new THREE_INSTANCE.TorusGeometry(0.18, 0.014, 8, 48);
    const blastMat2 = new THREE_INSTANCE.MeshBasicMaterial({
      color: color,
      transparent: true,
      opacity: 0.7,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const blastRing2 = new THREE_INSTANCE.Mesh(blastGeo2, blastMat2);
    blastRing2.visible = false;
    atomsGroup.add(blastRing2);

    // Micro-arcos eléctricos previos de anticipación (tensión entre electrones antes del impacto)
    const arcPreviewCount = 2;
    const arcPreviewSegments = 6;
    const arcPreviewPoints = arcPreviewCount * arcPreviewSegments * 2;
    const arcPreviewPos = new Float32Array(arcPreviewPoints * 3);
    const arcPreviewGeo = new THREE_INSTANCE.BufferGeometry();
    arcPreviewGeo.setAttribute(
      "position",
      new THREE_INSTANCE.BufferAttribute(arcPreviewPos, 3)
    );
    const arcPreviewMat = new THREE_INSTANCE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.75,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const arcPreviewLines = new THREE_INSTANCE.LineSegments(
      arcPreviewGeo,
      arcPreviewMat
    );
    arcPreviewLines.visible = false;
    atomsGroup.add(arcPreviewLines);

    // Estado del ciclo de colisión
    const collisionPeriod = 5.8; // Período extendido, lento y ceremonial (~5.8s a 1.0x, ~7.7s a 0.75x)
    let collisionTimer = 0;
    let isExploding = false;
    let explosionElapsed = 0;

    updaters.push((elapsed, delta) => {
      const dt = Math.min(delta || 0.016, 0.05);

      // Rotación suave del núcleo cuántico
      icosaCore.rotation.y = elapsed * 0.3 * sFactor;
      icosaCore.rotation.x = elapsed * 0.18 * sFactor;
      const breath = 1.0 + Math.sin(elapsed * 1.4 * sFactor) * 0.06;
      halo.scale.set(breath, breath, breath);

      // Posiciones de los electrones a lo largo de sus órbitas con precesión 3D
      const electronPos: THREE.Vector3[] = [];
      for (let i = 0; i < atomCount; i++) {
        const item = electronItems[i];
        // Precesión lenta del plano orbital
        const precX = Math.sin(elapsed * 0.18 * sFactor + i * 1.5) * 0.12;
        const precY = Math.cos(elapsed * 0.15 * sFactor + i * 1.2) * 0.12;

        item.ring.rotation.x = item.inc.x + precX;
        item.ring.rotation.y = item.inc.y + precY;

        // Trayectoria orbital principal
        const theta = elapsed * item.speed * sFactor;
        const r = item.radius;

        // Función auxiliar para proyectar el ángulo orbital en el espacio 3D inclinado
        const getPointAtTheta = (th: number) => {
          const lx = Math.cos(th) * r;
          const lz = Math.sin(th) * r;
          const rx = item.inc.x + precX;
          const ry = item.inc.y + precY;

          // Rotar por rx alrededor de X, luego por ry alrededor de Y
          const y1 = -lz * Math.sin(rx);
          const z1 = lz * Math.cos(rx);
          const x2 = lx * Math.cos(ry) + z1 * Math.sin(ry);
          const z2 = -lx * Math.sin(ry) + z1 * Math.cos(ry);
          return { x: x2, y: y1, z: z2 };
        };

        const pMain = getPointAtTheta(theta);
        item.electron.position.set(pMain.x, pMain.y, pMain.z);
        electronPos.push(item.electron.position);

        // Estelas luminosas
        const pTrail1 = getPointAtTheta(theta - item.speed * 0.06);
        item.trail1.position.set(pTrail1.x, pTrail1.y, pTrail1.z);

        const pTrail2 = getPointAtTheta(theta - item.speed * 0.12);
        item.trail2.position.set(pTrail2.x, pTrail2.y, pTrail2.z);
      }

      // Progresión del ciclo de colisión
      collisionTimer += dt * sFactor;

      // Fase de Anticipación: ~0.7 segundos antes del impacto
      const timeUntilCollision = collisionPeriod - collisionTimer;
      if (timeUntilCollision > 0 && timeUntilCollision < 0.7 && !isExploding) {
        // Tensión previa: pequeños micro-arcos entre los electrones 0 y 1
        arcPreviewLines.visible = true;
        const p0 = electronPos[0];
        const p1 = electronPos[1];
        const posAttr = arcPreviewLines.geometry.attributes.position;
        let ptr = 0;

        for (let a = 0; a < arcPreviewCount; a++) {
          let cx = p0.x;
          let cy = p0.y;
          let cz = p0.z;

          for (let s = 1; s <= arcPreviewSegments; s++) {
            const frac = s / arcPreviewSegments;
            const env = Math.sin(frac * Math.PI);
            const nx = p0.x + (p1.x - p0.x) * frac + (Math.random() - 0.5) * 0.06 * env;
            const ny = p0.y + (p1.y - p0.y) * frac + (Math.random() - 0.5) * 0.06 * env;
            const nz = p0.z + (p1.z - p0.z) * frac + (Math.random() - 0.5) * 0.06 * env;

            posAttr.setXYZ(ptr++, cx, cy, cz);
            posAttr.setXYZ(ptr++, nx, ny, nz);
            cx = nx; cy = ny; cz = nz;
          }
        }
        posAttr.needsUpdate = true;
        const ramp = 1.0 - timeUntilCollision / 0.7;
        electricLight.intensity = (2.2 + ramp * 2.8) * intensity;
      } else if (!isExploding) {
        arcPreviewLines.visible = false;
        // Luz ambiental eléctrica en reposo con sutil presencia viva
        electricLight.intensity = (2.2 + Math.sin(elapsed * 2.0 * sFactor) * 0.35) * intensity;
      }

      // DISPARO DE LA COLISIÓN
      if (collisionTimer >= collisionPeriod) {
        collisionTimer = 0;
        isExploding = true;
        explosionElapsed = 0;
        arcPreviewLines.visible = false;

        // Fogonazo de luz eléctrica máxima
        electricLight.intensity = 8.5 * intensity;

        // Hacer visibles los efectos de colisión
        sparks.visible = true;
        blastRing1.visible = true;
        blastRing2.visible = true;
        blastRing1.scale.set(0.05, 0.05, 0.05);
        blastRing2.scale.set(0.05, 0.05, 0.05);
        collisionRays.visible = true;

        // Iniciar chispas con física esférica
        const posAttr = sparks.geometry.attributes.position;
        for (let i = 0; i < sparkCount; i++) {
          posAttr.setXYZ(i, 0, 0, 0);
          const burstSpeed = 2.2 + Math.random() * 2.6;
          const u = Math.random();
          const v = Math.random();
          const theta = u * 2.0 * Math.PI;
          const phi = Math.acos(2.0 * v - 1.0);

          sparkVel[i * 3] = Math.sin(phi) * Math.cos(theta) * burstSpeed;
          sparkVel[i * 3 + 1] = Math.sin(phi) * Math.sin(theta) * burstSpeed;
          sparkVel[i * 3 + 2] = Math.cos(phi) * burstSpeed;
        }
        posAttr.needsUpdate = true;

        // Generar Rayos Fractales Ramificados de Alta Tensión
        const rayPosAttr = collisionRays.geometry.attributes.position;
        let rPtr = 0;

        for (let r = 0; r < collisionRayCount; r++) {
          const phi = (r / collisionRayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
          const theta = Math.acos(((r * 1.618) % 2) - 1);
          const rayLen = 0.65 + Math.random() * 0.45;

          const targetX = Math.sin(theta) * Math.cos(phi) * rayLen;
          const targetY = Math.sin(theta) * Math.sin(phi) * rayLen;
          const targetZ = Math.cos(theta) * rayLen;

          let curX = 0;
          let curY = 0;
          let curZ = 0;
          let branchStartX = 0;
          let branchStartY = 0;
          let branchStartZ = 0;

          // Tronco principal de 6 segmentos
          for (let s = 1; s <= trunkSegments; s++) {
            const frac = s / trunkSegments;
            const nextX = targetX * frac + (s < trunkSegments ? (Math.random() - 0.5) * 0.12 : 0);
            const nextY = targetY * frac + (s < trunkSegments ? (Math.random() - 0.5) * 0.12 : 0);
            const nextZ = targetZ * frac + (s < trunkSegments ? (Math.random() - 0.5) * 0.12 : 0);

            rayPosAttr.setXYZ(rPtr++, curX, curY, curZ);
            rayPosAttr.setXYZ(rPtr++, nextX, nextY, nextZ);

            if (s === 3) {
              branchStartX = nextX;
              branchStartY = nextY;
              branchStartZ = nextZ;
            }

            curX = nextX;
            curY = nextY;
            curZ = nextZ;
          }

          // Sub-bifurcación secundaria de 4 segmentos (rayo fractal)
          let bCurX = branchStartX;
          let bCurY = branchStartY;
          let bCurZ = branchStartZ;
          const bTargetX = branchStartX + (targetX * 0.5 + (Math.random() - 0.5) * 0.3) * 0.6;
          const bTargetY = branchStartY + (targetY * 0.5 + (Math.random() - 0.5) * 0.3) * 0.6;
          const bTargetZ = branchStartZ + (targetZ * 0.5 + (Math.random() - 0.5) * 0.3) * 0.6;

          for (let b = 1; b <= branchSegments; b++) {
            const bFrac = b / branchSegments;
            const bNextX = branchStartX + (bTargetX - branchStartX) * bFrac + (b < branchSegments ? (Math.random() - 0.5) * 0.08 : 0);
            const bNextY = branchStartY + (bTargetY - branchStartY) * bFrac + (b < branchSegments ? (Math.random() - 0.5) * 0.08 : 0);
            const bNextZ = branchStartZ + (bTargetZ - branchStartZ) * bFrac + (b < branchSegments ? (Math.random() - 0.5) * 0.08 : 0);

            rayPosAttr.setXYZ(rPtr++, bCurX, bCurY, bCurZ);
            rayPosAttr.setXYZ(rPtr++, bNextX, bNextY, bNextZ);

            bCurX = bNextX;
            bCurY = bNextY;
            bCurZ = bNextZ;
          }
        }
        rayPosAttr.needsUpdate = true;
      }

      // ACTUALIZACIÓN DE LA FASE DE EXPLOSIÓN Y DESVANECIMIENTO
      if (isExploding) {
        explosionElapsed += dt;

        // 1. Mover chispas con amortiguación y resistencia de aire física
        const posAttr = sparks.geometry.attributes.position;
        const drag = Math.pow(0.955, dt * 60);

        for (let i = 0; i < sparkCount; i++) {
          sparkVel[i * 3] *= drag;
          sparkVel[i * 3 + 1] *= drag;
          sparkVel[i * 3 + 2] *= drag;
          // Ligero empuje térmico ascendente
          sparkVel[i * 3 + 1] += 0.02 * dt;

          const px = posAttr.getX(i) + sparkVel[i * 3] * dt;
          const py = posAttr.getY(i) + sparkVel[i * 3 + 1] * dt;
          const pz = posAttr.getZ(i) + sparkVel[i * 3 + 2] * dt;
          posAttr.setXYZ(i, px, py, pz);
        }
        posAttr.needsUpdate = true;
        sparkMat.opacity = Math.max(0, 0.95 * Math.pow(Math.max(0, 1 - explosionElapsed / 1.2), 1.6));

        // 2. Expandir doble onda de choque
        const ringProgress1 = Math.min(1, explosionElapsed / 1.0);
        const ringScale1 = 0.05 + Math.pow(ringProgress1, 0.6) * 3.2;
        blastRing1.scale.set(ringScale1, ringScale1, ringScale1);
        blastMat1.opacity = Math.max(0, 0.95 * (1 - ringProgress1));

        const ringProgress2 = Math.min(1, Math.max(0, explosionElapsed - 0.06) / 1.1);
        const ringScale2 = 0.05 + Math.pow(ringProgress2, 0.7) * 2.8;
        blastRing2.scale.set(ringScale2, ringScale2, ringScale2);
        blastMat2.opacity = Math.max(0, 0.75 * (1 - ringProgress2));

        // 3. Desvanecimiento de rayos fractales
        collisionRayMat.opacity = Math.max(0, 0.95 * Math.exp(-explosionElapsed * 3.2));

        // 4. Disipación suave de la luz eléctrica hacia el valor ambiental
        electricLight.intensity = Math.max(
          2.2 * intensity,
          (2.2 + 6.3 * Math.exp(-explosionElapsed * 3.4)) * intensity
        );

        // Finalizar explosión al completar 1.2s
        if (explosionElapsed >= 1.2) {
          isExploding = false;
          sparks.visible = false;
          blastRing1.visible = false;
          blastRing2.visible = false;
          collisionRays.visible = false;
        }
      }
    });
  }

  // -------------------------------------------------------
  // 2. RAYOS DE PLASMA Y ARCOS ELÉCTRICOS FLUIDOS (TESLA)
  // Filamentos continuos con ondulación armónica (como una bola de plasma real)
  // -------------------------------------------------------
  if (activeEffects.includes("lightning")) {
    const lightningGroup = new THREE_INSTANCE.Group();
    root.add(lightningGroup);

    const arcCount = 12;
    const segmentsPerArc = 14;
    const totalPoints = arcCount * segmentsPerArc * 2;
    const lightningPositions = new Float32Array(totalPoints * 3);
    const lightningGeo = new THREE_INSTANCE.BufferGeometry();
    lightningGeo.setAttribute(
      "position",
      new THREE_INSTANCE.BufferAttribute(lightningPositions, 3)
    );

    const lightningMat = new THREE_INSTANCE.LineBasicMaterial({
      color: color,
      transparent: true,
      opacity: 0.95,
      linewidth: 3,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const lightningLines = new THREE_INSTANCE.LineSegments(
      lightningGeo,
      lightningMat
    );
    lightningGroup.add(lightningLines);

    // Chispas de contacto luminoso en los extremos de los arcos
    const sparkTipsGeo = new THREE_INSTANCE.BufferGeometry();
    const sparkTipsPos = new Float32Array(arcCount * 3);
    sparkTipsGeo.setAttribute("position", new THREE_INSTANCE.BufferAttribute(sparkTipsPos, 3));
    const sparkTipsMat = new THREE_INSTANCE.PointsMaterial({
      color: 0xffffff,
      size: 0.065,
      map: getSparkTexture(THREE_INSTANCE),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const sparkTips = new THREE_INSTANCE.Points(sparkTipsGeo, sparkTipsMat);
    lightningGroup.add(sparkTips);

    updaters.push((elapsed) => {
      const posAttr = lightningLines.geometry.attributes.position;
      const tipAttr = sparkTips.geometry.attributes.position;
      let ptr = 0;

      for (let a = 0; a < arcCount; a++) {
        const angleOffset = (a / arcCount) * Math.PI * 2;
        // Deriva suave y pausada de los electrodos
        const wandT = elapsed * 0.35 * sFactor;
        const targetTheta = angleOffset + Math.sin(wandT + a * 1.4) * 0.45;
        const targetPhi = Math.PI * 0.5 + Math.cos(wandT * 0.75 + a * 1.8) * 0.55;
        const reach = 0.58 + Math.sin(wandT * 1.1 + a * 2.0) * 0.12;

        const targetX = Math.sin(targetPhi) * Math.cos(targetTheta) * reach;
        const targetY = Math.cos(targetPhi) * reach * 0.8;
        const targetZ = Math.sin(targetPhi) * Math.sin(targetTheta) * reach;

        tipAttr.setXYZ(a, targetX, targetY, targetZ);

        let curX = 0;
        let curY = 0;
        let curZ = 0;

        // Ondulación sinusoidal continua a lo largo del streamer (comportamiento de gas ionizado real)
        for (let s = 1; s <= segmentsPerArc; s++) {
          const frac = s / segmentsPerArc;
          // Envolvente: anclado en 0 en los dos extremos, máxima curvatura en el medio
          const envelope = Math.sin(frac * Math.PI);

          const waveT = elapsed * 2.0 * sFactor;
          const curl1 = Math.sin(waveT + a * 2.2 + s * 0.6) * 0.055 * envelope;
          const curl2 = Math.cos(waveT * 1.6 + a * 1.7 + s * 0.8) * 0.055 * envelope;
          const curl3 = Math.sin(waveT * 1.1 + s * 1.1) * 0.04 * envelope;
          const microJitter = (Math.random() - 0.5) * 0.008;

          const nextX = targetX * frac + curl1 + microJitter;
          const nextY = targetY * frac + curl2 + microJitter;
          const nextZ = targetZ * frac + curl3 + microJitter;

          posAttr.setXYZ(ptr++, curX, curY, curZ);
          posAttr.setXYZ(ptr++, nextX, nextY, nextZ);

          curX = nextX;
          curY = nextY;
          curZ = nextZ;
        }
      }
      posAttr.needsUpdate = true;
      tipAttr.needsUpdate = true;

      // Resplandor eléctrico ambiental pulsante
      if (!activeEffects.includes("atoms")) {
        electricLight.intensity = (2.3 + Math.sin(elapsed * 3.5 * sFactor) * 0.45) * intensity;
      }
    });
  }

  // -------------------------------------------------------
  // 3. VÓRTICE MÁGICO / PORTAL SAGRADO CON RUNAS
  // -------------------------------------------------------
  if (activeEffects.includes("portal")) {
    const portalGroup = new THREE_INSTANCE.Group();
    portalGroup.position.y = -0.15;
    root.add(portalGroup);

    // Anillo exterior fino
    const outerRingGeo = new THREE_INSTANCE.RingGeometry(0.56, 0.59, 64);
    const outerRingMat = new THREE_INSTANCE.MeshBasicMaterial({
      color: color,
      side: THREE_INSTANCE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const outerRing = new THREE_INSTANCE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = Math.PI / 2;
    portalGroup.add(outerRing);

    // Anillo medio concéntrico
    const midRingGeo = new THREE_INSTANCE.RingGeometry(0.42, 0.45, 48);
    const midRingMat = new THREE_INSTANCE.MeshBasicMaterial({
      color: color.clone().offsetHSL(0.08, 0, 0.15),
      side: THREE_INSTANCE.DoubleSide,
      transparent: true,
      opacity: 0.7,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const midRing = new THREE_INSTANCE.Mesh(midRingGeo, midRingMat);
    midRing.rotation.x = Math.PI / 2;
    portalGroup.add(midRing);

    // Anillo interior focal
    const innerRingGeo = new THREE_INSTANCE.RingGeometry(0.28, 0.31, 32);
    const innerRingMat = new THREE_INSTANCE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE_INSTANCE.DoubleSide,
      transparent: true,
      opacity: 0.6,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const innerRing = new THREE_INSTANCE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = Math.PI / 2;
    portalGroup.add(innerRing);

    // 12 Rayos radiales de geometría sagrada
    const spokeCount = 12;
    const spokeGeo = new THREE_INSTANCE.BufferGeometry();
    const spokePos = new Float32Array(spokeCount * 2 * 3);
    for (let i = 0; i < spokeCount; i++) {
      const ang = (i / spokeCount) * Math.PI * 2;
      spokePos[i * 6] = 0;
      spokePos[i * 6 + 1] = 0;
      spokePos[i * 6 + 2] = 0;
      spokePos[i * 6 + 3] = Math.cos(ang) * 0.56;
      spokePos[i * 6 + 4] = 0;
      spokePos[i * 6 + 5] = Math.sin(ang) * 0.56;
    }
    spokeGeo.setAttribute(
      "position",
      new THREE_INSTANCE.BufferAttribute(spokePos, 3)
    );
    const spokeLines = new THREE_INSTANCE.LineSegments(
      spokeGeo,
      new THREE_INSTANCE.LineBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.45,
        blending: THREE_INSTANCE.AdditiveBlending,
      })
    );
    portalGroup.add(spokeLines);

    // 12 Nodos celestiales en el perímetro exterior
    const nodeGeo = new THREE_INSTANCE.BufferGeometry();
    const nodePos = new Float32Array(spokeCount * 3);
    for (let i = 0; i < spokeCount; i++) {
      const ang = (i / spokeCount) * Math.PI * 2;
      nodePos[i * 3] = Math.cos(ang) * 0.575;
      nodePos[i * 3 + 1] = 0;
      nodePos[i * 3 + 2] = Math.sin(ang) * 0.575;
    }
    nodeGeo.setAttribute("position", new THREE_INSTANCE.BufferAttribute(nodePos, 3));
    const nodes = new THREE_INSTANCE.Points(
      nodeGeo,
      new THREE_INSTANCE.PointsMaterial({
        color: 0xffffff,
        size: 0.05,
        map: getSparkTexture(THREE_INSTANCE),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE_INSTANCE.AdditiveBlending,
      })
    );
    portalGroup.add(nodes);

    updaters.push((elapsed) => {
      // Rotaciones pausadas y solemnes
      outerRing.rotation.z = elapsed * 0.12 * sFactor;
      midRing.rotation.z = -elapsed * 0.18 * sFactor;
      innerRing.rotation.z = elapsed * 0.28 * sFactor;
      spokeLines.rotation.y = elapsed * 0.08 * sFactor;
      nodes.rotation.y = elapsed * 0.12 * sFactor;

      // Levitación suave y respiración vertical
      portalGroup.position.y = -0.15 + Math.sin(elapsed * 0.7 * sFactor) * 0.018;
      const shimm = 0.65 + Math.sin(elapsed * 1.5 * sFactor) * 0.2;
      outerRingMat.opacity = shimm;
      midRingMat.opacity = shimm * 0.85;
    });
  }

  // -------------------------------------------------------
  // 4. POLVO DE ESTRELLAS Y NEBULOSA CÓSMICA
  // Partículas ascendentes con deriva en vórtice helicoidal suave
  // -------------------------------------------------------
  if (activeEffects.includes("stardust")) {
    const starGroup = new THREE_INSTANCE.Group();
    root.add(starGroup);

    const count = 75;
    const starPos = new Float32Array(count * 3);
    const starRadii = new Float32Array(count);
    const starAngles = new Float32Array(count);
    const starHeights = new Float32Array(count);
    const starSpeeds = new Float32Array(count);
    const starPhases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      starRadii[i] = 0.2 + Math.random() * 0.5;
      starAngles[i] = Math.random() * Math.PI * 2;
      starHeights[i] = -0.4 + Math.random() * 1.2;
      starSpeeds[i] = 0.04 + Math.random() * 0.05;
      starPhases[i] = Math.random() * Math.PI * 2;

      starPos[i * 3] = Math.cos(starAngles[i]) * starRadii[i];
      starPos[i * 3 + 1] = starHeights[i];
      starPos[i * 3 + 2] = Math.sin(starAngles[i]) * starRadii[i];
    }

    const stardustGeo = new THREE_INSTANCE.BufferGeometry();
    stardustGeo.setAttribute(
      "position",
      new THREE_INSTANCE.BufferAttribute(starPos, 3)
    );

    const stardustMat = new THREE_INSTANCE.PointsMaterial({
      color: color,
      size: 0.045,
      map: getSparkTexture(THREE_INSTANCE),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const stardustPoints = new THREE_INSTANCE.Points(stardustGeo, stardustMat);
    starGroup.add(stardustPoints);

    updaters.push((elapsed, delta) => {
      const dt = Math.min(delta || 0.016, 0.05);
      const posAttr = stardustPoints.geometry.attributes.position;

      for (let i = 0; i < count; i++) {
        // Giro helicoidal pausado
        starAngles[i] += (0.28 + (0.7 - starRadii[i]) * 0.25) * dt * sFactor;
        starHeights[i] += starSpeeds[i] * dt * sFactor;

        // Reinicio suave al llegar al tope
        if (starHeights[i] > 0.85) {
          starHeights[i] = -0.45;
          starRadii[i] = 0.18 + Math.random() * 0.52;
        }

        const curRadius = starRadii[i] + Math.sin(elapsed * 1.5 * sFactor + starPhases[i]) * 0.025;
        const px = Math.cos(starAngles[i]) * curRadius;
        const py = starHeights[i];
        const pz = Math.sin(starAngles[i]) * curRadius;

        posAttr.setXYZ(i, px, py, pz);
      }
      posAttr.needsUpdate = true;
      stardustMat.opacity = 0.6 + Math.sin(elapsed * 2.2 * sFactor) * 0.25;
    });
  }

  // -------------------------------------------------------
  // 5. AURA DE FUEGO MÍSTICO Y RESCOLDOS LENTOS
  // -------------------------------------------------------
  if (activeEffects.includes("fire")) {
    const fireGroup = new THREE_INSTANCE.Group();
    root.add(fireGroup);

    const flameCount = 50;
    const flamePos = new Float32Array(flameCount * 3);
    const flameRadii = new Float32Array(flameCount);
    const flameAngles = new Float32Array(flameCount);
    const flameHeights = new Float32Array(flameCount);
    const flameSpeeds = new Float32Array(flameCount);
    const flameSeeds = new Float32Array(flameCount);

    for (let i = 0; i < flameCount; i++) {
      flameRadii[i] = Math.random() * 0.32;
      flameAngles[i] = Math.random() * Math.PI * 2;
      flameHeights[i] = -0.15 + Math.random() * 0.8;
      flameSpeeds[i] = 0.07 + Math.random() * 0.07;
      flameSeeds[i] = Math.random() * 100;

      flamePos[i * 3] = Math.cos(flameAngles[i]) * flameRadii[i];
      flamePos[i * 3 + 1] = flameHeights[i];
      flamePos[i * 3 + 2] = Math.sin(flameAngles[i]) * flameRadii[i];
    }

    const fireGeo = new THREE_INSTANCE.BufferGeometry();
    fireGeo.setAttribute(
      "position",
      new THREE_INSTANCE.BufferAttribute(flamePos, 3)
    );
    const fireMat = new THREE_INSTANCE.PointsMaterial({
      color: color,
      size: 0.07,
      map: getSparkTexture(THREE_INSTANCE),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const firePoints = new THREE_INSTANCE.Points(fireGeo, fireMat);
    fireGroup.add(firePoints);

    updaters.push((elapsed, delta) => {
      const dt = Math.min(delta || 0.016, 0.05);
      const posAttr = firePoints.geometry.attributes.position;

      for (let i = 0; i < flameCount; i++) {
        flameHeights[i] += flameSpeeds[i] * dt * sFactor;
        if (flameHeights[i] > 0.75) {
          flameHeights[i] = -0.15;
          flameRadii[i] = Math.random() * 0.28;
          flameAngles[i] = Math.random() * Math.PI * 2;
        }

        // Ondulación orgánica
        const sway = Math.sin(elapsed * 1.5 * sFactor + flameSeeds[i]) * 0.04;
        const curR = flameRadii[i] + sway;
        const px = Math.cos(flameAngles[i]) * curR;
        const py = flameHeights[i];
        const pz = Math.sin(flameAngles[i]) * curR;

        posAttr.setXYZ(i, px, py, pz);
      }
      posAttr.needsUpdate = true;
    });
  }

  // -------------------------------------------------------
  // 6. ONDA HOLOGRÁFICA RADAR
  // Doble onda expansiva con desaceleración cúbica fotorrealista
  // -------------------------------------------------------
  if (activeEffects.includes("shockwave")) {
    const waveGroup = new THREE_INSTANCE.Group();
    root.add(waveGroup);

    // Onda primaria
    const waveGeo1 = new THREE_INSTANCE.TorusGeometry(0.35, 0.012, 8, 48);
    const waveMat1 = new THREE_INSTANCE.MeshBasicMaterial({
      color: color,
      transparent: true,
      opacity: 0.85,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const waveMesh1 = new THREE_INSTANCE.Mesh(waveGeo1, waveMat1);
    waveMesh1.rotation.x = Math.PI / 2;
    waveGroup.add(waveMesh1);

    // Onda eco secundaria
    const waveGeo2 = new THREE_INSTANCE.TorusGeometry(0.32, 0.007, 8, 48);
    const waveMat2 = new THREE_INSTANCE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.6,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const waveMesh2 = new THREE_INSTANCE.Mesh(waveGeo2, waveMat2);
    waveMesh2.rotation.x = Math.PI / 2;
    waveGroup.add(waveMesh2);

    const waveCycleDuration = 4.2; // Slower, elegant radar period

    updaters.push((elapsed) => {
      const cycleTime = (elapsed * sFactor) % waveCycleDuration;
      const progress1 = cycleTime / waveCycleDuration;
      const easeScale1 = 0.15 + Math.pow(progress1, 0.65) * 2.4;

      waveMesh1.scale.set(easeScale1, easeScale1, easeScale1);
      waveMat1.opacity = Math.max(0, 0.85 * Math.pow(1 - progress1, 1.6));

      // Onda 2 con desfasaje
      const progress2 = Math.max(0, (cycleTime - 0.25) / waveCycleDuration);
      const easeScale2 = 0.15 + Math.pow(progress2, 0.65) * 2.3;
      waveMesh2.scale.set(easeScale2, easeScale2, easeScale2);
      waveMat2.opacity = Math.max(0, 0.55 * Math.pow(1 - progress2, 1.8));
    });
  }

  return {
    group: root,
    update: (elapsed: number, delta: number) => {
      for (const fn of updaters) fn(elapsed, delta);
    },
  };
}

function App() {
  const params = new URLSearchParams(window.location.search);
  const arMode = params.get("ar") === "true";
  const experienceId = params.get("id");

  // Parámetros de efectos AR en URL
  const urlEffects = (params.get("fx") || "")
    .split(",")
    .filter(Boolean);
  const urlEffectColor = params.get("fxc") || "#38bdf8";
  const urlEffectIntensity = parseFloat(params.get("fxi") || "1.0");
  const urlEffectSpeed = parseFloat(params.get("fxs") || "0.75");
  const urlFxScale = parseFloat(params.get("fxscl") || "1.0");
  const urlFxPosX = parseFloat(params.get("fxx") || "0.0");
  const urlFxPosY = parseFloat(params.get("fxy") || "0.0");
  const urlFxPosZ = parseFloat(params.get("fxz") || "0.0");
  const urlFxRotY = parseFloat(params.get("fxr") || "0.0");

  // Parámetros de Multi-Elementos en URL
  const rawItemsParam = params.get("items");
  let urlItems: ArContentItem[] = [];
  if (rawItemsParam) {
    try {
      urlItems = JSON.parse(decodeURIComponent(escape(atob(rawItemsParam))));
    } catch (e) {
      console.warn("No se pudieron parsear los items de la URL:", e);
    }
  }

  // Parámetros de Chroma Key y Targets
  const urlChromaEnabled = params.get("ck") === "1";
  const urlChromaColor = params.get("cc") || "#00ff00";
  const urlChromaSimilarity = parseFloat(params.get("cs") || "0.35");
  const urlChromaSmoothness = parseFloat(params.get("csm") || "0.10");
  const urlTargetCount = parseInt(params.get("tc") || "1", 10);

  // =====================================================
  // REFS
  // =====================================================
  const previewRef = useRef<HTMLDivElement>(null);
  const arRef = useRef<HTMLDivElement>(null);
  const modelTransformRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const boxHelperRef = useRef<THREE.BoxHelper | null>(null);
  const markerMeshRef = useRef<THREE.Mesh | null>(null);
  const effectsSystemRef = useRef<any>(null);
  const plasmaModelRef = useRef<any>(null);

  // =====================================================
  // DATOS BÁSICOS
  // =====================================================
  const rawUrlMode = params.get("mode");
  const urlMode = rawUrlMode ? (rawUrlMode as TrackingMode) : null;
  const urlPlasmaSize = parseFloat(params.get("pbs") || "15");

  const [name, setName] = useState("");
  const [trackingMode, setTrackingMode] = useState<TrackingMode>(urlMode || "2d");
  const [plasmaBallSizeCm, setPlasmaBallSizeCm] = useState(urlPlasmaSize || 15);
  const [showPlasmaRef, setShowPlasmaRef] = useState(true);
  const [directArPreview, setDirectArPreview] = useState(false);
  const [targetUrl, setTargetUrl] = useState("");
  const [markerUrl, setMarkerUrl] = useState("");

  // =====================================================
  // MULTI-ELEMENTOS / CAPAS AR (Permite subir varias cosas)
  // =====================================================
  const [arItems, setArItems] = useState<ArContentItem[]>([]);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);

  // =====================================================
  // ANIMACIONES MÁGICAS AR
  // =====================================================
  const [activeEffects, setActiveEffects] = useState<string[]>(
    urlEffects.length > 0 ? urlEffects : ["atoms", "lightning"]
  );
  const [effectColor, setEffectColor] = useState(urlEffectColor);
  const [effectIntensity, setEffectIntensity] = useState(urlEffectIntensity);
  const [effectSpeed, setEffectSpeed] = useState(urlEffectSpeed);

  // Transformación y ajuste independiente de la Animación Mágica
  const [fxScale, setFxScale] = useState(urlFxScale);
  const [fxPosX, setFxPosX] = useState(urlFxPosX);
  const [fxPosY, setFxPosY] = useState(urlFxPosY);
  const [fxPosZ, setFxPosZ] = useState(urlFxPosZ);
  const [fxRotY, setFxRotY] = useState(urlFxRotY);

  // Pestaña activa en el panel de calibración 3D ("plasma" = bola de plasma, "item" = cosas subidas, "fx" = animación mágica)
  const [adjustTarget, setAdjustTarget] = useState<"item" | "fx" | "plasma">(
    urlMode === "plasma" ? "plasma" : "item"
  );

  // =====================================================
  // ARCHIVOS Y MÚLTIPLES FOTOS DEL OBJETO 3D
  // =====================================================
  const [markerFile, setMarkerFile] = useState<File | null>(null);
  const [objectImages, setObjectImages] = useState<File[]>([]);
  const [targetFile, setTargetFile] = useState<File | null>(null);

  // =====================================================
  // COMPILADOR MINDAR
  // =====================================================
  const [compiling, setCompiling] = useState(false);
  const [compileProgress, setCompileProgress] = useState(0);
  const [compileSuccess, setCompileSuccess] = useState(false);
  const [compilerError, setCompilerError] = useState("");

  // =====================================================
  // VISUALIZADOR DE TAMAÑO Y DIMENSIONES
  // =====================================================
  const [realObjectSizeCm, setRealObjectSizeCm] = useState(15);
  const [objectDimensions, setObjectDimensions] = useState<{
    width: number;
    height: number;
    depth: number;
  }>({ width: 1, height: 1, depth: 1 });

  const [showGrid, setShowGrid] = useState(true);
  const [showBoundingBox, setShowBoundingBox] = useState(true);
  const [showMarkerGuide, setShowMarkerGuide] = useState(false);
  const [backgroundMode, setBackgroundMode] =
    useState<BackgroundMode>("checkerboard");

  // =====================================================
  // ESTADOS GENERALES
  // =====================================================
  const [loading, setLoading] = useState(false);
  const [qr, setQr] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [arStarted, setArStarted] = useState(false);
  const [arError, setArError] = useState("");

  // Obtener item activo
  const activeItem =
    arItems.find((it) => it.id === activeItemId) || arItems[0] || null;

  // =====================================================
  // TOGGLE EFECTO MÁGICO
  // =====================================================
  const toggleMagicEffect = (effectId: string) => {
    setActiveEffects((prev) =>
      prev.includes(effectId)
        ? prev.filter((id) => id !== effectId)
        : [...prev, effectId]
    );
  };

  // =====================================================
  // AGREGAR UNO O MÚLTIPLES ELEMENTOS A LA ESCENA AR
  // =====================================================
  const addArItemsFromFiles = (files: File[]) => {
    if (!files || files.length === 0) return;
    setArItems((prev) => {
      let lastId = "";
      const newItems: ArContentItem[] = files.map((file, idx) => {
        const url = URL.createObjectURL(file);
        const ext = file.name.split(".").pop()?.toLowerCase();
        const isGlb = ext === "glb" || ext === "gltf";
        const isVid = ext === "mp4" || ext === "webm" || ext === "mov";
        const isGif = ext === "gif";
        const type: AssetType = isGlb
          ? "glb"
          : isVid
          ? "video"
          : isGif
          ? "gif"
          : "image";
        const id =
          "item_" +
          Date.now() +
          "_" +
          idx +
          "_" +
          Math.random().toString(36).substr(2, 4);
        lastId = id;
        return {
          id,
          name: file.name,
          file,
          url,
          type,
          x: (prev.length + idx) % 2 === 0 ? 0 : 0.15,
          y: (prev.length + idx) * 0.2,
          z: 0,
          scale: 1,
          rx: 0,
          ry: 0,
          rz: 0,
          chromaEnabled: false,
          chromaColor: "#00ff00",
          chromaSimilarity: 0.35,
          chromaSmoothness: 0.1,
        };
      });
      if (lastId) setActiveItemId(lastId);
      return [...prev, ...newItems];
    });
  };

  // Actualizar un elemento existente
  const updateActiveItem = (updates: Partial<ArContentItem>) => {
    if (!activeItem) return;
    setArItems((prev) =>
      prev.map((it) => (it.id === activeItem.id ? { ...it, ...updates } : it))
    );
  };

  // Eliminar un elemento
  const removeArItem = (id: string) => {
    setArItems((prev) => prev.filter((it) => it.id !== id));
    if (activeItemId === id) {
      const remaining = arItems.filter((it) => it.id !== id);
      setActiveItemId(remaining.length > 0 ? remaining[0].id : null);
    }
  };

  // =====================================================
  // EFECTO: MARCADOR LOCAL
  // =====================================================
  useEffect(() => {
    if (!markerFile) {
      if (objectImages.length > 0) {
        const url = URL.createObjectURL(objectImages[0]);
        setMarkerUrl(url);
        return () => URL.revokeObjectURL(url);
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setMarkerUrl(reader.result);
      }
    };
    reader.readAsDataURL(markerFile);
  }, [markerFile, objectImages]);

  // Sincronizar archivo .mind local como targetUrl para pruebas instantáneas
  useEffect(() => {
    if (targetFile) {
      const url = URL.createObjectURL(targetFile);
      setTargetUrl(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [targetFile]);

  // =====================================================
  // EFECTO: CARGAR EXPERIENCIA DESDE SUPABASE (MODO AR)
  // =====================================================
  useEffect(() => {
    if (!arMode || !experienceId) return;

    const loadExperience = async () => {
      setLoading(true);

      const { data, error } = await supabase
        .from("experiences")
        .select("*")
        .eq("id", experienceId)
        .single();

      if (error) {
        console.error(error);
        setArError(error.message);
        setLoading(false);
        return;
      }

      if (!data) {
        setArError("Experiencia no encontrada.");
        setLoading(false);
        return;
      }

      setName(data.name || "");
      setTargetUrl(data.target_url || "");
      setMarkerUrl(data.marker_url || "");

      // Si vienen items serializados en la URL
      if (rawItemsParam !== null) {
        setArItems(urlItems);
        setActiveItemId(urlItems.length > 0 ? urlItems[0].id : null);
      } else if (
        data.asset_url &&
        data.asset_url !== data.marker_url &&
        data.asset_type !== "none"
      ) {
        // Fallback elemento único desde DB (solo si es un contenido real, no la foto/marcador de guía)
        const legacyItem: ArContentItem = {
          id: "legacy_asset",
          name: "Contenido AR",
          url: data.asset_url,
          type: (data.asset_type as AssetType) || "image",
          scale: data.scale ?? 1,
          x: data.pos_x ?? 0,
          y: data.pos_y ?? 0,
          z: data.pos_z ?? 0,
          rx: data.rot_x ?? 0,
          ry: data.rot_y ?? 0,
          rz: data.rot_z ?? 0,
          chromaEnabled: urlChromaEnabled,
          chromaColor: urlChromaColor,
          chromaSimilarity: urlChromaSimilarity,
          chromaSmoothness: urlChromaSmoothness,
        };
        setArItems([legacyItem]);
        setActiveItemId(legacyItem.id);
      } else {
        setArItems([]);
        setActiveItemId(null);
      }

      // Efectos mágicos desde URL si existen
      if (urlEffects.length > 0) {
        setActiveEffects(urlEffects);
        setEffectColor(urlEffectColor);
        setEffectIntensity(urlEffectIntensity);
        setEffectSpeed(urlEffectSpeed);
        setFxScale(urlFxScale);
        setFxPosX(urlFxPosX);
        setFxPosY(urlFxPosY);
        setFxPosZ(urlFxPosZ);
        setFxRotY(urlFxRotY);
      }

      setLoading(false);
    };

    loadExperience();
  }, [arMode, experienceId]);

  // =====================================================
  // COMPILAR MÚLTIPLES FOTOS A .MIND AUTOMÁTICAMENTE
  // =====================================================
  const compileObjectToMind = async () => {
    const imagesToProcess =
      trackingMode === "3d"
        ? objectImages
        : markerFile
        ? [markerFile]
        : [];

    if (imagesToProcess.length === 0) {
      alert("Seleccioná al menos una imagen para compilar el reconocimiento.");
      return;
    }

    setCompiling(true);
    setCompileProgress(0);
    setCompileSuccess(false);
    setCompilerError("");

    try {
      const CompilerClass = await loadMindARCompilerClass();

      if (!CompilerClass) {
        throw new Error(
          "No se pudo cargar el compilador de MindAR debido a restricciones de red o CDN. Podés subir un archivo .mind directamente o usar el compilador oficial web."
        );
      }

      const compiler = new CompilerClass();

      // Cargar imágenes como HTMLImageElement y optimizarlas para reconocimiento del objeto real
      const htmlImages = await Promise.all(
        imagesToProcess.map(
          (file) =>
            new Promise<HTMLImageElement>((resolve, reject) => {
              const rawImg = new Image();
              rawImg.crossOrigin = "anonymous";
              rawImg.onload = () => {
                try {
                  // Normalizar resolución y realzar contraste para objetos físicos reales
                  const maxDim = 1024;
                  let w = rawImg.width;
                  let h = rawImg.height;
                  if (w > maxDim || h > maxDim) {
                    if (w > h) {
                      h = Math.round((h * maxDim) / w);
                      w = maxDim;
                    } else {
                      w = Math.round((w * maxDim) / h);
                      h = maxDim;
                    }
                  }
                  const canvas = document.createElement("canvas");
                  canvas.width = w;
                  canvas.height = h;
                  const ctx = canvas.getContext("2d");
                  if (ctx) {
                    ctx.filter = "contrast(1.2) brightness(1.05)";
                    ctx.drawImage(rawImg, 0, 0, w, h);
                    const processedImg = new Image();
                    processedImg.onload = () => resolve(processedImg);
                    processedImg.onerror = () => resolve(rawImg);
                    processedImg.src = canvas.toDataURL("image/jpeg", 0.92);
                    return;
                  }
                } catch (e) {
                  // Fallback directo
                }
                resolve(rawImg);
              };
              rawImg.onerror = () =>
                reject(
                  new Error(`Error al decodificar la imagen: ${file.name}`)
                );
              rawImg.src = URL.createObjectURL(file);
            })
        )
      );

      // Compilación con progreso en tiempo real
      await compiler.compileImageTargets(
        htmlImages,
        (progress: number) => {
          setCompileProgress(Math.round(progress * 100));
        }
      );

      const exportedBuffer = await compiler.exportData();

      htmlImages.forEach((img) => URL.revokeObjectURL(img.src));

      const blob = new Blob([exportedBuffer], {
        type: "application/octet-stream",
      });

      const safeName = (name.trim() || "objeto_3d").replace(
        /[^a-zA-Z0-9_-]/g,
        "_"
      );
      const generatedMind = new File(
        [blob],
        `${safeName}_targets.mind`,
        { type: "application/octet-stream" }
      );

      setTargetFile(generatedMind);
      setCompileSuccess(true);

      if (!markerFile && imagesToProcess.length > 0) {
        setMarkerFile(imagesToProcess[0]);
      }
    } catch (err: any) {
      console.error("Error compilando MindAR:", err);
      setCompilerError(err?.message || "Ocurrió un error al compilar.");
    } finally {
      setCompiling(false);
    }
  };

  // =====================================================
  // SUBIR ARCHIVO A SUPABASE STORAGE
  // =====================================================
  const uploadFile = async (file: File, folder: string) => {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${folder}/${Date.now()}_${safeName}`;

    const { data, error } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, {
        upsert: true,
        contentType: file.type || "application/octet-stream",
      });

    if (error) throw error;

    const { data: publicData } = supabase.storage
      .from(BUCKET)
      .getPublicUrl(data.path);

    return publicData.publicUrl;
  };

  // =====================================================
  // CREAR EXPERIENCIA Y GENERAR QR CON MULTI-ELEMENTOS
  // =====================================================
  const createExperience = async () => {
    if (!name.trim()) {
      alert("Ingresá un nombre para la experiencia.");
      return;
    }

    if (trackingMode !== "plasma") {
      const primaryMarker =
        markerFile || (objectImages.length > 0 ? objectImages[0] : null);

      if (!primaryMarker) {
        alert("Cargá la imagen o fotos del objeto.");
        return;
      }

      if (!targetFile) {
        alert(
          "Falta el archivo de reconocimiento .mind. Compilalo automáticamente o subí uno existente."
        );
        return;
      }
    }

    if (arItems.length === 0 && activeEffects.length === 0) {
      alert(
        "Agregá al menos un elemento de contenido (video, imagen, 3D) o activá una animación mágica."
      );
      return;
    }

    setLoading(true);

    try {
      let marker = "";
      let target = "";
      if (trackingMode === "plasma") {
        marker = "plasma_universal_marker";
        target = "plasma_universal_target";
      } else {
        const primaryMarker =
          markerFile || (objectImages.length > 0 ? objectImages[0] : null);
        if (primaryMarker) marker = await uploadFile(primaryMarker, "markers");
        if (targetFile) target = await uploadFile(targetFile, "targets");
      }

      // Subir cada archivo de la lista de elementos
      const uploadedItems: ArContentItem[] = await Promise.all(
        arItems.map(async (item) => {
          let itemUrl = item.url;
          if (item.file) {
            itemUrl = await uploadFile(item.file, "assets");
          }
          return {
            ...item,
            file: null,
            url: itemUrl,
          };
        })
      );

      // Guardar en Supabase para compatibilidad con el esquema
      const primaryItem = uploadedItems[0];
      const mainAssetUrl = primaryItem ? primaryItem.url : "";
      const mainAssetType = primaryItem ? primaryItem.type : "none";

      const { data, error } = await supabase
        .from("experiences")
        .insert({
          name,
          marker_url: marker,
          target_url: target,
          asset_url: mainAssetUrl,
          asset_type: mainAssetType,
          scale: primaryItem ? primaryItem.scale : 1,
          pos_x: primaryItem ? primaryItem.x : 0,
          pos_y: primaryItem ? primaryItem.y : 0,
          pos_z: primaryItem ? primaryItem.z : 0,
          rot_x: primaryItem ? primaryItem.rx : 0,
          rot_y: primaryItem ? primaryItem.ry : 0,
          rot_z: primaryItem ? primaryItem.rz : 0,
        })
        .select()
        .single();

      if (error) throw error;

      const targetCount =
        trackingMode === "3d" && objectImages.length > 0
          ? objectImages.length
          : 1;

      // Armar query params con multi-elementos y efectos
      const queryParts = [
        `ar=true`,
        `id=${data.id}`,
        `tc=${targetCount}`,
        `mode=${trackingMode}`,
      ];

      if (trackingMode === "plasma") {
        queryParts.push(`pbs=${plasmaBallSizeCm}`);
      }

      if (uploadedItems.length > 0) {
        const encodedItems = btoa(
          unescape(encodeURIComponent(JSON.stringify(uploadedItems)))
        );
        queryParts.push(`items=${encodeURIComponent(encodedItems)}`);
      } else {
        queryParts.push(`items=`);
      }

      if (activeEffects.length > 0) {
        queryParts.push(`fx=${activeEffects.join(",")}`);
        queryParts.push(`fxc=${encodeURIComponent(effectColor)}`);
        queryParts.push(`fxi=${effectIntensity}`);
        queryParts.push(`fxs=${effectSpeed}`);
        queryParts.push(`fxscl=${fxScale}`);
        queryParts.push(`fxx=${fxPosX}`);
        queryParts.push(`fxy=${fxPosY}`);
        queryParts.push(`fxz=${fxPosZ}`);
        queryParts.push(`fxr=${fxRotY}`);
      }

      const url = `${window.location.origin}${
        window.location.pathname
      }?${queryParts.join("&")}`;

      setQr(url);
      setMarkerUrl(marker);
      setTargetUrl(target);
      setArItems(uploadedItems);

      alert(
        "🎉 ¡Experiencia creada correctamente con múltiples elementos y animaciones mágicas! Escaneá el código QR."
      );
    } catch (error: any) {
      console.error(error);
      alert(error?.message || "No se pudo crear la experiencia.");
    } finally {
      setLoading(false);
    }
  };

  // =====================================================
  // APLICAR SHADER CHROMA KEY EN MATERIALES THREE.JS
  // =====================================================
  const applyChromaShader = (
    material: THREE.MeshBasicMaterial,
    enabled: boolean,
    hexColor: string,
    similarity: number,
    smoothness: number
  ) => {
    const color = new THREE.Color(hexColor);
    material.transparent = true;
    material.alphaTest = 0.001;
    material.depthWrite = false;

    material.onBeforeCompile = (shader: any) => {
      material.userData.chromaUniforms = shader.uniforms;
      shader.uniforms.uChromaEnabled = { value: enabled ? 1.0 : 0.0 };
      shader.uniforms.uChromaColor = {
        value: new THREE.Vector3(color.r, color.g, color.b),
      };
      shader.uniforms.uChromaSimilarity = { value: similarity };
      shader.uniforms.uChromaSmoothness = { value: smoothness };

      shader.fragmentShader =
        `
        uniform float uChromaEnabled;
        uniform vec3 uChromaColor;
        uniform float uChromaSimilarity;
        uniform float uChromaSmoothness;
      ` + shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
        #include <map_fragment>
        if (uChromaEnabled > 0.5) {
          float diff = distance(diffuseColor.rgb, uChromaColor);
          float alpha = smoothstep(uChromaSimilarity, uChromaSimilarity + uChromaSmoothness, diff);
          diffuseColor.a *= alpha;
          if (diffuseColor.a < 0.01) discard;
        }
        `
      );
    };

    material.needsUpdate = true;
  };

  // Clave de estructura de elementos para evitar reconstruir la escena cuando solo cambian sliders
  const itemsStructureKey = arItems
    .map((it) => `${it.id}:${it.type}:${it.url}`)
    .join("|");
  const activeEffectsKey = activeEffects.join(",");

  // =====================================================
  // VISOR 3D / EDITOR VISUAL EN TIEMPO REAL
  // =====================================================
  useEffect(() => {
    if (arMode || !previewRef.current) return;

    const container = previewRef.current;
    container.innerHTML = "";

    // 1. Escena
    const scene = new THREE.Scene();
    if (backgroundMode === "dark") {
      scene.background = new THREE.Color(0x020617);
    } else if (backgroundMode === "light") {
      scene.background = new THREE.Color(0xf1f5f9);
    } else {
      scene.background = null;
    }

    // 2. Cámara
    const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 100);
    camera.position.set(0, 1.5, 4);
    cameraRef.current = camera;

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setSize(container.clientWidth || 1, container.clientHeight || 1);
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);

    // 4. Controles orbitales
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.rotateSpeed = 0.7;
    controls.zoomSpeed = 0.8;
    controls.minDistance = 0.2;
    controls.maxDistance = 30;
    controlsRef.current = controls;

    // 5. Luces
    const ambient = new THREE.AmbientLight(0xffffff, 2.2);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 2.0);
    dirLight.position.set(3, 5, 5);
    dirLight.castShadow = true;
    scene.add(dirLight);

    // 6. Cuadrícula métrica
    const grid = new THREE.GridHelper(10, 20, 0x6366f1, 0x334155);
    grid.position.y = -0.01;
    grid.visible = showGrid;
    scene.add(grid);

    // 7. Grupo del Marcador
    const markerGroup = new THREE.Group();
    scene.add(markerGroup);

    // 8. Grupo contenedor de elementos
    const itemsGroup = new THREE.Group();
    markerGroup.add(itemsGroup);
    modelTransformRef.current = itemsGroup;

    // 9. Cargar Marcador como Referencia Visual (Opcional, desactivado por defecto)
    if (markerUrl) {
      const textureLoader = new THREE.TextureLoader();
      textureLoader.load(markerUrl, (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        const aspect = texture.image.width / texture.image.height;
        let w = 2;
        let h = 2;
        if (aspect >= 1) {
          h = 2 / aspect;
        } else {
          w = 2 * aspect;
        }

        const geo = new THREE.PlaneGeometry(w, h);
        const mat = new THREE.MeshBasicMaterial({
          map: texture,
          transparent: true,
          opacity: 0.5,
          side: THREE.DoubleSide,
          depthWrite: false,
        });

        const markerMesh = new THREE.Mesh(geo, mat);
        markerMesh.name = "MARKER_GUIDE_MESH";
        markerMesh.position.set(0, 0, -0.05);
        markerMesh.visible = showMarkerGuide; // Desactivado por defecto
        markerMeshRef.current = markerMesh;
        markerGroup.add(markerMesh);
      });
    }

    // 9b. Cargar Bola de Plasma 3D Interactiva como Referencia Visual
    let plasmaModelObj: any = null;
    if (trackingMode === "plasma" && showPlasmaRef) {
      plasmaModelObj = create3DPlasmaBallModel(THREE, plasmaBallSizeCm);
      plasmaModelRef.current = plasmaModelObj;
      markerGroup.add(plasmaModelObj.group);
    }

    // Helper para actualizar dimensiones
    const updateDimensionsFromObject = (obj: THREE.Object3D) => {
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      setObjectDimensions({
        width: Math.max(0.01, size.x),
        height: Math.max(0.01, size.y),
        depth: Math.max(0.01, size.z),
      });

      if (boxHelperRef.current) {
        scene.remove(boxHelperRef.current);
      }
      const helper = new THREE.BoxHelper(itemsGroup, 0x38bdf8);
      helper.visible = showBoundingBox;
      scene.add(helper);
      boxHelperRef.current = helper;
    };

    // 10. CARGAR CADA UNO DE LOS MULTI-ELEMENTOS
    const videoElementsToClean: HTMLVideoElement[] = [];
    const gifPlayersToClean: { stop: () => void }[] = [];

    arItems.forEach((item, idx) => {
      // Ignorar si por error coincide con la foto/marcador de guía
      if (item.url === markerUrl) return;

      let itemPosX = item.x;
      let itemPosY = item.y;
      let itemPosZ = item.z;
      let itemScaleVal = item.scale;

      // En modo bola de plasma, distribuir automáticamente todo alrededor de la bola
      if (trackingMode === "plasma") {
        const n = arItems.length;
        const orbitRadius = 0.58;
        if (n === 1) {
          itemPosX = item.x !== 0 ? item.x : 0;
          itemPosY = item.y !== 0 ? item.y : 0.46;
          itemPosZ = item.z !== 0 ? item.z : 0.15;
          itemScaleVal = item.scale * 0.48;
        } else {
          const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
          itemPosX = Math.cos(angle) * orbitRadius + (item.x ? item.x * 0.15 : 0);
          itemPosY = Math.sin(angle) * 0.35 + (item.y ? item.y * 0.15 : 0);
          itemPosZ = Math.sin(angle) * 0.20 + 0.12 + (item.z ? item.z * 0.15 : 0);
          itemScaleVal = item.scale * Math.min(0.44, 0.95 / Math.sqrt(n));
        }
      }

      const itemGroup = new THREE.Group();
      itemGroup.name = item.id;
      itemGroup.position.set(itemPosX, itemPosY, itemPosZ);
      itemGroup.scale.set(itemScaleVal, itemScaleVal, itemScaleVal);
      itemGroup.rotation.set(
        THREE.MathUtils.degToRad(item.rx),
        THREE.MathUtils.degToRad(item.ry),
        THREE.MathUtils.degToRad(item.rz)
      );
      itemsGroup.add(itemGroup);

      if (item.type === "glb") {
        const loader = new GLTFLoader();
        loader.load(
          item.url,
          (gltf) => {
            const model = gltf.scene;
            model.traverse((child: any) => {
              if (child.isMesh && child.material) {
                child.material.side = THREE.DoubleSide;
              }
            });

            const box = new THREE.Box3().setFromObject(model);
            const center = box.getCenter(new THREE.Vector3());
            const size = box.getSize(new THREE.Vector3());
            model.position.sub(center);

            const maxSize = Math.max(size.x, size.y, size.z);
            if (maxSize > 0) {
              model.scale.setScalar(1 / maxSize);
            }

            itemGroup.add(model);
            updateDimensionsFromObject(itemsGroup);
          },
          undefined,
          (err) => console.error("Error GLB:", err)
        );
      } else if (item.type === "video") {
        const video = document.createElement("video");
        video.src = item.url;
        video.crossOrigin = "anonymous";
        video.muted = true;
        video.loop = true;
        video.playsInline = true;
        video.autoplay = true;
        video.setAttribute("playsinline", "true");
        video.setAttribute("muted", "true");
        videoElementsToClean.push(video);

        video.addEventListener("loadedmetadata", () => {
          const aspect = (video.videoWidth || 16) / (video.videoHeight || 9);
          const w = aspect >= 1 ? 1 : aspect;
          const h = aspect >= 1 ? 1 / aspect : 1;

          const texture = new THREE.VideoTexture(video);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.minFilter = THREE.LinearFilter;
          texture.magFilter = THREE.LinearFilter;

          const material = new THREE.MeshBasicMaterial({
            map: texture,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            alphaTest: 0.005,
          });

          applyChromaShader(
            material,
            item.chromaEnabled,
            item.chromaColor,
            item.chromaSimilarity,
            item.chromaSmoothness
          );

          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
          itemGroup.add(mesh);
          updateDimensionsFromObject(itemsGroup);

          video.play().catch(() => {});
        });

        video.load();
      } else if (item.type === "gif") {
        const gifPlayer = createGifTexture(THREE, item.url, (texture, w, h) => {
          const aspect = (w || 1) / (h || 1);
          const planeW = aspect >= 1 ? 1 : aspect;
          const planeH = aspect >= 1 ? 1 / aspect : 1;

          const material = new THREE.MeshBasicMaterial({
            map: texture,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            alphaTest: 0.005,
          });

          applyChromaShader(
            material,
            item.chromaEnabled,
            item.chromaColor,
            item.chromaSimilarity,
            item.chromaSmoothness
          );

          const mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(planeW, planeH),
            material
          );
          itemGroup.add(mesh);
          updateDimensionsFromObject(itemsGroup);
        });
        gifPlayersToClean.push(gifPlayer);
      } else {
        const loader = new THREE.TextureLoader();
        loader.load(item.url, (texture) => {
          texture.colorSpace = THREE.SRGBColorSpace;
          const aspect = texture.image.width / texture.image.height;
          const w = aspect >= 1 ? 1 : aspect;
          const h = aspect >= 1 ? 1 / aspect : 1;

          const material = new THREE.MeshBasicMaterial({
            map: texture,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            alphaTest: 0.005,
          });

          applyChromaShader(
            material,
            item.chromaEnabled,
            item.chromaColor,
            item.chromaSimilarity,
            item.chromaSmoothness
          );

          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
          itemGroup.add(mesh);
          updateDimensionsFromObject(itemsGroup);
        });
      }
    });

    // 11. Adjuntar Animaciones Mágicas en el Visor 3D
    if (activeEffects.length > 0) {
      const magicEffectsSystem = createMagicEffectsSystem(
        THREE,
        activeEffects,
        effectColor,
        effectIntensity,
        effectSpeed
      );
      magicEffectsSystem.group.name = "MAGIC_EFFECTS_CONTAINER";
      magicEffectsSystem.group.scale.set(fxScale, fxScale, fxScale);
      magicEffectsSystem.group.position.set(fxPosX, fxPosY, fxPosZ);
      magicEffectsSystem.group.rotation.y = THREE.MathUtils.degToRad(fxRotY);
      itemsGroup.add(magicEffectsSystem.group);
      effectsSystemRef.current = magicEffectsSystem;
    }

    // 12. Redimensionar
    const handleResize = () => {
      const width = Math.max(container.clientWidth, 1);
      const height = Math.max(container.clientHeight, 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // 13. Bucle de animación
    let reqId = 0;
    const startTime = performance.now() * 0.001;
    let lastTime = startTime;

    const animate = () => {
      reqId = requestAnimationFrame(animate);
      const now = performance.now() * 0.001;
      const elapsed = now - startTime;
      const delta = now - lastTime;
      lastTime = now;

      if (effectsSystemRef.current) {
        effectsSystemRef.current.update(elapsed, delta);
      }
      if (plasmaModelObj?.update) {
        plasmaModelObj.update(elapsed);
      }

      controls.update();
      if (boxHelperRef.current && showBoundingBox) {
        boxHelperRef.current.update();
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(reqId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.dispose();
      videoElementsToClean.forEach((v) => {
        v.pause();
        v.removeAttribute("src");
        v.load();
      });
      gifPlayersToClean.forEach((p) => p.stop());
      if (plasmaModelObj?.group) {
        plasmaModelObj.group.traverse((c: any) => {
          if (c.geometry) c.geometry.dispose();
          if (c.material) {
            if (Array.isArray(c.material)) c.material.forEach((m: any) => m.dispose());
            else c.material.dispose();
          }
        });
        plasmaModelObj.group.removeFromParent();
      }
      plasmaModelRef.current = null;
      modelTransformRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      effectsSystemRef.current = null;
      container.innerHTML = "";
    };
  }, [
    arMode,
    itemsStructureKey,
    markerUrl,
    backgroundMode,
    showGrid,
    showPlasmaRef,
    plasmaBallSizeCm,
    trackingMode,
    activeEffectsKey,
    effectColor,
  ]);

  // =====================================================
  // ACTUALIZACIÓN DE TRANSFORMACIONES DE ITEMS EN VIVO (SIN REINICIAR ESCENA)
  // =====================================================
  useEffect(() => {
    if (!modelTransformRef.current) return;
    arItems.forEach((item) => {
      const targetGroup = modelTransformRef.current?.getObjectByName(
        item.id
      ) as THREE.Group | undefined;

      if (targetGroup) {
        targetGroup.scale.set(item.scale, item.scale, item.scale);
        targetGroup.position.set(item.x, item.y, item.z);
        targetGroup.rotation.set(
          THREE.MathUtils.degToRad(item.rx),
          THREE.MathUtils.degToRad(item.ry),
          THREE.MathUtils.degToRad(item.rz)
        );

        // Actualizar uniforms de Chroma Key en tiempo real
        targetGroup.traverse((child: any) => {
          if (child.isMesh && child.material) {
            const uniforms = child.material.userData?.chromaUniforms;
            if (uniforms) {
              const col = new THREE.Color(item.chromaColor);
              if (uniforms.uChromaColor) uniforms.uChromaColor.value.set(col.r, col.g, col.b);
              if (uniforms.uChromaSimilarity) uniforms.uChromaSimilarity.value = item.chromaSimilarity;
              if (uniforms.uChromaSmoothness) uniforms.uChromaSmoothness.value = item.chromaSmoothness;
              if (uniforms.uChromaEnabled) uniforms.uChromaEnabled.value = item.chromaEnabled ? 1.0 : 0.0;
            }
          }
        });
      }
    });

    if (boxHelperRef.current && showBoundingBox) {
      boxHelperRef.current.update();
    }
  }, [arItems, showBoundingBox]);

  // =====================================================
  // ACTUALIZACIÓN DE TRANSFORMACIONES DE LA ANIMACIÓN MÁGICA EN VIVO
  // =====================================================
  useEffect(() => {
    if (effectsSystemRef.current?.group) {
      effectsSystemRef.current.group.scale.set(fxScale, fxScale, fxScale);
      effectsSystemRef.current.group.position.set(fxPosX, fxPosY, fxPosZ);
      effectsSystemRef.current.group.rotation.y = THREE.MathUtils.degToRad(fxRotY);
    }
  }, [fxScale, fxPosX, fxPosY, fxPosZ, fxRotY]);

  // =====================================================
  // CAJA 3D HELPER VISIBILIDAD EN TIEMPO REAL
  // =====================================================
  useEffect(() => {
    if (boxHelperRef.current) {
      boxHelperRef.current.visible = showBoundingBox;
    }
  }, [showBoundingBox]);

  // =====================================================
  // IMAGEN GUÍA / MARCADOR VISIBILIDAD EN TIEMPO REAL
  // =====================================================
  useEffect(() => {
    if (markerMeshRef.current) {
      markerMeshRef.current.visible = showMarkerGuide;
    }
  }, [showMarkerGuide]);

  // =====================================================
  // CONTROL DE VISTAS DE CÁMARA (PREAJUSTES)
  // =====================================================
  const setCameraView = (view: "perspective" | "front" | "top" | "side") => {
    if (!controlsRef.current || !cameraRef.current) return;
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;

    if (view === "front") {
      cam.position.set(0, 0, 4);
    } else if (view === "top") {
      cam.position.set(0, 4, 0.001);
    } else if (view === "side") {
      cam.position.set(4, 0, 0);
    } else {
      cam.position.set(0, 1.5, 4);
    }

    ctrl.target.set(0, 0, 0);
    ctrl.update();
  };

  // =====================================================
  // MOTOR DE REALIDAD AUMENTADA (A-FRAME + MINDAR / WEBAR PLASMA)
  // =====================================================
  useEffect(() => {
    const isArActive = arMode || directArPreview;
    const isPlasmaAR = trackingMode === "plasma" || (arMode && urlMode === "plasma");

    if (
      !isArActive ||
      !arStarted ||
      (!targetUrl && !isPlasmaAR) ||
      (arItems.length === 0 && activeEffects.length === 0) ||
      !arRef.current
    ) {
      return;
    }

    let stopped = false;

    const startAR = async () => {
      try {
        setArError("");

        if (!navigator?.mediaDevices?.getUserMedia) {
          throw new Error("Tu navegador no soporta acceso a la cámara o requiere una conexión segura (HTTPS/localhost).");
        }

        // Filtrar el aviso cosmético de múltiples instancias de Three.js entre Vite y A-Frame
        if (!(window as any).__THREE_WARN_FILTERED__) {
          (window as any).__THREE_WARN_FILTERED__ = true;
          const origWarn = console.warn;
          console.warn = function (...args: any[]) {
            if (
              typeof args[0] === "string" &&
              args[0].includes("Multiple instances of Three.js")
            ) {
              return;
            }
            origWarn.apply(console, args);
          };
        }

        // 1. Cargar A-Frame
        await loadScript(AFRAME_URL);
        const AFRAME = window.AFRAME;
        if (!AFRAME) throw new Error("A-Frame no se pudo cargar.");

        // 2. Registrar componente de Efectos Mágicos en A-Frame
        if (!AFRAME.components?.["ar-magic-effects"]) {
          AFRAME.registerComponent("ar-magic-effects", {
            schema: {
              effects: { type: "string", default: "" },
              color: { type: "string", default: "#38bdf8" },
              intensity: { type: "number", default: 1.0 },
              speed: { type: "number", default: 0.75 },
            },
            init() {
              const self = this as any;
              const THREE_AR = (window.AFRAME as any).THREE;
              const effList = self.data.effects.split(",").filter(Boolean);

              if (effList.length > 0) {
                self.system = createMagicEffectsSystem(
                  THREE_AR,
                  effList,
                  self.data.color,
                  self.data.intensity,
                  self.data.speed || 0.75
                );
                self.el.object3D.add(self.system.group);
              }
            },
            tick(time: number, timeDelta: number) {
              const self = this as any;
              if (self.system) {
                const elapsed = (time || 0) * 0.001;
                const delta = (timeDelta || 16) * 0.001;
                self.system.update(elapsed, delta);
              }
            },
          });
        }

        // 3. Registrar componente de video AR con soporte de transparencia y Chroma Key
        if (!AFRAME.components?.["ar-video"]) {
          AFRAME.registerComponent("ar-video", {
            schema: {
              src: { type: "string" },
              chromaEnabled: { type: "boolean", default: false },
              chromaColor: { type: "string", default: "#00ff00" },
              chromaSimilarity: { type: "number", default: 0.35 },
              chromaSmoothness: { type: "number", default: 0.1 },
            },

            init() {
              const self = this as any;
              self.video = document.createElement("video");
              self.video.crossOrigin = "anonymous";
              self.video.muted = true;
              self.video.loop = true;
              self.video.playsInline = true;
              self.video.autoplay = false;
              self.video.preload = "auto";
              self.video.setAttribute("playsinline", "true");
              self.video.setAttribute("webkit-playsinline", "true");
              self.video.setAttribute("muted", "true");

              self.mesh = null;
              self.pendingPlay = false;

              self.build = () => {
                if (self.mesh || !self.video.videoWidth) return;

                const w = self.video.videoWidth;
                const h = self.video.videoHeight;
                const aspect = w / h || 16 / 9;
                const width = aspect >= 1 ? 1 : aspect;
                const height = aspect >= 1 ? 1 / aspect : 1;

                const THREE_AR = (window.AFRAME as any).THREE;
                const texture = new THREE_AR.VideoTexture(self.video);
                texture.colorSpace = THREE_AR.SRGBColorSpace;
                texture.minFilter = THREE_AR.LinearFilter;
                texture.magFilter = THREE_AR.LinearFilter;
                texture.generateMipmaps = false;

                const material = new THREE_AR.MeshBasicMaterial({
                  map: texture,
                  transparent: true,
                  alphaTest: 0.005,
                  depthWrite: false,
                  side: THREE_AR.DoubleSide,
                });

                if (self.data.chromaEnabled) {
                  const cColor = new THREE_AR.Color(self.data.chromaColor);
                  material.onBeforeCompile = (shader: any) => {
                    shader.uniforms.uChromaColor = {
                      value: new THREE_AR.Vector3(
                        cColor.r,
                        cColor.g,
                        cColor.b
                      ),
                    };
                    shader.uniforms.uChromaSimilarity = {
                      value: self.data.chromaSimilarity,
                    };
                    shader.uniforms.uChromaSmoothness = {
                      value: self.data.chromaSmoothness,
                    };

                    shader.fragmentShader =
                      `
                      uniform vec3 uChromaColor;
                      uniform float uChromaSimilarity;
                      uniform float uChromaSmoothness;
                    ` + shader.fragmentShader;

                    shader.fragmentShader = shader.fragmentShader.replace(
                      "#include <map_fragment>",
                      `
                      #include <map_fragment>
                      float diff = distance(diffuseColor.rgb, uChromaColor);
                      float alpha = smoothstep(uChromaSimilarity, uChromaSimilarity + uChromaSmoothness, diff);
                      diffuseColor.a *= alpha;
                      if (diffuseColor.a < 0.01) discard;
                      `
                    );
                  };
                }

                self.mesh = new THREE_AR.Mesh(
                  new THREE_AR.PlaneGeometry(width, height),
                  material
                );
                self.mesh.name = "AR_VIDEO_MESH";
                self.el.object3D.add(self.mesh);

                if (self.pendingPlay) {
                  self.play();
                }
              };

              self.video.addEventListener("loadedmetadata", self.build);
              self.el.addEventListener("ar-play", () => self.play());
              self.el.addEventListener("ar-pause", () => self.pause());
            },

            update(oldData: any) {
              const self = this as any;
              if (self.data.src && self.data.src !== oldData.src) {
                self.video.src = self.data.src;
                self.video.load();
              }
            },

            play() {
              const self = this as any;
              self.pendingPlay = true;
              self.video.play().catch(() => {});
            },

            pause() {
              const self = this as any;
              self.pendingPlay = false;
              self.video.pause();
            },

            remove() {
              const self = this as any;
              self.video.pause();
              if (self.mesh) {
                self.mesh.geometry.dispose();
                if (self.mesh.material.map) {
                  self.mesh.material.map.dispose();
                }
                self.mesh.material.dispose();
                self.mesh.removeFromParent();
                self.mesh = null;
              }
            },
          });
        }

        // 4. Registrar componente de imagen AR con soporte de transparencia y Chroma Key
        if (!AFRAME.components?.["ar-image-custom"]) {
          AFRAME.registerComponent("ar-image-custom", {
            schema: {
              src: { type: "string" },
              chromaEnabled: { type: "boolean", default: false },
              chromaColor: { type: "string", default: "#00ff00" },
              chromaSimilarity: { type: "number", default: 0.35 },
              chromaSmoothness: { type: "number", default: 0.1 },
            },
            init() {
              const self = this as any;
              const THREE_AR = (window.AFRAME as any).THREE;
              const loader = new THREE_AR.TextureLoader();

              loader.load(self.data.src, (texture: any) => {
                texture.colorSpace = THREE_AR.SRGBColorSpace;
                const aspect = texture.image.width / texture.image.height;
                const width = aspect >= 1 ? 1 : aspect;
                const height = aspect >= 1 ? 1 / aspect : 1;

                const material = new THREE_AR.MeshBasicMaterial({
                  map: texture,
                  transparent: true,
                  alphaTest: 0.005,
                  depthWrite: false,
                  side: THREE_AR.DoubleSide,
                });

                if (self.data.chromaEnabled) {
                  const cColor = new THREE_AR.Color(self.data.chromaColor);
                  material.onBeforeCompile = (shader: any) => {
                    shader.uniforms.uChromaColor = {
                      value: new THREE_AR.Vector3(
                        cColor.r,
                        cColor.g,
                        cColor.b
                      ),
                    };
                    shader.uniforms.uChromaSimilarity = {
                      value: self.data.chromaSimilarity,
                    };
                    shader.uniforms.uChromaSmoothness = {
                      value: self.data.chromaSmoothness,
                    };

                    shader.fragmentShader =
                      `
                      uniform vec3 uChromaColor;
                      uniform float uChromaSimilarity;
                      uniform float uChromaSmoothness;
                    ` + shader.fragmentShader;

                    shader.fragmentShader = shader.fragmentShader.replace(
                      "#include <map_fragment>",
                      `
                      #include <map_fragment>
                      float diff = distance(diffuseColor.rgb, uChromaColor);
                      float alpha = smoothstep(uChromaSimilarity, uChromaSimilarity + uChromaSmoothness, diff);
                      diffuseColor.a *= alpha;
                      if (diffuseColor.a < 0.01) discard;
                      `
                    );
                  };
                }

                const mesh = new THREE_AR.Mesh(
                  new THREE_AR.PlaneGeometry(width, height),
                  material
                );
                self.el.object3D.add(mesh);
              });
            },
          });
        }

        // 4b. Registrar componente de GIF animado AR con transparencia nativa y soporte de Chroma Key
        if (!AFRAME.components?.["ar-gif"]) {
          AFRAME.registerComponent("ar-gif", {
            schema: {
              src: { type: "string" },
              chromaEnabled: { type: "boolean", default: false },
              chromaColor: { type: "string", default: "#00ff00" },
              chromaSimilarity: { type: "number", default: 0.35 },
              chromaSmoothness: { type: "number", default: 0.1 },
            },
            init() {
              const self = this as any;
              const THREE_AR = (window.AFRAME as any).THREE;
              self.mesh = null;
              self.gifPlayer = createGifTexture(
                THREE_AR,
                self.data.src,
                (texture: any, w: number, h: number) => {
                  const aspect = (w || 1) / (h || 1);
                  const width = aspect >= 1 ? 1 : aspect;
                  const height = aspect >= 1 ? 1 / aspect : 1;

                  const material = new THREE_AR.MeshBasicMaterial({
                    map: texture,
                    transparent: true,
                    alphaTest: 0.005,
                    depthWrite: false,
                    side: THREE_AR.DoubleSide,
                  });

                  if (self.data.chromaEnabled) {
                    const cColor = new THREE_AR.Color(self.data.chromaColor);
                    material.onBeforeCompile = (shader: any) => {
                      shader.uniforms.uChromaColor = {
                        value: new THREE_AR.Vector3(
                          cColor.r,
                          cColor.g,
                          cColor.b
                        ),
                      };
                      shader.uniforms.uChromaSimilarity = {
                        value: self.data.chromaSimilarity,
                      };
                      shader.uniforms.uChromaSmoothness = {
                        value: self.data.chromaSmoothness,
                      };

                      shader.fragmentShader =
                        `
                        uniform vec3 uChromaColor;
                        uniform float uChromaSimilarity;
                        uniform float uChromaSmoothness;
                      ` + shader.fragmentShader;

                      shader.fragmentShader = shader.fragmentShader.replace(
                        "#include <map_fragment>",
                        `
                        #include <map_fragment>
                        float diff = distance(diffuseColor.rgb, uChromaColor);
                        float alpha = smoothstep(uChromaSimilarity, uChromaSimilarity + uChromaSmoothness, diff);
                        diffuseColor.a *= alpha;
                        if (diffuseColor.a < 0.01) discard;
                        `
                      );
                    };
                  }

                  const mesh = new THREE_AR.Mesh(
                    new THREE_AR.PlaneGeometry(width, height),
                    material
                  );
                  self.mesh = mesh;
                  self.el.object3D.add(mesh);
                }
              );

              self.onPlay = () => {
                if (self.gifPlayer?.play) self.gifPlayer.play();
              };
              self.onPause = () => {
                if (self.gifPlayer?.pause) self.gifPlayer.pause();
              };
              self.el.addEventListener("ar-play", self.onPlay);
              self.el.addEventListener("ar-pause", self.onPause);
            },
            remove() {
              const self = this as any;
              self.el.removeEventListener("ar-play", self.onPlay);
              self.el.removeEventListener("ar-pause", self.onPause);
              if (self.gifPlayer?.stop) {
                self.gifPlayer.stop();
              }
              if (self.mesh) {
                self.mesh.geometry.dispose();
                if (self.mesh.material.map) {
                  self.mesh.material.map.dispose();
                }
                self.mesh.material.dispose();
                self.mesh.removeFromParent();
                self.mesh = null;
              }
            },
          });
        }

        // Helper universal para crear los elementos mágicos y multi-elementos
        function createContentEntities(isManual: boolean = false) {
          const group = document.createElement("a-entity");

          // 1. Animaciones mágicas con su escala y posición calibrada
          if (activeEffects.length > 0) {
            const fxEntity = document.createElement("a-entity");
            fxEntity.setAttribute("position", `${fxPosX} ${fxPosY} ${fxPosZ}`);
            fxEntity.setAttribute("scale", `${fxScale} ${fxScale} ${fxScale}`);
            fxEntity.setAttribute("rotation", `0 ${fxRotY} 0`);
            fxEntity.setAttribute(
              "ar-magic-effects",
              `effects: ${activeEffects.join(
                ","
              )}; color: ${effectColor}; intensity: ${effectIntensity}; speed: ${effectSpeed}`
            );
            group.appendChild(fxEntity);
          }

          // 2. Adjuntar cada uno de los MULTI-ELEMENTOS (distribuidos automáticamente alrededor de la bola)
          arItems.forEach((item, idx) => {
            if (item.url === markerUrl || item.url === targetUrl) return;

            const itemWrapper = document.createElement("a-entity");
            let posX = item.x;
            let posY = item.y;
            let posZ = item.z;
            let scaleVal = item.scale;

            if (isManual) {
              const n = arItems.length;
              const orbitRadius = 0.58;
              if (n === 1) {
                // Si subió 1 elemento, colocarlo flotando armoniosamente arriba de la bola de plasma
                posX = item.x !== 0 ? item.x : 0;
                posY = item.y !== 0 ? item.y : 0.46;
                posZ = item.z !== 0 ? item.z : 0.15;
                scaleVal = item.scale * 0.48;
              } else {
                // Si subió múltiples elementos, distribuirlos en un anillo mágico envolvente alrededor de la bola
                const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
                posX = Math.cos(angle) * orbitRadius + (item.x ? item.x * 0.15 : 0);
                posY = Math.sin(angle) * 0.35 + (item.y ? item.y * 0.15 : 0);
                posZ = Math.sin(angle) * 0.20 + 0.12 + (item.z ? item.z * 0.15 : 0);
                scaleVal = item.scale * Math.min(0.44, 0.95 / Math.sqrt(n));
              }
            }

            itemWrapper.setAttribute(
              "position",
              `${posX.toFixed(3)} ${posY.toFixed(3)} ${posZ.toFixed(3)}`
            );
            itemWrapper.setAttribute(
              "rotation",
              `${item.rx} ${item.ry} ${item.rz}`
            );
            itemWrapper.setAttribute(
              "scale",
              `${scaleVal.toFixed(3)} ${scaleVal.toFixed(3)} ${scaleVal.toFixed(3)}`
            );

            if (item.type === "glb") {
              const model = document.createElement("a-gltf-model");
              model.setAttribute("src", item.url);

              model.addEventListener("model-loaded", () => {
                try {
                  const THREE_AR = (window.AFRAME as any)?.THREE;
                  const object = (model as any).object3D;
                  if (!object || !THREE_AR) return;

                  const wrapper = new THREE_AR.Group();
                  const children = [...object.children];
                  children.forEach((child: any) => {
                    object.remove(child);
                    wrapper.add(child);
                  });
                  object.add(wrapper);

                  wrapper.traverse((child: any) => {
                    if (child.isMesh && child.material) {
                      const mats = Array.isArray(child.material)
                        ? child.material
                        : [child.material];
                      mats.forEach((m: any) => {
                        m.side = THREE_AR.DoubleSide;
                      });
                    }
                  });

                  const box = new THREE_AR.Box3().setFromObject(wrapper);
                  const center = box.getCenter(new THREE_AR.Vector3());
                  wrapper.position.sub(center);

                  const size = box.getSize(new THREE_AR.Vector3());
                  const maxSize = Math.max(size.x, size.y, size.z);
                  if (maxSize > 0) {
                    wrapper.scale.multiplyScalar(0.15 / maxSize);
                  }
                } catch (e) {
                  console.error("Error centrando GLB en AR:", e);
                }
              });

              itemWrapper.appendChild(model);
            } else if (item.type === "video") {
              const videoEntity = document.createElement("a-entity");
              videoEntity.setAttribute(
                "ar-video",
                [
                  `src: ${item.url}`,
                  `chromaEnabled: ${item.chromaEnabled}`,
                  `chromaColor: ${item.chromaColor}`,
                  `chromaSimilarity: ${item.chromaSimilarity}`,
                  `chromaSmoothness: ${item.chromaSmoothness}`,
                ].join("; ")
              );
              itemWrapper.appendChild(videoEntity);

              if (isManual) {
                setTimeout(() => videoEntity.dispatchEvent(new Event("ar-play")), 300);
              }
            } else if (item.type === "gif") {
              const gifEntity = document.createElement("a-entity");
              gifEntity.setAttribute(
                "ar-gif",
                [
                  `src: ${item.url}`,
                  `chromaEnabled: ${item.chromaEnabled}`,
                  `chromaColor: ${item.chromaColor}`,
                  `chromaSimilarity: ${item.chromaSimilarity}`,
                  `chromaSmoothness: ${item.chromaSmoothness}`,
                ].join("; ")
              );
              itemWrapper.appendChild(gifEntity);

              if (isManual) {
                setTimeout(() => gifEntity.dispatchEvent(new Event("ar-play")), 300);
              }
            } else {
              const imageEntity = document.createElement("a-entity");
              imageEntity.setAttribute(
                "ar-image-custom",
                [
                  `src: ${item.url}`,
                  `chromaEnabled: ${item.chromaEnabled}`,
                  `chromaColor: ${item.chromaColor}`,
                  `chromaSimilarity: ${item.chromaSimilarity}`,
                  `chromaSmoothness: ${item.chromaSmoothness}`,
                ].join("; ")
              );
              itemWrapper.appendChild(imageEntity);
            }

            group.appendChild(itemWrapper);
          });

          return group;
        }

        if (isPlasmaAR) {
          // =========================================================
          // MODO REALIDAD AUMENTADA REACTIVA CON SEGUIMIENTO EN VIVO (CV)
          // Detecta la presencia de la Bola de Plasma y la sigue en 3D
          // Cuando la bola aparece -> Las animaciones aparecen sobre ella
          // Cuando la bola se mueve -> Las animaciones se mueven con ella
          // Cuando la bola se va -> Las animaciones desaparecen
          // =========================================================
          if (stopped) return;

          const container = arRef.current;
          if (!container) return;
          container.innerHTML = "";

          let cameraStream: MediaStream | null = null;
          try {
            cameraStream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: { ideal: "environment" },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            });
          } catch (camErr: any) {
            console.warn(
              "Fallo cámara ideal environment, intentando cámara predeterminada:",
              camErr
            );
            try {
              cameraStream = await navigator.mediaDevices.getUserMedia({
                video: true,
                audio: false,
              });
            } catch (fallbackErr: any) {
              console.error("Fallo definitivo al acceder a la cámara:", fallbackErr);
              throw new Error(
                "No se pudo acceder a la cámara. Por favor autoriza los permisos en tu navegador."
              );
            }
          }

          if (stopped) {
            if (cameraStream) cameraStream.getTracks().forEach((t) => t.stop());
            return;
          }

          (container as any).__cameraStream__ = cameraStream;

          // Video en vivo de la cámara real como fondo
          const cameraVideo = document.createElement("video");
          cameraVideo.id = "plasma-camera-feed";
          cameraVideo.autoplay = true;
          cameraVideo.muted = true;
          cameraVideo.playsInline = true;
          cameraVideo.setAttribute("playsinline", "true");
          cameraVideo.setAttribute("webkit-playsinline", "true");
          cameraVideo.srcObject = cameraStream;
          cameraVideo.style.position = "fixed";
          cameraVideo.style.top = "0";
          cameraVideo.style.left = "0";
          cameraVideo.style.width = "100%";
          cameraVideo.style.height = "100%";
          cameraVideo.style.objectFit = "cover";
          cameraVideo.style.zIndex = "0";
          container.appendChild(cameraVideo);

          try {
            await cameraVideo.play();
          } catch (playErr) {
            console.warn("Video play diferido:", playErr);
          }

          // Escena A-Frame con fondo transparente
          const scene = document.createElement("a-scene");
          scene.setAttribute("embedded", "");
          scene.setAttribute("vr-mode-ui", "enabled: false");
          scene.setAttribute(
            "device-orientation-permission-ui",
            "enabled: false"
          );
          scene.setAttribute(
            "renderer",
            "colorManagement: true; physicallyCorrectLights: true; alpha: true"
          );
          scene.style.position = "fixed";
          scene.style.top = "0";
          scene.style.left = "0";
          scene.style.width = "100%";
          scene.style.height = "100%";
          scene.style.zIndex = "1";

          // Cámara A-Frame
          const camera = document.createElement("a-camera");
          camera.setAttribute("position", "0 0 0");
          camera.setAttribute("look-controls", "enabled: false");
          camera.setAttribute("wasd-controls", "enabled: false");
          scene.appendChild(camera);

          // Luces
          const ambient = document.createElement("a-light");
          ambient.setAttribute("type", "ambient");
          ambient.setAttribute("intensity", "2.2");
          scene.appendChild(ambient);

          const directional = document.createElement("a-light");
          directional.setAttribute("type", "directional");
          directional.setAttribute("intensity", "1.8");
          directional.setAttribute("position", "1 3 2");
          scene.appendChild(directional);

          // Anclaje 3D de la Bola de Plasma (100% automático, sin calibración manual requerida)
          let isBallDetected = false;
          let lostCounter = 0;
          let detectedFrames = 0;

          // Coordenadas suavizadas (Interpolación exponencial para cero jitter)
          let screenX = 0.5;
          let screenY = 0.5;
          let ballRadiusNorm = 0.22;

          let smooth3DX = 0;
          let smooth3DY = 0;
          let smooth3DZ = -1.1;
          let smoothScale = Math.max(0.4, plasmaBallSizeCm / 15);

          const plasmaAnchor = document.createElement("a-entity");
          plasmaAnchor.id = "plasma-ball-anchor";
          plasmaAnchor.setAttribute("position", `0 0 -1.1`);
          plasmaAnchor.setAttribute("scale", "0.00001 0.00001 0.00001");
          plasmaAnchor.setAttribute("visible", "false"); // 100% OCULTO AL INICIAR

          const content = createContentEntities(true);
          content.setAttribute("visible", "false");
          content.setAttribute("scale", "0.00001 0.00001 0.00001");
          plasmaAnchor.appendChild(content);
          scene.appendChild(plasmaAnchor);

          // Helper infalible de visibilidad que controla A-Frame, Three.js y reproducción de multimedia
          const setAnchorVisibility = (visible: boolean) => {
            plasmaAnchor.setAttribute("visible", visible ? "true" : "false");
            content.setAttribute("visible", visible ? "true" : "false");

            const pObj = (plasmaAnchor as any).object3D;
            if (pObj) {
              pObj.visible = visible;
              pObj.traverse((child: any) => {
                child.visible = visible;
              });
              if (!visible) {
                pObj.scale.set(0.00001, 0.00001, 0.00001);
              }
            }

            const cObj = (content as any).object3D;
            if (cObj) {
              cObj.visible = visible;
              cObj.traverse((child: any) => {
                child.visible = visible;
              });
              if (!visible) {
                cObj.scale.set(0.00001, 0.00001, 0.00001);
              }
            }

            if (!visible) {
              plasmaAnchor.setAttribute("scale", "0.00001 0.00001 0.00001");
              content.setAttribute("scale", "0.00001 0.00001 0.00001");
              content
                .querySelectorAll("[ar-video]")
                .forEach((v) => v.dispatchEvent(new Event("ar-pause")));
              content
                .querySelectorAll("[ar-gif]")
                .forEach((g) => g.dispatchEvent(new Event("ar-pause")));
            } else {
              plasmaAnchor.setAttribute(
                "scale",
                `${smoothScale.toFixed(3)} ${smoothScale.toFixed(3)} ${smoothScale.toFixed(3)}`
              );
              content.setAttribute("scale", "1 1 1");
              content
                .querySelectorAll("[ar-video]")
                .forEach((v) => v.dispatchEvent(new Event("ar-play")));
              content
                .querySelectorAll("[ar-gif]")
                .forEach((g) => g.dispatchEvent(new Event("ar-play")));
            }
          };

          // Garantizar que comience 100% oculto al abrir la cámara incluso tras la carga asíncrona de Three.js
          setAnchorVisibility(false);
          plasmaAnchor.addEventListener("loaded", () => {
            if (!isBallDetected) setAnchorVisibility(false);
          });
          content.addEventListener("loaded", () => {
            if (!isBallDetected) setAnchorVisibility(false);
          });
          scene.addEventListener("loaded", () => {
            if (!isBallDetected) setAnchorVisibility(false);
          });

          // Banner superior informativo en tiempo real
          const hud = document.createElement("div");
          hud.id = "plasma-hud";
          hud.innerHTML = `
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="display: inline-block; animation: pulse 1.5s infinite; font-size: 16px;">🔍</span>
              <span>Buscando bola de plasma... (Apuntá con la cámara)</span>
            </div>
          `;
          hud.style.position = "fixed";
          hud.style.top = "20px";
          hud.style.left = "50%";
          hud.style.transform = "translateX(-50%)";
          hud.style.zIndex = "9999";
          hud.style.padding = "10px 22px";
          hud.style.borderRadius = "30px";
          hud.style.background =
            "linear-gradient(135deg, rgba(79, 70, 229, 0.92), rgba(56, 189, 248, 0.88))";
          hud.style.backdropFilter = "blur(8px)";
          hud.style.border = "1px solid rgba(255, 255, 255, 0.25)";
          hud.style.color = "#fff";
          hud.style.fontFamily = "system-ui, sans-serif";
          hud.style.fontSize = "13px";
          hud.style.fontWeight = "700";
          hud.style.boxShadow = "0 8px 24px rgba(0,0,0,0.5)";
          hud.style.pointerEvents = "none";
          hud.style.transition = "all 0.3s ease";
          hud.style.textAlign = "center";
          hud.style.whiteSpace = "nowrap";

          // Retícula sutil que acompaña la bola en pantalla
          const reticle = document.createElement("div");
          reticle.id = "plasma-tracking-reticle";
          reticle.style.position = "fixed";
          reticle.style.top = "45%";
          reticle.style.left = "50%";
          reticle.style.transform = "translate(-50%, -50%)";
          reticle.style.width = "200px";
          reticle.style.height = "200px";
          reticle.style.borderRadius = "50%";
          reticle.style.border = "2px dashed rgba(56, 189, 248, 0.65)";
          reticle.style.boxShadow =
            "0 0 30px rgba(56, 189, 248, 0.2), inset 0 0 20px rgba(99, 102, 241, 0.15)";
          reticle.style.pointerEvents = "none";
          reticle.style.zIndex = "9998";
          reticle.style.display = "flex";
          reticle.style.flexDirection = "column";
          reticle.style.alignItems = "center";
          reticle.style.justifyContent = "center";
          reticle.style.transition =
            "border-color 0.25s, box-shadow 0.25s, width 0.3s, height 0.3s";
          reticle.innerHTML = `
            <div id="reticle-label" style="color: rgba(255,255,255,0.9); font-size: 11px; font-weight: 700; text-shadow: 0 2px 4px rgba(0,0,0,0.8); text-align: center; padding: 4px 10px; background: rgba(15,23,42,0.65); border-radius: 12px;">
              Apuntá la cámara a la bola de plasma
            </div>
          `;

          // Botón inferior para fijar directamente sobre la bola si se desea
          const snapButton = document.createElement("button");
          snapButton.type = "button";
          snapButton.innerHTML = "⚡ Fijar aquí sobre la bola";
          snapButton.style.position = "fixed";
          snapButton.style.bottom = "28px";
          snapButton.style.left = "50%";
          snapButton.style.transform = "translateX(-50%)";
          snapButton.style.zIndex = "10000";
          snapButton.style.background = "linear-gradient(135deg, #6366f1, #38bdf8)";
          snapButton.style.border = "1px solid rgba(255, 255, 255, 0.3)";
          snapButton.style.color = "#fff";
          snapButton.style.borderRadius = "24px";
          snapButton.style.padding = "10px 22px";
          snapButton.style.fontSize = "13px";
          snapButton.style.fontWeight = "700";
          snapButton.style.cursor = "pointer";
          snapButton.style.boxShadow = "0 8px 24px rgba(0,0,0,0.6)";
          snapButton.style.backdropFilter = "blur(8px)";
          snapButton.style.fontFamily = "system-ui, sans-serif";

          // =========================================================
          // MOTOR DE DETECCIÓN Y SEGUIMIENTO AUTOMÁTICO INTELIGENTE (60 FPS)
          // =========================================================
          const procW = 160;
          const procH = 120;
          const cvCanvas = document.createElement("canvas");
          cvCanvas.width = procW;
          cvCanvas.height = procH;
          const cvCtx = cvCanvas.getContext("2d", { willReadFrequently: true });

          let cvReqId = 0;

          const trackingLoop = () => {
            if (stopped) return;
            cvReqId = requestAnimationFrame(trackingLoop);
            if (container) (container as any).__cvReqId__ = cvReqId;

            if (
              !cvCtx ||
              !cameraVideo ||
              cameraVideo.readyState < 2 ||
              cameraVideo.videoWidth <= 0
            ) {
              return;
            }

            cvCtx.drawImage(cameraVideo, 0, 0, procW, procH);
            let frameData: ImageData;
            try {
              frameData = cvCtx.getImageData(0, 0, procW, procH);
            } catch {
              return;
            }
            const data = frameData.data;

            // 1. Luminosidad media ambiental
            let totalLum = 0;
            let lumCount = 0;
            for (let i = 0; i < data.length; i += 16) {
              totalLum +=
                0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
              lumCount++;
            }
            const roomAvgLum = totalLum / Math.max(1, lumCount);

            // 2. Escaneo estricto de filamentos de gas ionizado (Violeta / Magenta / Azul Eléctrico / Neón)
            let clusterWeight = 0;
            let clusterSumX = 0;
            let clusterSumY = 0;
            let clusterSqX = 0;
            let clusterSqY = 0;
            let plasmaPixelCount = 0;

            for (let y = 6; y < procH - 6; y += 2) {
              for (let x = 6; x < procW - 6; x += 2) {
                const idx = (y * procW + x) * 4;
                const r = data[idx];
                const g = data[idx + 1];
                const b = data[idx + 2];
                const lum = 0.299 * r + 0.587 * g + 0.114 * b;

                const maxC = Math.max(r, g, b);
                const minC = Math.min(r, g, b);
                const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

                let score = 0;

                // Espectro óptico de filamentos de gas noble ionizado
                if (sat >= 0.18) {
                  // A. Violeta / Púrpura / Magenta (Argón + Nitrógeno - bola clásica)
                  if (r > g + 14 && b > g + 14 && (r > 60 || b > 60)) {
                    score = 3.0 + (r + b - 2 * g) / 20;
                    plasmaPixelCount++;
                  }
                  // B. Azul Eléctrico / Cian (Argón / Xenón)
                  else if (b > r + 16 && b > g + 8 && b > 70) {
                    score = 2.8 + (b - r) / 18;
                    plasmaPixelCount++;
                  }
                  // C. Naranja / Rojo neón (Neón / Criptón)
                  else if (r > g + 28 && r > b + 14 && r > 80) {
                    score = 2.6 + (r - g) / 20;
                    plasmaPixelCount++;
                  }
                  // D. Verde plasma especial
                  else if (g > r + 20 && g > b + 15 && g > 80) {
                    score = 2.4 + (g - r) / 20;
                    plasmaPixelCount++;
                  }
                }

                // Electrodo central incandescente: SOLO suma si ya tiene color plasmático
                if (score > 0 && lum > 185 && lum > roomAvgLum + 30) {
                  score += 1.5;
                }

                if (score > 0) {
                  clusterWeight += score;
                  clusterSumX += x * score;
                  clusterSumY += y * score;
                  clusterSqX += x * x * score;
                  clusterSqY += y * y * score;
                }
              }
            }

            // 3. Confirmación estricta de Bola de Plasma:
            // Requiere mínimo 15 píxeles de filamentos reales y peso >= 55
            let ballFoundThisFrame = false;
            let ballNormX = 0.5;
            let ballNormY = 0.5;
            let detectedRadiusNorm = 0.22;

            if (plasmaPixelCount >= 15 && clusterWeight >= 55) {
              const cx = clusterSumX / clusterWeight;
              const cy = clusterSumY / clusterWeight;

              const varX = Math.max(0, clusterSqX / clusterWeight - cx * cx);
              const varY = Math.max(0, clusterSqY / clusterWeight - cy * cy);
              const sigma = Math.sqrt((varX + varY) / 2);
              const aspect = Math.sqrt(varX + 0.01) / Math.sqrt(varY + 0.01);

              if (
                sigma >= 7 &&
                sigma <= 44 &&
                aspect >= 0.55 &&
                aspect <= 1.8 &&
                cy >= 12 &&
                cy <= procH - 10
              ) {
                ballFoundThisFrame = true;
                ballNormX = cx / procW;
                ballNormY = cy / procH;
                detectedRadiusNorm = Math.max(
                  0.12,
                  Math.min(0.42, (sigma * 1.6) / procH)
                );
              }
            }

            if (ballFoundThisFrame) {
              lostCounter = 0;
              detectedFrames++;

              if (detectedFrames >= 5) {
                if (!isBallDetected) {
                  isBallDetected = true;
                  setAnchorVisibility(true);
                  hud.innerHTML = `
                    <div style="display: flex; align-items: center; gap: 8px;">
                      <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #4ade80; box-shadow: 0 0 10px #4ade80;"></span>
                      <span>🔮 ¡Bola de plasma detectada! Animaciones activas</span>
                    </div>
                  `;
                  hud.style.background =
                    "linear-gradient(135deg, rgba(16, 185, 129, 0.94), rgba(56, 189, 248, 0.90))";
                  reticle.style.borderColor = "rgba(74, 222, 128, 0.9)";
                  reticle.style.boxShadow =
                    "0 0 40px rgba(74, 222, 128, 0.4), inset 0 0 25px rgba(74, 222, 128, 0.25)";
                  const retLabel = reticle.querySelector("#reticle-label");
                  if (retLabel)
                    retLabel.textContent = "🟢 Siguiendo Bola de Plasma";
                }

                // Suavizado continuo de coordenadas (60 FPS)
                screenX = screenX * 0.65 + ballNormX * 0.35;
                screenY = screenY * 0.65 + ballNormY * 0.35;
                ballRadiusNorm =
                  ballRadiusNorm * 0.75 + detectedRadiusNorm * 0.25;

                // Coordenadas 3D proyectadas exactamente según el FOV y aspecto de la pantalla
                const nx = (screenX - 0.5) * 2;
                const ny = -(screenY - 0.5) * 2;

                const targetZ = -Math.max(
                  0.45,
                  Math.min(2.2, (0.22 * 1.1) / Math.max(0.08, ballRadiusNorm))
                );
                smooth3DZ = smooth3DZ * 0.75 + targetZ * 0.25;

                // Frustum geométrico exacto de A-Frame (FOV 80 deg)
                const vFOVRad = (80 * Math.PI) / 180;
                const halfHeight = Math.tan(vFOVRad / 2) * Math.abs(smooth3DZ);
                const halfWidth =
                  halfHeight * (window.innerWidth / window.innerHeight);

                const target3DX = nx * halfWidth;
                const target3DY = ny * halfHeight;

                smooth3DX = smooth3DX * 0.7 + target3DX * 0.3;
                smooth3DY = smooth3DY * 0.7 + target3DY * 0.3;

                // Escala auto-calibrada con el tamaño físico real y la distancia de la cámara
                const apparentBallHeight = ballRadiusNorm * 2 * halfHeight;
                const targetScale = Math.max(
                  0.35,
                  Math.min(2.5, apparentBallHeight / 0.15)
                );
                smoothScale = smoothScale * 0.75 + targetScale * 0.25;

                plasmaAnchor.setAttribute(
                  "position",
                  `${smooth3DX.toFixed(3)} ${smooth3DY.toFixed(3)} ${smooth3DZ.toFixed(3)}`
                );
                plasmaAnchor.setAttribute(
                  "scale",
                  `${smoothScale.toFixed(3)} ${smoothScale.toFixed(3)} ${smoothScale.toFixed(3)}`
                );

                reticle.style.left = `${(screenX * 100).toFixed(1)}%`;
                reticle.style.top = `${(screenY * 100).toFixed(1)}%`;
                const retDia = Math.max(
                  120,
                  Math.min(
                    320,
                    Math.round(ballRadiusNorm * window.innerHeight * 2.2)
                  )
                );
                reticle.style.width = `${retDia}px`;
                reticle.style.height = `${retDia}px`;
              }
            } else {
              detectedFrames = Math.max(0, detectedFrames - 1);
              lostCounter++;

              if (lostCounter > 15) {
                if (isBallDetected) {
                  isBallDetected = false;
                  setAnchorVisibility(false);
                  hud.innerHTML = `
                    <div style="display: flex; align-items: center; gap: 8px;">
                      <span style="display: inline-block; animation: pulse 1.5s infinite; font-size: 16px;">🔍</span>
                      <span>Buscando bola de plasma... (Apuntá con la cámara)</span>
                    </div>
                  `;
                  hud.style.background =
                    "linear-gradient(135deg, rgba(79, 70, 229, 0.92), rgba(56, 189, 248, 0.88))";
                  reticle.style.borderColor = "rgba(56, 189, 248, 0.65)";
                  reticle.style.boxShadow =
                    "0 0 35px rgba(56, 189, 248, 0.25), inset 0 0 25px rgba(99, 102, 241, 0.2)";
                  reticle.style.left = "50%";
                  reticle.style.top = "45%";
                  reticle.style.width = "200px";
                  reticle.style.height = "200px";
                  const retLabel = reticle.querySelector("#reticle-label");
                  if (retLabel)
                    retLabel.textContent =
                      "Apuntá la cámara a la bola de plasma";
                }
              }
            }
          };

          cameraVideo.addEventListener("play", () => {
            cvReqId = requestAnimationFrame(trackingLoop);
          });
          if (!cameraVideo.paused) {
            cvReqId = requestAnimationFrame(trackingLoop);
          }

          (container as any).__cvReqId__ = cvReqId;

          // Permitir fijación manual SOLO tras 1 segundo de iniciar la cámara
          // (evita que el clic del botón de inicio active falsamente la detección)
          const cameraStartupTime = Date.now();
          const handleManualLock = (clientX: number, clientY: number) => {
            if (Date.now() - cameraStartupTime < 1000) return;
            screenX = clientX / window.innerWidth;
            screenY = clientY / window.innerHeight;
            isBallDetected = true;
            lostCounter = 0;
            detectedFrames = 20;
            setAnchorVisibility(true);
            hud.innerHTML = `
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #4ade80;"></span>
                <span>⚡ Animaciones fijadas en tu Bola de Plasma</span>
              </div>
            `;
            hud.style.background =
              "linear-gradient(135deg, rgba(16, 185, 129, 0.94), rgba(56, 189, 248, 0.90))";
            reticle.style.borderColor = "rgba(74, 222, 128, 0.9)";
            reticle.style.left = `${(screenX * 100).toFixed(1)}%`;
            reticle.style.top = `${(screenY * 100).toFixed(1)}%`;
          };

          scene.addEventListener("click", (e: any) => {
            handleManualLock(e.clientX, e.clientY);
          });

          snapButton.addEventListener("click", (e) => {
            e.stopPropagation();
            handleManualLock(window.innerWidth / 2, window.innerHeight * 0.45);
          });

          container.appendChild(reticle);
          container.appendChild(hud);
          container.appendChild(snapButton);
          container.appendChild(scene);
          return;
        }

        // 5. Cargar MindAR
        await loadScript(MINDAR_URL);
        if (!AFRAME.components?.["mindar-image"]) {
          throw new Error("MindAR no se pudo inicializar.");
        }

        if (stopped) return;

        const container = arRef.current;
        if (!container) return;
        container.innerHTML = "";

        // Detectar cuántos targets tiene el archivo .mind
        let targetCount = Math.max(1, urlTargetCount);
        try {
          const resp = await fetch(targetUrl);
          const buf = await resp.arrayBuffer();
          const parsedCount = parseMindTargetCount(buf);
          if (parsedCount > 0) {
            targetCount = Math.max(targetCount, parsedCount);
          }
        } catch (e) {
          console.warn("Usando targetCount por defecto:", targetCount);
        }

        // 6. Crear escena A-Frame
        const scene = document.createElement("a-scene");
        scene.setAttribute("embedded", "");
        scene.setAttribute("vr-mode-ui", "enabled: false");
        scene.setAttribute(
          "device-orientation-permission-ui",
          "enabled: false"
        );
        scene.setAttribute(
          "renderer",
          "colorManagement: true; physicallyCorrectLights: true; alpha: true"
        );
        scene.setAttribute(
          "mindar-image",
          [
            `imageTargetSrc: ${targetUrl}`,
            "autoStart: true",
            "uiScanning: #ar-scanning",
            "filterMinCF: 0.001",
            "filterBeta: 1000",
            "missTolerance: 35",
            "warmupTolerance: 0",
            `maxTrack: 1`,
          ].join("; ")
        );

        // 7. Cámara
        const camera = document.createElement("a-camera");
        camera.setAttribute("position", "0 0 0");
        camera.setAttribute("look-controls", "enabled: false");
        camera.setAttribute("wasd-controls", "enabled: false");
        scene.appendChild(camera);

        // 8. Luces
        const ambient = document.createElement("a-light");
        ambient.setAttribute("type", "ambient");
        ambient.setAttribute("intensity", "2.2");
        scene.appendChild(ambient);

        const directional = document.createElement("a-light");
        directional.setAttribute("type", "directional");
        directional.setAttribute("intensity", "1.8");
        directional.setAttribute("position", "1 3 2");
        scene.appendChild(directional);

        let activeFoundCount = 0;
        let isSnapModeActive = false;

        // 9. Crear Anclajes para CADA ángulo del objeto 3D
        for (let i = 0; i < targetCount; i++) {
          const anchor = document.createElement("a-entity");
          anchor.setAttribute("mindar-image-target", `targetIndex: ${i}`);
          const content = createContentEntities(false);
          anchor.appendChild(content);

          anchor.addEventListener("targetFound", () => {
            activeFoundCount++;
            if (manualAnchor) manualAnchor.setAttribute("visible", "false");
            if (reticle) reticle.style.display = "none";
            if (snapPlasmaBtn) snapPlasmaBtn.style.display = "none";
            if (scanning) {
              scanning.style.background = "rgba(16, 185, 129, 0.9)";
              scanning.innerHTML = `
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span>✅</span>
                  <span>¡Objeto detectado por cámara!</span>
                </div>
              `;
              scanning.style.display = "block";
            }
            content.querySelectorAll("[ar-video]").forEach((v) => v.dispatchEvent(new Event("ar-play")));
            content.querySelectorAll("[ar-gif]").forEach((g) => g.dispatchEvent(new Event("ar-play")));
            console.log(`[MindAR] ✅ ¡Objeto detectado! (Ángulo ${i})`);
          });

          anchor.addEventListener("targetLost", () => {
            activeFoundCount = Math.max(0, activeFoundCount - 1);
            if (activeFoundCount === 0) {
              if (isSnapModeActive && manualAnchor) {
                manualAnchor.setAttribute("visible", "true");
                if (scanning) {
                  scanning.style.background = "rgba(79, 70, 229, 0.9)";
                  scanning.innerHTML = `
                    <div style="display: flex; align-items: center; gap: 8px;">
                      <span>⚡</span>
                      <span>Modo Bola de Plasma Activo</span>
                    </div>
                  `;
                  scanning.style.display = "block";
                }
              } else {
                if (scanning) {
                  scanning.style.background = "rgba(15, 23, 42, 0.85)";
                  scanning.innerHTML = `
                    <div style="display: flex; align-items: center; gap: 8px;">
                      <span style="display:inline-block; animation: pulse 1.5s infinite;">✨</span>
                      <span>Enfocá tu objeto con la cámara</span>
                    </div>
                  `;
                  scanning.style.display = "block";
                }
                if (reticle) reticle.style.display = "flex";
                if (snapPlasmaBtn) snapPlasmaBtn.style.display = "flex";
              }
            }
            console.log(`[MindAR] ⚠️ Objeto perdido (Ángulo ${i})`);
          });

          scene.appendChild(anchor);
        }

        // 9b. Anclaje Inteligente de Bola de Plasma / Objetos Transparentes
        let manualPosY = 0;
        let manualPosZ = -1.1;
        let manualScaleVal = 1.0;

        const manualAnchor = document.createElement("a-entity");
        manualAnchor.id = "manual-plasma-anchor";
        manualAnchor.setAttribute("position", `0 ${manualPosY} ${manualPosZ}`);
        manualAnchor.setAttribute("scale", `${manualScaleVal} ${manualScaleVal} ${manualScaleVal}`);
        manualAnchor.setAttribute("visible", "false");

        const manualContent = createContentEntities(true);
        manualAnchor.appendChild(manualContent);
        scene.appendChild(manualAnchor);

        // 10. Indicador de escaneo
        const scanning = document.createElement("div");
        scanning.id = "ar-scanning";
        scanning.innerHTML = `
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="display:inline-block; animation: pulse 1.5s infinite;">✨</span>
            <span>Enfocá tu objeto con la cámara</span>
          </div>
        `;
        scanning.style.position = "fixed";
        scanning.style.top = "20px";
        scanning.style.left = "50%";
        scanning.style.transform = "translateX(-50%)";
        scanning.style.zIndex = "9999";
        scanning.style.padding = "10px 20px";
        scanning.style.borderRadius = "30px";
        scanning.style.background = "rgba(15, 23, 42, 0.85)";
        scanning.style.backdropFilter = "blur(8px)";
        scanning.style.border = "1px solid rgba(99, 102, 241, 0.4)";
        scanning.style.color = "#fff";
        scanning.style.fontFamily = "system-ui, sans-serif";
        scanning.style.fontSize = "13px";
        scanning.style.fontWeight = "600";
        scanning.style.boxShadow = "0 8px 24px rgba(0,0,0,0.5)";
        scanning.style.pointerEvents = "none";

        // 11. Retícula central para centrar la Bola de Plasma
        const reticle = document.createElement("div");
        reticle.style.position = "fixed";
        reticle.style.top = "42%";
        reticle.style.left = "50%";
        reticle.style.transform = "translate(-50%, -50%)";
        reticle.style.width = "220px";
        reticle.style.height = "220px";
        reticle.style.borderRadius = "50%";
        reticle.style.border = "2px dashed rgba(56, 189, 248, 0.6)";
        reticle.style.boxShadow = "0 0 30px rgba(56, 189, 248, 0.2), inset 0 0 20px rgba(99, 102, 241, 0.15)";
        reticle.style.pointerEvents = "none";
        reticle.style.zIndex = "9998";
        reticle.style.display = "flex";
        reticle.style.flexDirection = "column";
        reticle.style.alignItems = "center";
        reticle.style.justifyContent = "center";
        reticle.innerHTML = `
          <div style="color: rgba(255,255,255,0.85); font-size: 11px; font-weight: 600; text-shadow: 0 2px 4px rgba(0,0,0,0.8); text-align: center; padding: 0 10px;">
            Enmarcar la Bola de Plasma aquí
          </div>
        `;

        // 12. Botón flotante para anclar directamente sobre la Bola de Plasma
        const snapPlasmaBtn = document.createElement("div");
        snapPlasmaBtn.style.position = "fixed";
        snapPlasmaBtn.style.bottom = "36px";
        snapPlasmaBtn.style.left = "50%";
        snapPlasmaBtn.style.transform = "translateX(-50%)";
        snapPlasmaBtn.style.zIndex = "9999";
        snapPlasmaBtn.style.display = "flex";
        snapPlasmaBtn.style.flexDirection = "column";
        snapPlasmaBtn.style.alignItems = "center";
        snapPlasmaBtn.style.gap = "8px";
        snapPlasmaBtn.style.width = "90%";
        snapPlasmaBtn.style.maxWidth = "340px";

        snapPlasmaBtn.innerHTML = `
          <button type="button" id="btn-snap-action" style="
            width: 100%;
            background: linear-gradient(135deg, #6366f1, #38bdf8);
            color: #fff;
            border: 0;
            padding: 14px 20px;
            border-radius: 14px;
            font-size: 15px;
            font-weight: 700;
            cursor: pointer;
            box-shadow: 0 8px 24px rgba(99, 102, 241, 0.5);
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            font-family: system-ui, sans-serif;
          ">
            <span>⚡</span>
            <span>Ver sobre la Bola de Plasma</span>
          </button>
          <span style="color: rgba(255,255,255,0.7); font-size: 11px; text-shadow: 0 1px 3px rgba(0,0,0,0.8);">
            (O tocá la pantalla para fijar las animaciones en el objeto)
          </span>
        `;

        // 13. Barra de ajuste flotante cuando el modo asistido está activo
        const adjustToolbar = document.createElement("div");
        adjustToolbar.style.position = "fixed";
        adjustToolbar.style.bottom = "24px";
        adjustToolbar.style.left = "50%";
        adjustToolbar.style.transform = "translateX(-50%)";
        adjustToolbar.style.zIndex = "9999";
        adjustToolbar.style.display = "none";
        adjustToolbar.style.alignItems = "center";
        adjustToolbar.style.gap = "6px";
        adjustToolbar.style.background = "rgba(15, 23, 42, 0.9)";
        adjustToolbar.style.backdropFilter = "blur(12px)";
        adjustToolbar.style.border = "1px solid rgba(99, 102, 241, 0.4)";
        adjustToolbar.style.borderRadius = "30px";
        adjustToolbar.style.padding = "6px 12px";
        adjustToolbar.style.boxShadow = "0 8px 24px rgba(0,0,0,0.6)";
        adjustToolbar.style.fontFamily = "system-ui, sans-serif";

        adjustToolbar.innerHTML = `
          <button type="button" id="btn-snap-up" style="background:#1e293b; color:#fff; border:1px solid #334155; border-radius:20px; padding:6px 12px; font-size:12px; font-weight:600; cursor:pointer;">⬆ Subir</button>
          <button type="button" id="btn-snap-down" style="background:#1e293b; color:#fff; border:1px solid #334155; border-radius:20px; padding:6px 12px; font-size:12px; font-weight:600; cursor:pointer;">⬇ Bajar</button>
          <button type="button" id="btn-snap-plus" style="background:#1e293b; color:#fff; border:1px solid #334155; border-radius:20px; padding:6px 12px; font-size:12px; font-weight:600; cursor:pointer;">🔍 +</button>
          <button type="button" id="btn-snap-minus" style="background:#1e293b; color:#fff; border:1px solid #334155; border-radius:20px; padding:6px 12px; font-size:12px; font-weight:600; cursor:pointer;">🔍 -</button>
          <button type="button" id="btn-snap-reset" style="background:#4338ca; color:#fff; border:0; border-radius:20px; padding:6px 12px; font-size:12px; font-weight:600; cursor:pointer;">🔄 Centrar</button>
        `;

        function activateManualSnap() {
          isSnapModeActive = true;
          manualAnchor.setAttribute("visible", "true");
          manualContent.querySelectorAll("[ar-video]").forEach((v) => v.dispatchEvent(new Event("ar-play")));
          manualContent.querySelectorAll("[ar-gif]").forEach((g) => g.dispatchEvent(new Event("ar-play")));

          reticle.style.display = "none";
          snapPlasmaBtn.style.display = "none";
          adjustToolbar.style.display = "flex";

          scanning.style.background = "rgba(79, 70, 229, 0.9)";
          scanning.innerHTML = `
            <div style="display: flex; align-items: center; gap: 8px;">
              <span>⚡</span>
              <span>Animaciones fijadas en tu Bola de Plasma</span>
            </div>
          `;
          scanning.style.display = "block";
        }

        snapPlasmaBtn.querySelector("#btn-snap-action")?.addEventListener("click", (e) => {
          e.stopPropagation();
          activateManualSnap();
        });

        // Permitir tocar la pantalla para fijar también
        scene.addEventListener("click", () => {
          if (!activeFoundCount && !isSnapModeActive) {
            activateManualSnap();
          }
        });

        adjustToolbar.querySelector("#btn-snap-up")?.addEventListener("click", (e) => {
          e.stopPropagation();
          manualPosY += 0.08;
          manualAnchor.setAttribute("position", `0 ${manualPosY.toFixed(2)} ${manualPosZ}`);
        });

        adjustToolbar.querySelector("#btn-snap-down")?.addEventListener("click", (e) => {
          e.stopPropagation();
          manualPosY -= 0.08;
          manualAnchor.setAttribute("position", `0 ${manualPosY.toFixed(2)} ${manualPosZ}`);
        });

        adjustToolbar.querySelector("#btn-snap-plus")?.addEventListener("click", (e) => {
          e.stopPropagation();
          manualScaleVal += 0.15;
          manualAnchor.setAttribute("scale", `${manualScaleVal.toFixed(2)} ${manualScaleVal.toFixed(2)} ${manualScaleVal.toFixed(2)}`);
        });

        adjustToolbar.querySelector("#btn-snap-minus")?.addEventListener("click", (e) => {
          e.stopPropagation();
          manualScaleVal = Math.max(0.3, manualScaleVal - 0.15);
          manualAnchor.setAttribute("scale", `${manualScaleVal.toFixed(2)} ${manualScaleVal.toFixed(2)} ${manualScaleVal.toFixed(2)}`);
        });

        adjustToolbar.querySelector("#btn-snap-reset")?.addEventListener("click", (e) => {
          e.stopPropagation();
          manualPosY = 0;
          manualPosZ = -1.1;
          manualScaleVal = 1.0;
          manualAnchor.setAttribute("position", `0 0 -1.1`);
          manualAnchor.setAttribute("scale", `1 1 1`);
        });

        container.appendChild(reticle);
        container.appendChild(snapPlasmaBtn);
        container.appendChild(adjustToolbar);
        container.appendChild(scanning);
        container.appendChild(scene);
      } catch (err: any) {
        console.error("ERROR AR:", err);
        setArError(err?.message || "No se pudo iniciar la experiencia AR.");
      }
    };

    startAR();

    return () => {
      stopped = true;
      if (arRef.current) {
        const stream = (arRef.current as any).__cameraStream__ as
          | MediaStream
          | undefined;
        if (stream) {
          stream.getTracks().forEach((t) => t.stop());
        }
        const cvReqId = (arRef.current as any).__cvReqId__;
        if (cvReqId) cancelAnimationFrame(cvReqId);
        arRef.current.innerHTML = "";
      }
    };
  }, [
    arMode,
    directArPreview,
    arStarted,
    targetUrl,
    arItems,
    activeEffects,
    trackingMode,
    plasmaBallSizeCm,
    fxScale,
    fxPosX,
    fxPosY,
    fxPosZ,
    fxRotY,
    effectColor,
    effectIntensity,
    effectSpeed,
  ]);

  // =====================================================
  // VISTA DE LA PANTALLA AR EN DISPOSITIVOS MÓVILES
  // =====================================================
  if (arMode || directArPreview) {
    const isPlasmaActive = trackingMode === "plasma" || urlMode === "plasma";

    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          width: "100vw",
          height: "100dvh",
          background: "#000",
          overflow: "hidden",
        }}
      >
        <style>{`
          html, body, #root {
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            height: 100% !important;
            overflow: hidden !important;
          }
          #ar-container {
            position: fixed !important;
            inset: 0 !important;
            width: 100vw !important;
            height: 100dvh !important;
            overflow: hidden !important;
            background: #000 !important;
          }
          #ar-container a-scene {
            position: fixed !important;
            inset: 0 !important;
            width: 100vw !important;
            height: 100dvh !important;
            z-index: 2 !important;
          }
          #ar-container video {
            position: absolute !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            object-fit: cover !important;
            z-index: 1 !important;
            pointer-events: none !important;
          }
          #ar-container canvas {
            position: absolute !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            z-index: 2 !important;
            pointer-events: none !important;
          }
          #ar-scanning.hidden {
            display: none !important;
          }
          @keyframes pulse {
            0% { transform: scale(1); }
            50% { transform: scale(1.2); }
            100% { transform: scale(1); }
          }
        `}</style>

        {/* BOTÓN FLOTANTE: SALIR / VOLVER AL EDITOR */}
        <button
          type="button"
          onClick={() => {
            setDirectArPreview(false);
            setArStarted(false);
            setArError("");
            if (arMode) {
              const url = new URL(window.location.href);
              url.searchParams.delete("ar");
              window.history.pushState({}, "", url.pathname + (url.search ? url.search : ""));
              window.location.reload();
            }
          }}
          style={{
            position: "fixed",
            top: 16,
            right: 16,
            zIndex: 10001,
            background: "rgba(15, 23, 42, 0.85)",
            border: "1px solid rgba(255, 255, 255, 0.25)",
            color: "#fff",
            padding: "8px 16px",
            borderRadius: 20,
            cursor: "pointer",
            fontSize: 13,
            fontWeight: 700,
            backdropFilter: "blur(10px)",
            display: "flex",
            alignItems: "center",
            gap: 6,
            boxShadow: "0 4px 16px rgba(0,0,0,0.5)",
          }}
        >
          ✕ Salir al Editor
        </button>

        {/* MODAL DE ERROR SOBRE LA CÁMARA CUANDO FALLA EL INICIO */}
        {arError && (
          <div
            style={{
              position: "fixed",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              zIndex: 10002,
              background: "rgba(15, 23, 42, 0.95)",
              border: "1px solid rgba(239, 68, 68, 0.4)",
              borderRadius: 16,
              padding: "24px 28px",
              color: "#fff",
              textAlign: "center",
              maxWidth: 380,
              width: "90%",
              boxShadow: "0 20px 40px rgba(0,0,0,0.8)",
              backdropFilter: "blur(12px)",
              fontFamily: "system-ui, sans-serif",
            }}
          >
            <div style={{ fontSize: 32, marginBottom: 10 }}>⚠️</div>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 8, color: "#fca5a5" }}>
              No se pudo abrir la cámara
            </div>
            <div style={{ fontSize: 13, color: "#cbd5e1", lineHeight: 1.5, marginBottom: 20 }}>
              {arError}
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button
                type="button"
                onClick={() => {
                  setArError("");
                  setArStarted(false);
                  setTimeout(() => setArStarted(true), 150);
                }}
                style={{
                  padding: "10px 18px",
                  borderRadius: 10,
                  border: 0,
                  background: "linear-gradient(135deg, #6366f1, #8b5cf6)",
                  color: "#fff",
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                Reintentar
              </button>
              <button
                type="button"
                onClick={() => {
                  setDirectArPreview(false);
                  setArStarted(false);
                  setArError("");
                }}
                style={{
                  padding: "10px 18px",
                  borderRadius: 10,
                  border: "1px solid #475569",
                  background: "#1e293b",
                  color: "#cbd5e1",
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                Volver al Editor
              </button>
            </div>
          </div>
        )}

        {!arStarted ? (
          <div
            style={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              color: "#fff",
              textAlign: "center",
              padding: 24,
              fontFamily: "system-ui, sans-serif",
              background:
                "radial-gradient(circle at center, #1e1b4b 0%, #0b0f19 100%)",
            }}
          >
            <div
              style={{
                width: 80,
                height: 80,
                borderRadius: "50%",
                background: "rgba(99, 102, 241, 0.15)",
                border: "1px solid rgba(99, 102, 241, 0.4)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 20,
                fontSize: 36,
              }}
            >
              {isPlasmaActive ? (
                "🔮"
              ) : (
                <Camera size={36} color="#818cf8" />
              )}
            </div>

            <h1
              style={{
                fontSize: 26,
                fontWeight: 700,
                margin: "0 0 10px",
                color: "#f8fafc",
              }}
            >
              {name ||
                (isPlasmaActive
                  ? "Bola de Plasma Mágica"
                  : "Realidad Aumentada Mágica")}
            </h1>

            <p
              style={{
                color: "#94a3b8",
                fontSize: 15,
                maxWidth: 320,
                lineHeight: 1.5,
                margin: "0 0 24px",
              }}
            >
              {isPlasmaActive
                ? "Apuntá la cámara hacia tu Bola de Plasma física para ver los átomos, rayos eléctricos y tus elementos envolviéndola."
                : "Apuntá la cámara hacia tu objeto físico o marcador para ver los átomos, rayos y efectos en acción."}
            </p>

            <button
              type="button"
              onClick={() => {
                setArError("");
                setArStarted(true);
              }}
              style={{
                border: 0,
                borderRadius: 12,
                padding: "16px 32px",
                background: "linear-gradient(135deg, #6366f1, #8b5cf6)",
                color: "#fff",
                fontWeight: 600,
                fontSize: 16,
                display: "flex",
                alignItems: "center",
                gap: 10,
                cursor: "pointer",
                boxShadow: "0 8px 20px rgba(99, 102, 241, 0.4)",
              }}
            >
              <Camera size={20} />
              Iniciar cámara
            </button>
          </div>
        ) : (
          <div id="ar-container" ref={arRef} />
        )}
      </div>
    );
  }

  // =====================================================
  // CÁLCULO DE DIMENSIONES ESTIMADAS EN CENTÍMETROS
  // =====================================================
  const realWidthCm = (
    objectDimensions.width *
    (activeItem ? activeItem.scale : 1) *
    realObjectSizeCm
  ).toFixed(1);
  const realHeightCm = (
    objectDimensions.height *
    (activeItem ? activeItem.scale : 1) *
    realObjectSizeCm
  ).toFixed(1);
  const realDepthCm = (
    objectDimensions.depth *
    (activeItem ? activeItem.scale : 1) *
    realObjectSizeCm
  ).toFixed(1);

  // =====================================================
  // PANEL PRINCIPAL / STUDIO
  // =====================================================
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#0b0f19",
        color: "#f1f5f9",
        fontFamily:
          "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        padding: "24px 16px",
      }}
    >
      <div style={{ maxWidth: 1280, margin: "0 auto" }}>
        {/* HEADER */}
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 16,
            paddingBottom: 24,
            borderBottom: "1px solid #1e293b",
            marginBottom: 24,
          }}
        >
          <div>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                background: "rgba(99, 102, 241, 0.12)",
                border: "1px solid rgba(99, 102, 241, 0.3)",
                color: "#818cf8",
                padding: "4px 12px",
                borderRadius: 20,
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 8,
              }}
            >
              <Sparkles size={14} />
              WebAR Studio • Multi-Capas, Animaciones Mágicas & Video Transparente
            </div>
            <h1
              style={{
                fontSize: 28,
                fontWeight: 800,
                margin: 0,
                letterSpacing: "-0.02em",
                color: "#f8fafc",
              }}
            >
              Creador de Realidad Aumentada Mágica
            </h1>
            <p style={{ color: "#94a3b8", fontSize: 14, margin: "4px 0 0" }}>
              Enfocá mates, termos y bolas de plasma con múltiples fotos y agregales videos transparentes, imágenes, modelos 3D y animaciones mágicas (átomos, rayos, portales).
            </p>
          </div>
        </header>

        {/* NOMBRE DE LA EXPERIENCIA */}
        <div style={{ marginBottom: 20 }}>
          <label
            style={{
              display: "block",
              fontSize: 14,
              fontWeight: 600,
              color: "#cbd5e1",
              marginBottom: 8,
            }}
          >
            Nombre de la experiencia
          </label>
          <input
            placeholder="Ej: Bola de Plasma con Átomos, Mate Mágico Ilusionista..."
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{
              width: "100%",
              padding: "14px 16px",
              borderRadius: 10,
              border: "1px solid #334155",
              background: "#1e293b",
              color: "#fff",
              fontSize: 15,
              outline: "none",
            }}
          />
        </div>

        {/* ================================================= */}
        {/* PASO 1: SELECCIÓN DE OBJETIVO (3D O 2D)           */}
        {/* ================================================= */}
        <div
          style={{
            background: "#131b2e",
            border: "1px solid #1e293b",
            borderRadius: 14,
            padding: 20,
            marginBottom: 24,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 12,
              marginBottom: 16,
            }}
          >
            <div>
              <h2
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  margin: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Scan size={20} color="#818cf8" />
                Paso 1: ¿Qué objeto físico vas a enfocar?
              </h2>
              <p style={{ color: "#94a3b8", fontSize: 13, margin: "4px 0 0" }}>
                Podés subir varias fotos de un mate, termo o bola de plasma para que la cámara lo reconozca desde cualquier ángulo.
              </p>
            </div>

            {/* Selector de Modo */}
            <div
              style={{
                display: "flex",
                background: "#0f172a",
                borderRadius: 10,
                padding: 4,
                border: "1px solid #334155",
                gap: 4,
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setTrackingMode("2d");
                  setAdjustTarget("item");
                }}
                style={{
                  padding: "8px 16px",
                  borderRadius: 8,
                  border: 0,
                  background:
                    trackingMode === "2d" ? "#6366f1" : "transparent",
                  color: "#fff",
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <ImageIcon size={16} />
                🖼️ Marcador Plano 2D (Carga de Imagen)
              </button>

              <button
                type="button"
                onClick={() => {
                  setTrackingMode("3d");
                  setAdjustTarget("item");
                }}
                style={{
                  padding: "8px 16px",
                  borderRadius: 8,
                  border: 0,
                  background:
                    trackingMode === "3d" ? "#6366f1" : "transparent",
                  color: "#fff",
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Box size={16} />
                📦 Objeto 3D Físico (Múltiples fotos)
              </button>

              <button
                type="button"
                onClick={() => {
                  setTrackingMode("plasma");
                  setAdjustTarget("plasma");
                }}
                style={{
                  padding: "8px 16px",
                  borderRadius: 8,
                  border: 0,
                  background:
                    trackingMode === "plasma"
                      ? "linear-gradient(135deg, #6366f1, #38bdf8)"
                      : "transparent",
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Sparkles size={16} />
                🔮 Bola de Plasma (Reconocimiento automático)
              </button>
            </div>
          </div>

          {/* MODO 1: BOLA DE PLASMA UNIVERSAL (CERO FOTOS) */}
          {trackingMode === "plasma" ? (
            <div
              style={{
                background:
                  "linear-gradient(135deg, rgba(99, 102, 241, 0.15), rgba(56, 189, 248, 0.1))",
                border: "1px solid rgba(99, 102, 241, 0.4)",
                borderRadius: 14,
                padding: "24px 20px",
                display: "flex",
                flexDirection: "column",
                gap: 16,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, #6366f1, #38bdf8)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 26,
                    boxShadow: "0 6px 20px rgba(99, 102, 241, 0.45)",
                    flexShrink: 0,
                  }}
                >
                  🔮
                </div>
                <div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: 17,
                      fontWeight: 800,
                      color: "#f8fafc",
                    }}
                  >
                    Modo Bola de Plasma Universal Activado
                  </h3>
                  <p style={{ margin: "4px 0 0", fontSize: 13, color: "#94a3b8" }}>
                    ¡No necesitás sacar ni subir fotos! Reconocimiento instantáneo para cualquier bola de plasma real.
                  </p>
                </div>
              </div>

              <div
                style={{
                  background: "rgba(15, 23, 42, 0.65)",
                  borderRadius: 10,
                  padding: 14,
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: 14,
                  fontSize: 13,
                  lineHeight: 1.5,
                }}
              >
                <div>
                  <span style={{ color: "#38bdf8", fontWeight: 700 }}>
                    ⚡ Cero fotos requeridas:
                  </span>
                  <p style={{ margin: "3px 0 0", color: "#cbd5e1", fontSize: 12 }}>
                    El vidrio de la bola es transparente y no tiene esquinas fijas. La Realidad Aumentada se activa directamente sobre tu bola sin esperas.
                  </p>
                </div>
                <div>
                  <span style={{ color: "#a855f7", fontWeight: 700 }}>
                    📐 Calibración de Tamaño (Paso 4):
                  </span>
                  <p style={{ margin: "3px 0 0", color: "#cbd5e1", fontSize: 12 }}>
                    En el Paso 4 vas a ver la esfera 3D realista con su tamaño real (10cm, 15cm, 20cm, 25cm) para calzar los átomos y GIFs exactamente.
                  </p>
                </div>
                <div>
                  <span style={{ color: "#4ade80", fontWeight: 700 }}>
                    📱 Animación Inmediata en Celular:
                  </span>
                  <p style={{ margin: "3px 0 0", color: "#cbd5e1", fontSize: 12 }}>
                    Al escanear el QR o abrir el visor, las animaciones envolverán tu bola en vivo desde el primer segundo.
                  </p>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                  paddingTop: 4,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    color: "#4ade80",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  <Check size={18} />
                  <span>Modo pre-configurado listo. Pasá a elegir animaciones mágicas y subir elementos.</span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    document
                      .getElementById("paso-2-section")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                  style={{
                    background: "linear-gradient(135deg, #6366f1, #38bdf8)",
                    color: "#fff",
                    border: 0,
                    borderRadius: 10,
                    padding: "10px 18px",
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    boxShadow: "0 4px 14px rgba(99, 102, 241, 0.4)",
                  }}
                >
                  <span>Elegir Animaciones Mágicas (Paso 2)</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          ) : trackingMode === "3d" ? (
            <div>
              <div
                style={{
                  background: "linear-gradient(135deg, rgba(99, 102, 241, 0.12), rgba(56, 189, 248, 0.08))",
                  border: "1px solid rgba(99, 102, 241, 0.35)",
                  borderRadius: 12,
                  padding: 16,
                  marginBottom: 16,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <Info
                    size={22}
                    color="#818cf8"
                    style={{ flexShrink: 0 }}
                  />
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc" }}>
                    🎯 ¿Por qué reconoce la foto pero le cuesta tomar el objeto real en 3D?
                  </div>
                </div>

                <div style={{ fontSize: 13, lineHeight: 1.6, color: "#cbd5e1" }}>
                  El motor de reconocimiento busca los puntos visuales exactos de la foto. Si le sacás una foto a tu mate o termo apoyado en un escritorio con monitores o pared detrás, <b>el 80% de los puntos quedan guardados en la mesa y el fondo</b>. Cuando luego le mostrás el objeto real en tu mano, ese fondo ya no está y la cámara no lo reconoce.
                </div>

                <div
                  style={{
                    background: "rgba(15, 23, 42, 0.6)",
                    borderRadius: 8,
                    padding: "10px 14px",
                    border: "1px solid rgba(255, 255, 255, 0.07)",
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: 10,
                    fontSize: 12,
                    lineHeight: 1.5,
                  }}
                >
                  <div>
                    <span style={{ color: "#38bdf8", fontWeight: 700 }}>1. ⚪ Fondo liso y uniforme:</span>
                    <p style={{ margin: "2px 0 0", color: "#94a3b8" }}>
                      Sacale la foto apoyado sobre una hoja blanca, cartulina o pared lisa sin otros objetos alrededor.
                    </p>
                  </div>
                  <div>
                    <span style={{ color: "#a855f7", fontWeight: 700 }}>2. 🔍 Primer plano (Zoom):</span>
                    <p style={{ margin: "2px 0 0", color: "#94a3b8" }}>
                      Que tu objeto ocupe el 75%-85% de la foto, bien centrado, enfocado y con buena luz.
                    </p>
                  </div>
                  <div>
                    <span style={{ color: "#4ade80", fontWeight: 700 }}>3. 🔄 2 a 4 fotos de varios lados:</span>
                    <p style={{ margin: "2px 0 0", color: "#94a3b8" }}>
                      Subí fotos del frente, perfiles y diagonal superior para que lo detecte lo gires como lo gires.
                    </p>
                  </div>
                </div>

                {/* Consejo específico para Bolas de Plasma y Vidrio */}
                <div
                  style={{
                    background: "rgba(245, 158, 11, 0.12)",
                    border: "1px solid rgba(245, 158, 11, 0.35)",
                    borderRadius: 8,
                    padding: "10px 14px",
                    marginTop: 6,
                  }}
                >
                  <div
                    style={{
                      fontWeight: 700,
                      color: "#fbbf24",
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 12,
                    }}
                  >
                    ⚡ Especial para Bolas de Plasma u objetos de vidrio transparente:
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: "#fef3c7",
                      lineHeight: 1.5,
                      marginTop: 4,
                    }}
                  >
                    El cristal transparente y los rayos de gas en movimiento no tienen esquinas fijas (la cámara ve a través del vidrio).<br />
                    • <b>En la cámara de RA:</b> Ahora tenés el nuevo botón <b>"⚡ Ver sobre la Bola de Plasma"</b> para que los átomos y rayos la envuelvan al instante sin depender de que la cámara distinga el cristal.<br />
                    • <b>Para reconocimiento automático:</b> Sacale fotos de cerca a la <b>BASE de plástico</b> de la bola (no al cristal) o apoyala sobre un <b>posavasos con diseño</b>.
                  </div>
                </div>
              </div>

              {/* Botón para subir varias fotos */}
              <div
                style={{
                  border: "2px dashed #334155",
                  borderRadius: 12,
                  padding: "24px 16px",
                  textAlign: "center",
                  background: "#0f172a",
                  cursor: "pointer",
                  marginBottom: 16,
                }}
                onClick={() =>
                  document.getElementById("multi-image-input")?.click()
                }
              >
                <input
                  id="multi-image-input"
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      const newFiles = Array.from(e.target.files);
                      setObjectImages((prev) => [...prev, ...newFiles]);
                      setCompileSuccess(false);
                      setCompilerError("");
                    }
                  }}
                />
                <Upload
                  size={32}
                  color="#818cf8"
                  style={{ margin: "0 auto 8px" }}
                />
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: 15,
                    color: "#f8fafc",
                  }}
                >
                  Subir fotos del objeto ({objectImages.length} cargadas)
                </div>
                <p
                  style={{
                    color: "#94a3b8",
                    fontSize: 13,
                    margin: "4px 0 0",
                  }}
                >
                  Hacé clic acá para seleccionar varias fotos a la vez (PNG, JPG, WebP)
                </p>
              </div>

              {/* Galería de fotos del objeto */}
              {objectImages.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: 10,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: "#cbd5e1",
                      }}
                    >
                      Ángulos capturados ({objectImages.length}):
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setObjectImages([]);
                        setCompileSuccess(false);
                      }}
                      style={{
                        background: "none",
                        border: 0,
                        color: "#f87171",
                        fontSize: 12,
                        cursor: "pointer",
                      }}
                    >
                      Limpiar todas
                    </button>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fill, minmax(130px, 1fr))",
                      gap: 12,
                    }}
                  >
                    {objectImages.map((file, idx) => {
                      const previewUrl = URL.createObjectURL(file);
                      return (
                        <div
                          key={idx}
                          style={{
                            background: "#1e293b",
                            borderRadius: 10,
                            padding: 8,
                            position: "relative",
                            border:
                              idx === 0
                                ? "2px solid #6366f1"
                                : "1px solid #334155",
                          }}
                        >
                          <img
                            src={previewUrl}
                            alt={`Ángulo ${idx + 1}`}
                            style={{
                              width: "100%",
                              height: 100,
                              objectFit: "cover",
                              borderRadius: 6,
                              marginBottom: 6,
                            }}
                          />
                          <div
                            style={{
                              fontSize: 11,
                              color: idx === 0 ? "#818cf8" : "#94a3b8",
                              fontWeight: 600,
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {idx === 0
                              ? "⭐ Vista Principal"
                              : `Ángulo ${idx + 1}`}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setObjectImages((prev) =>
                                prev.filter((_, i) => i !== idx)
                              );
                              setCompileSuccess(false);
                            }}
                            style={{
                              position: "absolute",
                              top: 4,
                              right: 4,
                              background: "rgba(0,0,0,0.7)",
                              border: 0,
                              borderRadius: "50%",
                              width: 24,
                              height: 24,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              color: "#f87171",
                              cursor: "pointer",
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Botón Compilar .mind automáticamente + Opciones de Carga */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 12,
                  marginTop: 12,
                }}
              >
                <button
                  type="button"
                  disabled={compiling || objectImages.length === 0}
                  onClick={compileObjectToMind}
                  style={{
                    padding: "12px 24px",
                    borderRadius: 10,
                    border: 0,
                    background: compileSuccess
                      ? "#10b981"
                      : compiling
                      ? "#475569"
                      : "linear-gradient(135deg, #6366f1, #4f46e5)",
                    color: "#fff",
                    fontWeight: 700,
                    fontSize: 14,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    cursor:
                      compiling || objectImages.length === 0
                        ? "not-allowed"
                        : "pointer",
                    boxShadow: "0 4px 14px rgba(99, 102, 241, 0.3)",
                  }}
                >
                  {compiling ? (
                    <>
                      <RefreshCw
                        size={16}
                        style={{ animation: "spin 1s linear infinite" }}
                      />
                      Compilando reconocimiento 3D... ({compileProgress}%)
                    </>
                  ) : compileSuccess ? (
                    <>
                      <Check size={18} />
                      ¡Reconocimiento 3D Listo! ({objectImages.length} ángulos)
                    </>
                  ) : (
                    <>
                      <Sparkles size={18} />
                      Compilar Reconocimiento (.mind) Automáticamente
                    </>
                  )}
                </button>

                {/* Subir archivo .mind directamente */}
                <label
                  style={{
                    padding: "12px 18px",
                    borderRadius: 10,
                    border: "1px solid #334155",
                    background: "#1e293b",
                    color: "#cbd5e1",
                    fontSize: 13,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    cursor: "pointer",
                  }}
                >
                  <FileCode size={16} color="#818cf8" />
                  Subir archivo .mind ya compilado
                  <input
                    type="file"
                    accept=".mind"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        setTargetFile(e.target.files[0]);
                        setCompileSuccess(true);
                      }
                    }}
                  />
                </label>

                {compileSuccess && targetFile && (
                  <button
                    type="button"
                    onClick={() => {
                      const url = URL.createObjectURL(targetFile);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = targetFile.name;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    style={{
                      padding: "12px 18px",
                      borderRadius: 10,
                      border: "1px solid #334155",
                      background: "#1e293b",
                      color: "#cbd5e1",
                      fontSize: 13,
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      cursor: "pointer",
                    }}
                  >
                    <Download size={14} />
                    Guardar copia de .mind
                  </button>
                )}
              </div>

              {compilerError && (
                <div
                  style={{
                    marginTop: 14,
                    padding: "12px 16px",
                    borderRadius: 10,
                    background: "rgba(239, 68, 68, 0.12)",
                    border: "1px solid rgba(239, 68, 68, 0.3)",
                    color: "#fca5a5",
                    fontSize: 13,
                    lineHeight: 1.5,
                  }}
                >
                  <b>Aviso:</b> {compilerError}
                  <div style={{ marginTop: 8 }}>
                    👉 Podés arrastrar tus fotos a la herramienta oficial de MindAR en:{" "}
                    <a
                      href="https://hiukim.github.io/mind-ar-js-doc/tools/compile"
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: "#38bdf8", textDecoration: "underline" }}
                    >
                      Compilador Web Oficial de MindAR
                    </a>{" "}
                    y cargar directamente el archivo <b>.mind</b> descargado con el botón de arriba.
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* MODO MARCADOR PLANO 2D */
            <div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                  gap: 16,
                }}
              >
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#cbd5e1",
                      marginBottom: 8,
                    }}
                  >
                    Imagen del marcador (Póster, Tarjeta, etc.):
                  </label>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    onChange={(e) => {
                      setMarkerFile(e.target.files?.[0] || null);
                      setCompileSuccess(false);
                    }}
                  />
                  {markerFile && (
                    <div
                      style={{
                        marginTop: 8,
                        color: "#4ade80",
                        fontSize: 13,
                      }}
                    >
                      ✓ {markerFile.name}
                    </div>
                  )}
                </div>

                <div style={{ alignSelf: "end", display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    disabled={compiling || !markerFile}
                    onClick={compileObjectToMind}
                    style={{
                      padding: "12px 20px",
                      borderRadius: 10,
                      border: 0,
                      background: compileSuccess
                        ? "#10b981"
                        : compiling
                        ? "#475569"
                        : "#6366f1",
                      color: "#fff",
                      fontWeight: 600,
                      fontSize: 14,
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      cursor:
                        compiling || !markerFile
                          ? "not-allowed"
                          : "pointer",
                    }}
                  >
                    {compiling ? (
                      `Compilando... (${compileProgress}%)`
                    ) : compileSuccess ? (
                      <>
                        <Check size={16} /> Marcador .mind compilado
                      </>
                    ) : (
                      <>
                        <Sparkles size={16} /> Compilar marcador .mind
                      </>
                    )}
                  </button>

                  <label
                    style={{
                      padding: "12px 18px",
                      borderRadius: 10,
                      border: "1px solid #334155",
                      background: "#1e293b",
                      color: "#cbd5e1",
                      fontSize: 13,
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      cursor: "pointer",
                    }}
                  >
                    <FileCode size={16} color="#818cf8" />
                    Subir .mind
                    <input
                      type="file"
                      accept=".mind"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        if (e.target.files?.[0]) {
                          setTargetFile(e.target.files[0]);
                          setCompileSuccess(true);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ================================================= */}
        {/* PASO 2: ANIMACIONES MÁGICAS AR AUTOMÁTICAS         */}
        {/* ================================================= */}
        <div
          id="paso-2-section"
          style={{
            background: "#131b2e",
            border: "1px solid #1e293b",
            borderRadius: 14,
            padding: 20,
            marginBottom: 24,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 12,
              marginBottom: 16,
            }}
          >
            <div>
              <h2
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  margin: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Wand2 size={20} color="#818cf8" />
                Paso 2: Animaciones Mágicas en Realidad Aumentada
              </h2>
              <p style={{ color: "#94a3b8", fontSize: 13, margin: "4px 0 0" }}>
                ¡Podés seleccionar varias animaciones a la vez! Se generarán automáticamente alrededor del objeto al enfocarlo con la cámara.
              </p>
            </div>

            {/* Barra de Ajustes de Color, Ritmo e Iluminación */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                flexWrap: "wrap",
                background: "#0f172a",
                padding: "10px 16px",
                borderRadius: 12,
                border: "1px solid #334155",
              }}
            >
              {/* Color de Energía */}
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 13, color: "#cbd5e1", fontWeight: 600 }}>
                  Color:
                </span>
                <input
                  type="color"
                  value={effectColor}
                  onChange={(e) => setEffectColor(e.target.value)}
                  style={{
                    border: 0,
                    background: "none",
                    width: 28,
                    height: 28,
                    cursor: "pointer",
                  }}
                  title="Color de los efectos"
                />
                <div style={{ display: "flex", gap: 5 }}>
                  {[
                    { name: "Cyan Plasma", color: "#38bdf8" },
                    { name: "Violeta Tesla", color: "#a855f7" },
                    { name: "Oro Alquímico", color: "#fbbf24" },
                    { name: "Fuego", color: "#f97316" },
                    { name: "Verde Neón", color: "#22c55e" },
                    { name: "Blanco Arco", color: "#f8fafc" },
                  ].map((item) => (
                    <button
                      key={item.color}
                      type="button"
                      onClick={() => setEffectColor(item.color)}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: "50%",
                        background: item.color,
                        border:
                          effectColor === item.color
                            ? "2px solid #fff"
                            : "1px solid #475569",
                        cursor: "pointer",
                      }}
                      title={item.name}
                    />
                  ))}
                </div>
              </div>

              <div style={{ width: 1, height: 24, background: "#334155" }} />

              {/* Ritmo y Delicadeza del Movimiento */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13, color: "#cbd5e1", fontWeight: 600 }}>
                  Movimiento:
                </span>
                <div style={{ display: "flex", gap: 4 }}>
                  {[
                    { name: "🎬 Cinemático", speed: 0.45 },
                    { name: "✨ Suave y Delicado", speed: 0.75 },
                    { name: "⚡ Dinámico", speed: 1.1 },
                  ].map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => setEffectSpeed(preset.speed)}
                      style={{
                        padding: "3px 8px",
                        borderRadius: 6,
                        fontSize: 11,
                        fontWeight: 600,
                        background:
                          Math.abs(effectSpeed - preset.speed) < 0.05
                            ? "#4f46e5"
                            : "#1e293b",
                        color:
                          Math.abs(effectSpeed - preset.speed) < 0.05
                            ? "#fff"
                            : "#94a3b8",
                        border:
                          Math.abs(effectSpeed - preset.speed) < 0.05
                            ? "1px solid #818cf8"
                            : "1px solid #334155",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    type="range"
                    min="0.2"
                    max="1.5"
                    step="0.05"
                    value={effectSpeed}
                    onChange={(e) => setEffectSpeed(parseFloat(e.target.value))}
                    style={{ width: 70, accentColor: "#818cf8", cursor: "pointer" }}
                    title="Ajuste fino de velocidad"
                  />
                  <span style={{ fontSize: 11, color: "#94a3b8", minWidth: 32 }}>
                    {Math.round(effectSpeed * 100)}%
                  </span>
                </div>
              </div>

              <div style={{ width: 1, height: 24, background: "#334155" }} />

              {/* Intensidad de Iluminación Eléctrica */}
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span
                  style={{
                    fontSize: 13,
                    color: "#cbd5e1",
                    fontWeight: 600,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <Zap size={14} color="#38bdf8" /> Luz:
                </span>
                <input
                  type="range"
                  min="0.4"
                  max="2.5"
                  step="0.1"
                  value={effectIntensity}
                  onChange={(e) => setEffectIntensity(parseFloat(e.target.value))}
                  style={{ width: 65, accentColor: "#38bdf8", cursor: "pointer" }}
                  title="Intensidad de luz eléctrica"
                />
                <span style={{ fontSize: 11, color: "#94a3b8", minWidth: 28 }}>
                  {effectIntensity.toFixed(1)}x
                </span>
              </div>
            </div>
          </div>

          {/* Grilla de Animaciones Mágicas */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 14,
            }}
          >
            {AVAILABLE_MAGIC_EFFECTS.map((eff) => {
              const isActive = activeEffects.includes(eff.id);
              return (
                <div
                  key={eff.id}
                  onClick={() => toggleMagicEffect(eff.id)}
                  style={{
                    background: isActive
                      ? "rgba(99, 102, 241, 0.15)"
                      : "#0f172a",
                    border: isActive
                      ? "2px solid #818cf8"
                      : "1px solid #334155",
                    borderRadius: 12,
                    padding: 16,
                    cursor: "pointer",
                    transition: "all 0.2s ease",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    boxShadow: isActive
                      ? "0 4px 16px rgba(99, 102, 241, 0.25)"
                      : "none",
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginBottom: 8,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 8,
                            background: isActive
                              ? "rgba(129, 140, 248, 0.2)"
                              : "#1e293b",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: isActive ? "#818cf8" : "#94a3b8",
                          }}
                        >
                          {eff.id === "atoms" && <Atom size={20} />}
                          {eff.id === "lightning" && <Zap size={20} />}
                          {eff.id === "portal" && <CircleDot size={20} />}
                          {eff.id === "stardust" && <Stars size={20} />}
                          {eff.id === "fire" && <Flame size={20} />}
                          {eff.id === "shockwave" && <Radio size={20} />}
                        </div>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: 14,
                            color: isActive ? "#fff" : "#cbd5e1",
                          }}
                        >
                          {eff.name}
                        </span>
                      </div>

                      <div
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 6,
                          border: isActive
                            ? "2px solid #818cf8"
                            : "2px solid #475569",
                          background: isActive ? "#6366f1" : "transparent",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {isActive && <Check size={14} color="#fff" />}
                      </div>
                    </div>

                    <p
                      style={{
                        color: "#94a3b8",
                        fontSize: 12,
                        lineHeight: 1.4,
                        margin: 0,
                      }}
                    >
                      {eff.description}
                    </p>
                  </div>

                  <div
                    style={{
                      marginTop: 12,
                      fontSize: 11,
                      fontWeight: 600,
                      color: isActive ? "#34d399" : "#64748b",
                    }}
                  >
                    {isActive ? "✓ Animación Activa" : "+ Clic para agregar"}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ================================================= */}
        {/* PASO 3: MULTI-ELEMENTOS DE CONTENIDO AR           */}
        {/* ================================================= */}
        <div
          style={{
            background: "#131b2e",
            border: "1px solid #1e293b",
            borderRadius: 14,
            padding: 20,
            marginBottom: 24,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 12,
              marginBottom: 16,
            }}
          >
            <div>
              <h2
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  margin: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Layers size={20} color="#818cf8" />
                Paso 3: Elementos de Contenido AR ({arItems.length} agregados)
              </h2>
              <p style={{ color: "#94a3b8", fontSize: 13, margin: "4px 0 0" }}>
                ¡Ahora podés agregar múltiples cosas a la misma imagen! GIFs animados sin fondo, videos con transparencia, imágenes y modelos 3D combinados.
              </p>
            </div>

            {/* Botón para agregar contenido */}
            <div>
              <input
                id="add-ar-item-input"
                type="file"
                multiple
                accept=".mp4,.webm,.mov,.png,.webp,.jpg,.jpeg,.gif,.glb,.gltf"
                style={{ display: "none" }}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    addArItemsFromFiles(Array.from(e.target.files));
                    e.target.value = "";
                  }
                }}
              />
              <button
                type="button"
                onClick={() =>
                  document.getElementById("add-ar-item-input")?.click()
                }
                style={{
                  background: "linear-gradient(135deg, #6366f1, #8b5cf6)",
                  border: 0,
                  color: "#fff",
                  fontWeight: 600,
                  fontSize: 14,
                  padding: "10px 18px",
                  borderRadius: 8,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  boxShadow: "0 4px 12px rgba(99, 102, 241, 0.3)",
                }}
              >
                <Plus size={16} />
                Subir Elementos (Podés seleccionar varios a la vez)
              </button>
            </div>
          </div>

          {/* Lista de Elementos Agregados */}
          {arItems.length === 0 ? (
            <div
              style={{
                border: "2px dashed #6366f1",
                borderRadius: 12,
                padding: "28px 16px",
                textAlign: "center",
                background: "#0f172a",
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  addArItemsFromFiles(Array.from(e.dataTransfer.files));
                }
              }}
              onClick={() =>
                document.getElementById("add-ar-item-input")?.click()
              }
            >
              <Upload
                size={32}
                color="#818cf8"
                style={{ margin: "0 auto 8px" }}
              />
              <div style={{ fontWeight: 700, fontSize: 15, color: "#f8fafc" }}>
                Hacé clic acá o arrastrá varios archivos a la vez
              </div>
              <p style={{ color: "#94a3b8", fontSize: 13, margin: "6px 0 0" }}>
                Podés subir <b>múltiples GIFs transparentes, videos, imágenes y modelos 3D juntos</b> para que aparezcan todos en la Realidad Aumentada.
              </p>
            </div>
          ) : (
            <div>
              {/* Tarjetas de elementos */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                  gap: 12,
                  marginBottom: 16,
                }}
              >
                {arItems.map((item, idx) => {
                  const isSelected = activeItem?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => setActiveItemId(item.id)}
                      style={{
                        background: isSelected
                          ? "rgba(99, 102, 241, 0.12)"
                          : "#0f172a",
                        border: isSelected
                          ? "2px solid #818cf8"
                          : "1px solid #334155",
                        borderRadius: 10,
                        padding: 12,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 6,
                            background: "#1e293b",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "#818cf8",
                            flexShrink: 0,
                          }}
                        >
                          {item.type === "video" && <Video size={16} />}
                          {item.type === "image" && <ImageIcon size={16} />}
                          {item.type === "gif" && <Sparkles size={16} color="#38bdf8" />}
                          {item.type === "glb" && <Box size={16} />}
                        </div>

                        <div style={{ overflow: "hidden" }}>
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 600,
                              color: isSelected ? "#fff" : "#cbd5e1",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            #{idx + 1}: {item.name}
                          </div>
                          <div style={{ fontSize: 11, color: "#94a3b8" }}>
                            {item.type === "gif" ? "GIF ANIMADO (TRANSPARENTE)" : item.type.toUpperCase()} • Escala: {item.scale}x
                            {item.chromaEnabled && " • Chroma"}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeArItem(item.id);
                        }}
                        style={{
                          background: "none",
                          border: 0,
                          color: "#f87171",
                          cursor: "pointer",
                          padding: 4,
                          flexShrink: 0,
                        }}
                        title="Eliminar elemento"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  );
                })}

                {/* Botón rápido para agregar más elementos */}
                <div
                  onClick={() =>
                    document.getElementById("add-ar-item-input")?.click()
                  }
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      addArItemsFromFiles(Array.from(e.dataTransfer.files));
                    }
                  }}
                  style={{
                    border: "2px dashed #6366f1",
                    borderRadius: 10,
                    padding: 14,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    background: "rgba(99, 102, 241, 0.06)",
                    transition: "all 0.2s ease",
                  }}
                >
                  <Plus size={18} color="#818cf8" />
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#cbd5e1",
                    }}
                  >
                    + Agregar otro archivo (o arrastrarlo acá)
                  </span>
                </div>
              </div>

              {/* Opciones individuales para el elemento seleccionado */}
              {activeItem && (activeItem.type === "video" || activeItem.type === "image" || activeItem.type === "gif") && (
                <div
                  style={{
                    background: "#0f172a",
                    border: "1px solid #1e293b",
                    borderRadius: 10,
                    padding: 14,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: 10,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        color: "#f8fafc",
                      }}
                    >
                      <Palette size={16} color="#818cf8" />
                      Quitar Fondo (Chroma Key) para: <i>{activeItem.name}</i>
                    </span>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        cursor: "pointer",
                        fontSize: 13,
                        color: activeItem.chromaEnabled ? "#4ade80" : "#94a3b8",
                        fontWeight: 600,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={activeItem.chromaEnabled}
                        onChange={(e) =>
                          updateActiveItem({ chromaEnabled: e.target.checked })
                        }
                        style={{ cursor: "pointer" }}
                      />
                      {activeItem.chromaEnabled ? "Activo" : "Desactivado"}
                    </label>
                  </div>

                  {activeItem.chromaEnabled && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          alignItems: "center",
                        }}
                      >
                        <span style={{ fontSize: 12, color: "#94a3b8" }}>
                          Color a eliminar:
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveItem({ chromaColor: "#00ff00" })
                          }
                          style={{
                            background: "#00ff00",
                            border:
                              activeItem.chromaColor === "#00ff00"
                                ? "2px solid #fff"
                                : "0",
                            width: 24,
                            height: 24,
                            borderRadius: "50%",
                            cursor: "pointer",
                          }}
                          title="Verde"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveItem({ chromaColor: "#000000" })
                          }
                          style={{
                            background: "#000000",
                            border:
                              activeItem.chromaColor === "#000000"
                                ? "2px solid #fff"
                                : "1px solid #475569",
                            width: 24,
                            height: 24,
                            borderRadius: "50%",
                            cursor: "pointer",
                          }}
                          title="Negro"
                        />
                        <input
                          type="color"
                          value={activeItem.chromaColor}
                          onChange={(e) =>
                            updateActiveItem({ chromaColor: e.target.value })
                          }
                          style={{
                            border: 0,
                            background: "none",
                            width: 30,
                            height: 30,
                            cursor: "pointer",
                          }}
                          title="Color personalizado"
                        />
                      </div>

                      <div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 12,
                            color: "#cbd5e1",
                          }}
                        >
                          <span>Tolerancia:</span>
                          <b>{activeItem.chromaSimilarity.toFixed(2)}</b>
                        </div>
                        <input
                          type="range"
                          min="0.05"
                          max="0.8"
                          step="0.01"
                          value={activeItem.chromaSimilarity}
                          onChange={(e) =>
                            updateActiveItem({
                              chromaSimilarity: parseFloat(e.target.value),
                            })
                          }
                          style={{ width: "100%" }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ================================================= */}
        {/* PASO 4: VISOR 3D Y AJUSTE DE TAMAÑO               */}
        {/* ================================================= */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.6fr) minmax(320px, 1fr)",
            gap: 20,
            marginBottom: 24,
          }}
        >
          {/* VISOR 3D */}
          <div
            style={{
              background: "#131b2e",
              border: "1px solid #1e293b",
              borderRadius: 14,
              padding: 16,
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* BARRA SUPERIOR DEL VISOR */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 10,
                marginBottom: 12,
              }}
            >
              <div>
                <h3
                  style={{
                    fontSize: 16,
                    fontWeight: 700,
                    margin: 0,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Eye size={18} color="#818cf8" />
                  Visualizador de Tamaño & Composición 3D
                </h3>
              </div>

              {/* Botones de Fondo */}
              <div
                style={{
                  display: "flex",
                  background: "#0f172a",
                  borderRadius: 8,
                  padding: 2,
                  border: "1px solid #334155",
                }}
              >
                <button
                  type="button"
                  onClick={() => setBackgroundMode("checkerboard")}
                  title="Fondo Tablero (Comprobar Transparencia)"
                  style={{
                    background:
                      backgroundMode === "checkerboard"
                        ? "#334155"
                        : "transparent",
                    border: 0,
                    borderRadius: 6,
                    padding: "4px 8px",
                    color: "#fff",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  🏁 Transparencia
                </button>
                <button
                  type="button"
                  onClick={() => setBackgroundMode("dark")}
                  title="Fondo Oscuro"
                  style={{
                    background:
                      backgroundMode === "dark" ? "#334155" : "transparent",
                    border: 0,
                    borderRadius: 6,
                    padding: "4px 8px",
                    color: "#fff",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  Oscuro
                </button>
                <button
                  type="button"
                  onClick={() => setBackgroundMode("light")}
                  title="Fondo Claro"
                  style={{
                    background:
                      backgroundMode === "light"
                        ? "#334155"
                        : "transparent",
                    border: 0,
                    borderRadius: 6,
                    padding: "4px 8px",
                    color: "#fff",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  Claro
                </button>
              </div>
            </div>

            {/* BOTONES DE ÁNGULOS DE CÁMARA */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 10,
                flexWrap: "wrap",
              }}
            >
              <span style={{ fontSize: 12, color: "#94a3b8" }}>Vistas:</span>
              <button
                type="button"
                onClick={() => setCameraView("perspective")}
                style={{
                  background: "#1e293b",
                  border: "1px solid #334155",
                  color: "#cbd5e1",
                  borderRadius: 6,
                  padding: "4px 10px",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                3D Perspectiva
              </button>
              <button
                type="button"
                onClick={() => setCameraView("front")}
                style={{
                  background: "#1e293b",
                  border: "1px solid #334155",
                  color: "#cbd5e1",
                  borderRadius: 6,
                  padding: "4px 10px",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                Frontal
              </button>
              <button
                type="button"
                onClick={() => setCameraView("top")}
                style={{
                  background: "#1e293b",
                  border: "1px solid #334155",
                  color: "#cbd5e1",
                  borderRadius: 6,
                  padding: "4px 10px",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                Superior
              </button>
              <button
                type="button"
                onClick={() => setCameraView("side")}
                style={{
                  background: "#1e293b",
                  border: "1px solid #334155",
                  color: "#cbd5e1",
                  borderRadius: 6,
                  padding: "4px 10px",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                Lateral
              </button>

              <div style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
                {trackingMode === "plasma" && (
                  <label
                    title="Mostrar/ocultar modelo 3D de la bola de plasma en el editor"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 12,
                      color: "#38bdf8",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={showPlasmaRef}
                      onChange={(e) => setShowPlasmaRef(e.target.checked)}
                    />
                    🔮 Bola 3D Guía
                  </label>
                )}
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 12,
                    color: "#94a3b8",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={showGrid}
                    onChange={(e) => setShowGrid(e.target.checked)}
                  />
                  Cuadrícula
                </label>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 12,
                    color: "#94a3b8",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={showBoundingBox}
                    onChange={(e) => setShowBoundingBox(e.target.checked)}
                  />
                  Caja 3D
                </label>
                <label
                  title="Mostrar/ocultar foto de referencia en el visor"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 12,
                    color: "#94a3b8",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={showMarkerGuide}
                    onChange={(e) => setShowMarkerGuide(e.target.checked)}
                  />
                  Foto Guía
                </label>

                <button
                  type="button"
                  onClick={() => {
                    if (trackingMode !== "plasma" && !targetUrl && !targetFile) {
                      alert("Para probar en 2D/3D primero cargá la imagen y compilá el archivo .mind.");
                      return;
                    }
                    if (arItems.length === 0 && activeEffects.length === 0) {
                      alert("Agregá al menos una animación mágica o elemento de contenido.");
                      return;
                    }
                    setDirectArPreview(true);
                    setArStarted(true);
                  }}
                  style={{
                    background: "linear-gradient(135deg, #0284c7, #6366f1)",
                    border: 0,
                    borderRadius: 16,
                    color: "#fff",
                    padding: "4px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    marginLeft: 8,
                    boxShadow: "0 2px 10px rgba(99, 102, 241, 0.4)",
                  }}
                >
                  <Camera size={14} />
                  ⚡ Probar Cámara RA
                </button>
              </div>
            </div>

            {/* CONTENEDOR THREE.JS */}
            <div
              style={{
                position: "relative",
                width: "100%",
                height: 520,
                borderRadius: 12,
                overflow: "hidden",
                border: "1px solid #334155",
                backgroundColor:
                  backgroundMode === "checkerboard"
                    ? "#0f172a"
                    : backgroundMode === "dark"
                    ? "#020617"
                    : "#f1f5f9",
                backgroundImage:
                  backgroundMode === "checkerboard"
                    ? "linear-gradient(45deg, #1e293b 25%, transparent 25%), linear-gradient(-45deg, #1e293b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1e293b 75%), linear-gradient(-45deg, transparent 75%, #1e293b 75%)"
                    : "none",
                backgroundSize:
                  backgroundMode === "checkerboard" ? "20px 20px" : undefined,
                backgroundPosition:
                  backgroundMode === "checkerboard"
                    ? "0 0, 0 10px, 10px -10px, -10px 0px"
                    : undefined,
              }}
            >
              <div
                ref={previewRef}
                style={{ width: "100%", height: "100%", touchAction: "none" }}
              />

              {/* HUD FLOTANTE CON MEDIDAS EN TIEMPO REAL */}
              <div
                style={{
                  position: "absolute",
                  bottom: 12,
                  left: 12,
                  right: 12,
                  background: "rgba(15, 23, 42, 0.88)",
                  backdropFilter: "blur(10px)",
                  border: "1px solid rgba(99, 102, 241, 0.3)",
                  borderRadius: 10,
                  padding: "10px 14px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 10,
                  fontSize: 13,
                  color: "#cbd5e1",
                  boxShadow: "0 6px 16px rgba(0,0,0,0.4)",
                  pointerEvents: "none",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <span style={{ fontWeight: 700, color: "#818cf8" }}>
                    📐 Tamaño en vida real:
                  </span>
                  <span>
                    Ancho: <b>{realWidthCm} cm</b>
                  </span>
                  <span>
                    Alto: <b>{realHeightCm} cm</b>
                  </span>
                  <span>
                    Prof: <b>{realDepthCm} cm</b>
                  </span>
                </div>

                <div style={{ color: "#94a3b8", fontSize: 12 }}>
                  Elemento activo:{" "}
                  <b style={{ color: "#38bdf8" }}>
                    {activeItem ? activeItem.name : "Ninguno"}
                  </b>{" "}
                  • Capas: <b style={{ color: "#34d399" }}>{arItems.length}</b>{" "}
                  • Efectos:{" "}
                  <b style={{ color: "#818cf8" }}>{activeEffects.length}</b>
                </div>
              </div>
            </div>
          </div>

          {/* PANEL DE CONTROL DE TAMAÑO, POSICIÓN Y CALIBRACIÓN (COSAS SUBIDAS Y ANIMACIÓN) */}
          <div
            style={{
              background: "#131b2e",
              border: "1px solid #1e293b",
              borderRadius: 14,
              padding: 20,
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            {/* PESTAÑAS: SELECCIONAR QUÉ CALIBRAR */}
            <div
              style={{
                display: "flex",
                background: "#0f172a",
                borderRadius: 10,
                padding: 4,
                border: "1px solid #334155",
                gap: 4,
                flexWrap: "wrap",
              }}
            >
              {trackingMode === "plasma" && (
                <button
                  type="button"
                  onClick={() => setAdjustTarget("plasma")}
                  style={{
                    flex: 1,
                    minWidth: 120,
                    padding: "8px 10px",
                    borderRadius: 7,
                    fontSize: 12,
                    fontWeight: 700,
                    background:
                      adjustTarget === "plasma" ? "#6366f1" : "transparent",
                    color: adjustTarget === "plasma" ? "#fff" : "#94a3b8",
                    border: 0,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    transition: "all 0.15s ease",
                  }}
                >
                  <Sparkles size={15} />
                  🔮 Bola de Plasma ({plasmaBallSizeCm}cm)
                </button>
              )}

              <button
                type="button"
                onClick={() => setAdjustTarget("item")}
                style={{
                  flex: 1,
                  minWidth: 120,
                  padding: "8px 10px",
                  borderRadius: 7,
                  fontSize: 12,
                  fontWeight: 700,
                  background:
                    adjustTarget === "item" ? "#4f46e5" : "transparent",
                  color: adjustTarget === "item" ? "#fff" : "#94a3b8",
                  border: 0,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  transition: "all 0.15s ease",
                }}
              >
                <Box size={15} />
                Cosas Subidas {arItems.length > 0 && `(${arItems.length})`}
              </button>

              <button
                type="button"
                onClick={() => setAdjustTarget("fx")}
                style={{
                  flex: 1,
                  minWidth: 120,
                  padding: "8px 10px",
                  borderRadius: 7,
                  fontSize: 12,
                  fontWeight: 700,
                  background:
                    adjustTarget === "fx" ? "#4f46e5" : "transparent",
                  color: adjustTarget === "fx" ? "#fff" : "#94a3b8",
                  border: 0,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  transition: "all 0.15s ease",
                }}
              >
                <Wand2 size={15} />
                Animación AR {activeEffects.length > 0 && `(${activeEffects.length})`}
              </button>
            </div>

            {/* MODO 0: AJUSTE DE TAMAÑO DE LA BOLA DE PLASMA */}
            {adjustTarget === "plasma" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div>
                  <h3
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      margin: "0 0 4px",
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <Sparkles size={18} color="#818cf8" />
                    Tamaño de tu Bola de Plasma Real
                  </h3>
                  <p style={{ color: "#94a3b8", fontSize: 12, margin: 0 }}>
                    Ajustá el diámetro exacto de la esfera para calibrar la animación alrededor de la bola física.
                  </p>
                </div>

                {/* Tarjeta de Medida Principal */}
                <div
                  style={{
                    background:
                      "linear-gradient(135deg, rgba(99, 102, 241, 0.15), rgba(56, 189, 248, 0.1))",
                    border: "1px solid rgba(99, 102, 241, 0.35)",
                    borderRadius: 12,
                    padding: 16,
                    textAlign: "center",
                  }}
                >
                  <div style={{ fontSize: 13, color: "#cbd5e1" }}>
                    Diámetro de la Esfera:
                  </div>
                  <div
                    style={{
                      fontSize: 32,
                      fontWeight: 800,
                      color: "#38bdf8",
                      margin: "4px 0",
                      letterSpacing: "-0.5px",
                    }}
                  >
                    {plasmaBallSizeCm} cm
                  </div>
                  <div style={{ fontSize: 12, color: "#94a3b8" }}>
                    Radio virtual: {(plasmaBallSizeCm / 2).toFixed(1)} cm • Escala RA: {(plasmaBallSizeCm / 15).toFixed(2)}x
                  </div>
                </div>

                {/* Botones de tamaños estándar preconfigurados */}
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: 12,
                      fontWeight: 600,
                      color: "#cbd5e1",
                      marginBottom: 8,
                    }}
                  >
                    Medidas comerciales más comunes:
                  </label>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 8,
                    }}
                  >
                    {[
                      { size: 10, label: "10 cm (USB / Chica)" },
                      { size: 15, label: "15 cm (6\" / Estándar)" },
                      { size: 20, label: "20 cm (8\" / Grande)" },
                      { size: 25, label: "25 cm (Extra Grande)" },
                    ].map((preset) => (
                      <button
                        key={preset.size}
                        type="button"
                        onClick={() => {
                          setPlasmaBallSizeCm(preset.size);
                          setFxScale(Number((preset.size / 15).toFixed(2)));
                        }}
                        style={{
                          padding: "10px 8px",
                          borderRadius: 8,
                          border:
                            plasmaBallSizeCm === preset.size
                              ? "2px solid #38bdf8"
                              : "1px solid #334155",
                          background:
                            plasmaBallSizeCm === preset.size
                              ? "rgba(56, 189, 248, 0.18)"
                              : "#0f172a",
                          color:
                            plasmaBallSizeCm === preset.size
                              ? "#fff"
                              : "#94a3b8",
                          fontWeight: 700,
                          fontSize: 12,
                          cursor: "pointer",
                          transition: "all 0.15s ease",
                        }}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Slider continuo de diámetro */}
                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12,
                      color: "#cbd5e1",
                      marginBottom: 6,
                    }}
                  >
                    <span>Ajuste fino milimétrico:</span>
                    <b style={{ color: "#38bdf8" }}>{plasmaBallSizeCm} cm</b>
                  </div>
                  <input
                    type="range"
                    min="8"
                    max="35"
                    step="0.5"
                    value={plasmaBallSizeCm}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setPlasmaBallSizeCm(val);
                    }}
                    style={{ width: "100%", cursor: "pointer", accentColor: "#6366f1" }}
                  />
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 10,
                      color: "#64748b",
                      marginTop: 2,
                    }}
                  >
                    <span>8 cm</span>
                    <span>15 cm</span>
                    <span>25 cm</span>
                    <span>35 cm</span>
                  </div>
                </div>

                {/* Botón sincronizar órbita de animación mágica */}
                <button
                  type="button"
                  onClick={() => {
                    const scaled = Number((plasmaBallSizeCm / 15).toFixed(2));
                    setFxScale(scaled);
                  }}
                  style={{
                    background: "linear-gradient(135deg, #4f46e5, #06b6d4)",
                    color: "#fff",
                    border: 0,
                    borderRadius: 10,
                    padding: "12px 14px",
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    boxShadow: "0 4px 14px rgba(79, 70, 229, 0.35)",
                  }}
                >
                  <Sparkles size={16} />
                  <span>Auto-Adaptar Órbitas de Átomos al Tamaño ({plasmaBallSizeCm} cm)</span>
                </button>

                {/* Cuadro informativo */}
                <div
                  style={{
                    background: "#0f172a",
                    border: "1px solid #1e293b",
                    borderRadius: 10,
                    padding: 12,
                    fontSize: 12,
                    lineHeight: 1.5,
                    color: "#94a3b8",
                  }}
                >
                  💡 <b style={{ color: "#f8fafc" }}>¿Cómo calibrar?</b> En el visor 3D de la izquierda podés ver la esfera de cristal con sus rayos internos y su base. Al mover el tamaño, la esfera se agranda o achica para que puedas verificar que tus elementos (GIFs, videos, átomos) queden exactamente envolviendo la bola.
                </div>
              </div>
            )}

            {/* MODO 1: AJUSTE DE COSAS SUBIDAS */}
            {adjustTarget === "item" && (
              <>
                <div>
                  <h3
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      margin: "0 0 4px",
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <Sliders size={18} color="#818cf8" />
                    Ajuste de Elementos Subidos
                  </h3>
                  <p style={{ color: "#94a3b8", fontSize: 12, margin: 0 }}>
                    {activeItem
                      ? `Calibrando: ${activeItem.name}`
                      : arItems.length > 0
                      ? "Seleccioná un elemento para calibrarlo."
                      : "Aún no subiste ningún archivo."}
                  </p>
                </div>

                {/* Si no hay elementos subidos todavía */}
                {arItems.length === 0 && (
                  <div
                    style={{
                      background: "#0f172a",
                      border: "2px dashed #334155",
                      borderRadius: 12,
                      padding: 24,
                      textAlign: "center",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <Upload size={32} color="#818cf8" />
                    <div style={{ fontSize: 13, color: "#cbd5e1" }}>
                      No subiste ningún archivo todavía. Podés subir imágenes con fondo transparente, videos o modelos 3D.
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        document.getElementById("add-ar-item-input")?.click()
                      }
                      style={{
                        background: "#4f46e5",
                        color: "#fff",
                        border: 0,
                        padding: "8px 16px",
                        borderRadius: 8,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Plus size={16} /> Subir Contenido Ahora
                    </button>
                  </div>
                )}

                {/* Selector rápido de capas y botón para agregar más elementos */}
                {arItems.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <span style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600 }}>
                      Capas activas en la escena ({arItems.length}):
                    </span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      {arItems.map((it, idx) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => setActiveItemId(it.id)}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 6,
                            fontSize: 11,
                            fontWeight: 600,
                            background:
                              activeItem?.id === it.id ? "#4f46e5" : "#0f172a",
                            color: activeItem?.id === it.id ? "#fff" : "#94a3b8",
                            border:
                              activeItem?.id === it.id
                                ? "1px solid #818cf8"
                                : "1px solid #334155",
                            cursor: "pointer",
                          }}
                        >
                          #{idx + 1}: {it.name.length > 15 ? it.name.slice(0, 15) + "..." : it.name}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          document.getElementById("add-ar-item-input")?.click()
                        }
                        style={{
                          padding: "4px 10px",
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 600,
                          background: "rgba(99, 102, 241, 0.15)",
                          color: "#818cf8",
                          border: "1px dashed #6366f1",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <Plus size={12} /> + Agregar otro elemento
                      </button>
                    </div>
                  </div>
                )}

            {/* Referencia física del objeto */}
            <div
              style={{
                background: "#0f172a",
                borderRadius: 10,
                padding: 12,
                border: "1px solid #334155",
              }}
            >
              <label
                style={{
                  display: "block",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#cbd5e1",
                  marginBottom: 6,
                }}
              >
                Tamaño del objeto real (Referencia):
              </label>
              <div
                style={{
                  display: "flex",
                  gap: 6,
                  flexWrap: "wrap",
                  marginBottom: 8,
                }}
              >
                {[
                  { label: "10 cm (Mate)", val: 10 },
                  { label: "15 cm (Bola Plasma)", val: 15 },
                  { label: "25 cm (Termo)", val: 25 },
                ].map((item) => (
                  <button
                    key={item.val}
                    type="button"
                    onClick={() => setRealObjectSizeCm(item.val)}
                    style={{
                      background:
                        realObjectSizeCm === item.val
                          ? "#6366f1"
                          : "#1e293b",
                      border: "1px solid #334155",
                      color: "#fff",
                      borderRadius: 6,
                      padding: "4px 10px",
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input
                  type="number"
                  min="1"
                  max="200"
                  value={realObjectSizeCm}
                  onChange={(e) =>
                    setRealObjectSizeCm(Math.max(1, Number(e.target.value)))
                  }
                  style={{
                    width: 70,
                    padding: "6px 8px",
                    borderRadius: 6,
                    border: "1px solid #334155",
                    background: "#1e293b",
                    color: "#fff",
                    fontSize: 13,
                  }}
                />
                <span style={{ fontSize: 12, color: "#94a3b8" }}>
                  cm de altura del objeto físico
                </span>
              </div>
            </div>

            {activeItem && (
              <>
                {/* ESCALA */}
                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 13,
                      marginBottom: 4,
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>Escala del Elemento:</span>
                    <b style={{ color: "#38bdf8" }}>
                      {activeItem.scale.toFixed(2)}x
                    </b>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveItem({
                          scale: Math.max(
                            0.05,
                            +(activeItem.scale - 0.1).toFixed(2)
                          ),
                        })
                      }
                      style={{
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "#fff",
                        borderRadius: 6,
                        width: 28,
                        height: 28,
                        cursor: "pointer",
                      }}
                    >
                      -
                    </button>
                    <input
                      type="range"
                      min="0.05"
                      max="4"
                      step="0.05"
                      value={activeItem.scale}
                      onChange={(e) =>
                        updateActiveItem({ scale: Number(e.target.value) })
                      }
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveItem({
                          scale: Math.min(
                            4,
                            +(activeItem.scale + 0.1).toFixed(2)
                          ),
                        })
                      }
                      style={{
                        background: "#1e293b",
                        border: "1px solid #334155",
                        color: "#fff",
                        borderRadius: 6,
                        width: 28,
                        height: 28,
                        cursor: "pointer",
                      }}
                    >
                      +
                    </button>
                  </div>
                  <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                    {[0.5, 1.0, 1.5, 2.0].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => updateActiveItem({ scale: v })}
                        style={{
                          flex: 1,
                          background:
                            activeItem.scale === v ? "#6366f1" : "#1e293b",
                          border: "1px solid #334155",
                          color: "#fff",
                          borderRadius: 6,
                          padding: "3px 0",
                          fontSize: 11,
                          cursor: "pointer",
                        }}
                      >
                        {v}x
                      </button>
                    ))}
                  </div>
                </div>

                {/* POSICIÓN X, Y, Z */}
                <div>
                  <span
                    style={{
                      display: "block",
                      fontSize: 13,
                      fontWeight: 600,
                      marginBottom: 8,
                    }}
                  >
                    Posición (Ejes X / Y / Z):
                  </span>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 12,
                          color: "#94a3b8",
                        }}
                      >
                        <span>Izquierda / Derecha (X):</span>
                        <b>{activeItem.x.toFixed(2)}</b>
                      </div>
                      <input
                        type="range"
                        min="-2"
                        max="2"
                        step="0.01"
                        value={activeItem.x}
                        onChange={(e) =>
                          updateActiveItem({ x: Number(e.target.value) })
                        }
                        style={{ width: "100%" }}
                      />
                    </div>

                    <div>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 12,
                          color: "#94a3b8",
                        }}
                      >
                        <span>Altura / Elevación (Y):</span>
                        <b>{activeItem.y.toFixed(2)}</b>
                      </div>
                      <input
                        type="range"
                        min="-2"
                        max="2"
                        step="0.01"
                        value={activeItem.y}
                        onChange={(e) =>
                          updateActiveItem({ y: Number(e.target.value) })
                        }
                        style={{ width: "100%" }}
                      />
                    </div>

                    <div>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 12,
                          color: "#94a3b8",
                        }}
                      >
                        <span>Profundidad (Z):</span>
                        <b>{activeItem.z.toFixed(2)}</b>
                      </div>
                      <input
                        type="range"
                        min="-2"
                        max="2"
                        step="0.01"
                        value={activeItem.z}
                        onChange={(e) =>
                          updateActiveItem({ z: Number(e.target.value) })
                        }
                        style={{ width: "100%" }}
                      />
                    </div>
                  </div>
                </div>

                {/* ROTACIONES */}
                <div>
                  <span
                    style={{
                      display: "block",
                      fontSize: 13,
                      fontWeight: 600,
                      marginBottom: 8,
                    }}
                  >
                    Rotación:
                  </span>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr 1fr",
                      gap: 8,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#94a3b8",
                          marginBottom: 2,
                        }}
                      >
                        X: {activeItem.rx}°
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="360"
                        step="1"
                        value={activeItem.rx}
                        onChange={(e) =>
                          updateActiveItem({ rx: Number(e.target.value) })
                        }
                        style={{ width: "100%" }}
                      />
                    </div>
                    <div>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#94a3b8",
                          marginBottom: 2,
                        }}
                      >
                        Y: {activeItem.ry}°
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="360"
                        step="1"
                        value={activeItem.ry}
                        onChange={(e) =>
                          updateActiveItem({ ry: Number(e.target.value) })
                        }
                        style={{ width: "100%" }}
                      />
                    </div>
                    <div>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#94a3b8",
                          marginBottom: 2,
                        }}
                      >
                        Z: {activeItem.rz}°
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="360"
                        step="1"
                        value={activeItem.rz}
                        onChange={(e) =>
                          updateActiveItem({ rz: Number(e.target.value) })
                        }
                        style={{ width: "100%" }}
                      />
                    </div>
                  </div>
                </div>

                {/* BOTÓN RESTABLECER */}
                <button
                  type="button"
                  onClick={() => {
                    updateActiveItem({
                      scale: 1,
                      x: 0,
                      y: 0,
                      z: 0,
                      rx: 0,
                      ry: 0,
                      rz: 0,
                    });
                  }}
                  style={{
                    marginTop: "auto",
                    padding: "10px 14px",
                    borderRadius: 8,
                    border: "1px solid #334155",
                    background: "#0f172a",
                    color: "#cbd5e1",
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <RefreshCw size={14} />
                  Restablecer Posición y Tamaño de este elemento
                </button>
              </>
            )}
            </>
          )}

          {/* =================================================== */}
          {/* MODO 2: AJUSTE DE ANIMACIONES MÁGICAS (ÁTOMOS, RAYOS, ETC) */}
          {/* =================================================== */}
          {adjustTarget === "fx" && (
            <>
              <div>
                <h3
                  style={{
                    fontSize: 16,
                    fontWeight: 700,
                    margin: "0 0 4px",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Wand2 size={18} color="#818cf8" />
                  Calibración de Animación Mágica
                </h3>
                <p style={{ color: "#94a3b8", fontSize: 12, margin: 0 }}>
                  {activeEffects.length > 0
                    ? `Ajustando ${activeEffects.length} efecto(s): ${activeEffects.join(", ")}`
                    : "No hay ninguna animación mágica activa."}
                </p>
              </div>

              {activeEffects.length === 0 ? (
                <div
                  style={{
                    background: "#0f172a",
                    border: "2px dashed #334155",
                    borderRadius: 12,
                    padding: 24,
                    textAlign: "center",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <Atom size={32} color="#818cf8" />
                  <div style={{ fontSize: 13, color: "#cbd5e1" }}>
                    Actualmente no tenés ninguna animación activada.
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveEffects(["atoms", "lightning"])}
                    style={{
                      background: "#4f46e5",
                      color: "#fff",
                      border: 0,
                      padding: "8px 16px",
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <Plus size={16} /> Activar Átomos & Rayos
                  </button>
                </div>
              ) : (
                <>
                  {/* PREAJUSTES RÁPIDOS SEGÚN EL OBJETO REAL */}
                  <div
                    style={{
                      background: "#0f172a",
                      borderRadius: 10,
                      padding: 12,
                      border: "1px solid #334155",
                    }}
                  >
                    <span
                      style={{
                        display: "block",
                        fontSize: 12,
                        fontWeight: 600,
                        color: "#cbd5e1",
                        marginBottom: 6,
                      }}
                    >
                      Posicionar según Objeto Físico:
                    </span>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr 1fr",
                        gap: 6,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setFxScale(0.6);
                          setFxPosY(0.12);
                          setFxPosX(0);
                          setFxPosZ(0);
                        }}
                        style={{
                          padding: "6px 4px",
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 600,
                          background: "#1e293b",
                          border: "1px solid #334155",
                          color: "#cbd5e1",
                          cursor: "pointer",
                          textAlign: "center",
                        }}
                        title="Ajusta la animación sobre la boca del mate"
                      >
                        🧉 Mate
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setFxScale(1.0);
                          setFxPosY(0.0);
                          setFxPosX(0);
                          setFxPosZ(0);
                        }}
                        style={{
                          padding: "6px 4px",
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 600,
                          background: "#1e293b",
                          border: "1px solid #334155",
                          color: "#cbd5e1",
                          cursor: "pointer",
                          textAlign: "center",
                        }}
                        title="Centrado para envolver una bola de plasma"
                      >
                        🔮 B. Plasma
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setFxScale(1.4);
                          setFxPosY(0.26);
                          setFxPosX(0);
                          setFxPosZ(0);
                        }}
                        style={{
                          padding: "6px 4px",
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 600,
                          background: "#1e293b",
                          border: "1px solid #334155",
                          color: "#cbd5e1",
                          cursor: "pointer",
                          textAlign: "center",
                        }}
                        title="Cubre la altura de un termo"
                      >
                        🥤 Termo
                      </button>
                    </div>
                  </div>

                  {/* TAMAÑO / ESCALA DE LA ANIMACIÓN */}
                  <div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 13,
                        marginBottom: 4,
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>
                        Tamaño / Radio de la Animación:
                      </span>
                      <b style={{ color: "#38bdf8" }}>{fxScale.toFixed(2)}x</b>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setFxScale((prev) =>
                            Math.max(0.1, +(prev - 0.05).toFixed(2))
                          )
                        }
                        style={{
                          background: "#1e293b",
                          border: "1px solid #334155",
                          color: "#fff",
                          borderRadius: 6,
                          width: 28,
                          height: 28,
                          cursor: "pointer",
                        }}
                      >
                        -
                      </button>
                      <input
                        type="range"
                        min="0.1"
                        max="3.5"
                        step="0.05"
                        value={fxScale}
                        onChange={(e) => setFxScale(Number(e.target.value))}
                        style={{ flex: 1, accentColor: "#38bdf8" }}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFxScale((prev) =>
                            Math.min(3.5, +(prev + 0.05).toFixed(2))
                          )
                        }
                        style={{
                          background: "#1e293b",
                          border: "1px solid #334155",
                          color: "#fff",
                          borderRadius: 6,
                          width: 28,
                          height: 28,
                          cursor: "pointer",
                        }}
                      >
                        +
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                      {[0.5, 0.8, 1.0, 1.5, 2.0].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setFxScale(v)}
                          style={{
                            flex: 1,
                            background:
                              Math.abs(fxScale - v) < 0.04
                                ? "#6366f1"
                                : "#1e293b",
                            border: "1px solid #334155",
                            color: "#fff",
                            borderRadius: 6,
                            padding: "3px 0",
                            fontSize: 11,
                            cursor: "pointer",
                          }}
                        >
                          {v}x
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* ALTURA / ELEVACIÓN Y DE LA ANIMACIÓN */}
                  <div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 13,
                        marginBottom: 4,
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>
                        Altura / Elevación Vertical (Y):
                      </span>
                      <b style={{ color: "#34d399" }}>
                        {fxPosY >= 0 ? "+" : ""}
                        {(fxPosY * realObjectSizeCm).toFixed(1)} cm
                      </b>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setFxPosY((prev) => +(prev - 0.04).toFixed(2))
                        }
                        style={{
                          background: "#1e293b",
                          border: "1px solid #334155",
                          color: "#fff",
                          borderRadius: 6,
                          padding: "4px 8px",
                          fontSize: 11,
                          cursor: "pointer",
                        }}
                        title="Bajar"
                      >
                        ↓ Bajar
                      </button>
                      <input
                        type="range"
                        min="-1.5"
                        max="1.5"
                        step="0.01"
                        value={fxPosY}
                        onChange={(e) => setFxPosY(Number(e.target.value))}
                        style={{ flex: 1, accentColor: "#34d399" }}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFxPosY((prev) => +(prev + 0.04).toFixed(2))
                        }
                        style={{
                          background: "#1e293b",
                          border: "1px solid #334155",
                          color: "#fff",
                          borderRadius: 6,
                          padding: "4px 8px",
                          fontSize: 11,
                          cursor: "pointer",
                        }}
                        title="Subir"
                      >
                        ↑ Subir
                      </button>
                    </div>
                  </div>

                  {/* DESPLAZAMIENTO HORIZONTAL (X y Z) */}
                  <div>
                    <span
                      style={{
                        display: "block",
                        fontSize: 13,
                        fontWeight: 600,
                        marginBottom: 6,
                      }}
                    >
                      Centrado Horizontal (X / Z):
                    </span>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 11,
                            color: "#94a3b8",
                          }}
                        >
                          <span>Izquierda / Derecha (X):</span>
                          <b>{fxPosX.toFixed(2)}</b>
                        </div>
                        <input
                          type="range"
                          min="-1.0"
                          max="1.0"
                          step="0.01"
                          value={fxPosX}
                          onChange={(e) => setFxPosX(Number(e.target.value))}
                          style={{ width: "100%", accentColor: "#818cf8" }}
                        />
                      </div>

                      <div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 11,
                            color: "#94a3b8",
                          }}
                        >
                          <span>Adelante / Atrás (Z):</span>
                          <b>{fxPosZ.toFixed(2)}</b>
                        </div>
                        <input
                          type="range"
                          min="-1.0"
                          max="1.0"
                          step="0.01"
                          value={fxPosZ}
                          onChange={(e) => setFxPosZ(Number(e.target.value))}
                          style={{ width: "100%", accentColor: "#818cf8" }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* ROTACIÓN Y DE LA ANIMACIÓN */}
                  <div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 12,
                        color: "#cbd5e1",
                        marginBottom: 4,
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>Orientación (Giro Y):</span>
                      <b>{Math.round(fxRotY)}°</b>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="360"
                      step="1"
                      value={fxRotY}
                      onChange={(e) => setFxRotY(Number(e.target.value))}
                      style={{ width: "100%", accentColor: "#818cf8" }}
                    />
                  </div>

                  {/* BOTÓN RESTABLECER ANIMACIÓN */}
                  <button
                    type="button"
                    onClick={() => {
                      setFxScale(1.0);
                      setFxPosX(0);
                      setFxPosY(0);
                      setFxPosZ(0);
                      setFxRotY(0);
                    }}
                    style={{
                      marginTop: "auto",
                      padding: "10px 14px",
                      borderRadius: 8,
                      border: "1px solid #334155",
                      background: "#0f172a",
                      color: "#cbd5e1",
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                    }}
                  >
                    <RefreshCw size={14} />
                    Restablecer Animación al Centro
                  </button>
                </>
              )}
            </>
          )}
          </div>
        </div>

        {/* ================================================= */}
        {/* BOTÓN PROBAR RA EN VIVO Y PUBLICAR               */}
        {/* ================================================= */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 16,
            marginBottom: 30,
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (trackingMode !== "plasma") {
                if (!targetUrl && !targetFile) {
                  alert(
                    "Para probar en modo 2D o 3D, primero carga la imagen de reconocimiento y compila el archivo .mind."
                  );
                  return;
                }
              }
              if (arItems.length === 0 && activeEffects.length === 0) {
                alert(
                  "Agregá al menos una animación mágica o un elemento de contenido (imagen, video, GIF o 3D)."
                );
                return;
              }
              setDirectArPreview(true);
              setArStarted(true);
            }}
            style={{
              padding: "18px 24px",
              borderRadius: 12,
              border: "1px solid rgba(56, 189, 248, 0.4)",
              background: "linear-gradient(135deg, #0284c7 0%, #2563eb 100%)",
              color: "#fff",
              fontWeight: 800,
              fontSize: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              cursor: "pointer",
              boxShadow: "0 8px 24px rgba(2, 132, 199, 0.45)",
            }}
          >
            <Camera size={22} />
            ⚡ Probar RA en vivo (Abrir Cámara Ahora)
          </button>

          <button
            type="button"
            disabled={loading || compiling}
            onClick={createExperience}
            style={{
              padding: "18px 24px",
              borderRadius: 12,
              border: 0,
              background: loading
                ? "#475569"
                : "linear-gradient(135deg, #6366f1 0%, #a855f7 100%)",
              color: "#fff",
              fontWeight: 800,
              fontSize: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              cursor: loading ? "wait" : "pointer",
              boxShadow: "0 8px 24px rgba(99, 102, 241, 0.4)",
            }}
          >
            {loading ? (
              <>
                <RefreshCw
                  size={20}
                  style={{ animation: "spin 1s linear infinite" }}
                />
                Guardando y publicando en la nube...
              </>
            ) : (
              <>
                <Sparkles size={20} />
                Guardar Experiencia Multi-Capa + QR
              </>
            )}
          </button>
        </div>

        {/* ================================================= */}
        {/* CÓDIGO QR GENERADO Y ENLACE DE PRUEBA            */}
        {/* ================================================= */}
        {qr && (
          <div
            style={{
              background: "#131b2e",
              border: "1px solid #334155",
              borderRadius: 16,
              padding: 24,
              maxWidth: 480,
              margin: "0 auto",
              textAlign: "center",
              boxShadow: "0 12px 32px rgba(0,0,0,0.5)",
            }}
          >
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "rgba(16, 185, 129, 0.15)",
                color: "#34d399",
                padding: "4px 12px",
                borderRadius: 20,
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 16,
              }}
            >
              <Check size={14} />
              ¡Experiencia lista para escanear!
            </div>

            <div
              style={{
                background: "#fff",
                padding: 16,
                borderRadius: 12,
                display: "inline-block",
                marginBottom: 16,
              }}
            >
              <QRCodeSVG value={qr} size={240} level="H" />
            </div>

            <p style={{ color: "#cbd5e1", fontSize: 14, margin: "0 0 16px" }}>
              Abrí la cámara de tu teléfono móvil o lector de QR, escaneá el código y enfocá tu mate, termo o bola de plasma para ver todas las capas y animaciones simultáneas.
            </p>

            <div
              style={{
                display: "flex",
                gap: 10,
                justifyContent: "center",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(qr);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                style={{
                  padding: "10px 16px",
                  borderRadius: 8,
                  border: "1px solid #334155",
                  background: "#1e293b",
                  color: "#fff",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                {copiedLink ? (
                  <Check size={14} color="#34d399" />
                ) : (
                  <Copy size={14} />
                )}
                {copiedLink ? "¡Copiado!" : "Copiar Enlace"}
              </button>

              <a
                href={qr}
                target="_blank"
                rel="noreferrer"
                style={{
                  padding: "10px 16px",
                  borderRadius: 8,
                  border: 0,
                  background: "#6366f1",
                  color: "#fff",
                  fontSize: 13,
                  fontWeight: 600,
                  textDecoration: "none",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <ExternalLink size={14} />
                Abrir en esta ventana
              </a>
            </div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

export default App;
