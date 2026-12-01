import { useEffect, useRef, useState, useMemo } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { QRCodeSVG } from "qrcode.react";
import * as omggif from "omggif";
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
  Trash2,
  Download,
  Palette,
  ExternalLink,
  Copy,
  Zap,
  Atom,
  Radio,
  Stars,
  Wand2,
  FileCode,
  Move,
  RotateCcw,
} from "lucide-react";

import { supabase } from "./supabaseClient";

const BUCKET = "ar-assets";
const AFRAME_URL = "https://aframe.io/releases/1.6.0/aframe.min.js";
const MINDAR_URL = "https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image-aframe.prod.js";

export type AssetType = "image" | "glb" | "video" | "gif";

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
  gifSpeed?: number;
}

export interface MagicEffectDefinition {
  id: string;
  name: string;
  description: string;
  icon: string;
  defaultColor: string;
}

const AVAILABLE_MAGIC_EFFECTS: MagicEffectDefinition[] = [
  {
    id: "lightning",
    name: "Rayos de Plasma y Arcos Tesla",
    description: "Filamentos de plasma ionizado fluidos con micro-ondulaciones eléctricas y chispas de contacto.",
    icon: "Zap",
    defaultColor: "#38bdf8",
  },
  {
    id: "atoms",
    name: "Átomos Cuánticos y Partículas",
    description: "Órbitas cuánticas 3D con precesión que colisionan desatando ondas de choque expansivas, rayos y chispas físicas.",
    icon: "Atom",
    defaultColor: "#a855f7",
  },
  {
    id: "portal",
    name: "Vórtice Sagrado y Runas Mágicas",
    description: "Anillos concéntricos giratorios, geometría sagrada y glifos místicos en rotación armoniosa.",
    icon: "Radio",
    defaultColor: "#6366f1",
  },
  {
    id: "sparks",
    name: "Chispas y Polvo de Estrellas",
    description: "Nube de partículas luminosas con movimiento ascendente y brillo orgánico.",
    icon: "Stars",
    defaultColor: "#f59e0b",
  },
];

const PRESET_COLORS = [
  { name: "Azul Eléctrico", hex: "#38bdf8" },
  { name: "Violeta Arcano", hex: "#818cf8" },
  { name: "Púrpura Cuántico", hex: "#a855f7" },
  { name: "Verde Neón", hex: "#10b981" },
  { name: "Oro Solar", hex: "#f59e0b" },
  { name: "Rojo Carmesí", hex: "#ef4444" },
  { name: "Blanco Puro", hex: "#ffffff" },
];

// =========================================================
// TEXTURA PROCEDURAL PARA CHISPAS Y ORBES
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
  grad.addColorStop(0.25, "rgba(255, 255, 255, 0.85)");
  grad.addColorStop(0.5, "rgba(255, 255, 255, 0.35)");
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
// REPRODUCTOR DE GIF CON DECODIFICADOR OMGGIF Y TRANSPARENCIA REAL
// =========================================================
function createGifTexture(
  THREE_LIB: any,
  url: string,
  onLoaded?: (texture: any, width: number, height: number) => void,
  initialSpeed: number = 1.0,
  chromaEnabled: boolean = false,
  chromaColor: string = "#00ff00",
  chromaSimilarity: number = 0.35
) {
  let stopped = false;
  let isPaused = false;
  let timerId: any = null;
  let playNextFn: (() => void) | null = null;
  let currentSpeed = Math.max(0.1, Math.min(initialSpeed || 1.0, 5.0));
  let activeTexture: any = null;

  async function loadAndDecode() {
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP error ${resp.status}`);
      const arrayBuffer = await resp.arrayBuffer();
      if (stopped) return;
      const uint8 = new Uint8Array(arrayBuffer);

      // Comprobar cabecera GIF: 'GIF87a' o 'GIF89a'
      const isGif =
        uint8.length >= 6 &&
        uint8[0] === 0x47 &&
        uint8[1] === 0x49 &&
        uint8[2] === 0x46;

      if (!isGif) {
        throw new Error("No tiene encabezado GIF válido");
      }

      const GifReaderClass =
        (omggif as any).GifReader || (omggif as any).default?.GifReader;
      if (!GifReaderClass) {
        throw new Error("GifReader no disponible");
      }

      const reader = new GifReaderClass(uint8);
      const width = reader.width;
      const height = reader.height;
      const numFrames = reader.numFrames();

      if (numFrames <= 0) throw new Error("GIF sin fotogramas");

      // Mantener resolución nativa HD hasta 1024px (0 pérdida de nitidez en tipografías finas)
      // con decodificación streaming de 1 solo buffer reutilizable (~4MB RAM).
      const MAX_TEX = 1024;
      const scaleDown = Math.min(1, MAX_TEX / Math.max(width, height));
      const outW = Math.max(1, Math.round(width * scaleDown));
      const outH = Math.max(1, Math.round(height * scaleDown));

      // IMPORTANTE: Crear el canvas YA con el tamaño definitivo ANTES de crear el CanvasTexture.
      // Así WebGL2 (texStorage2D) asigna la textura inmutable en la resolución exacta sin errores INVALID_VALUE.
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });

      const texture = new THREE_LIB.CanvasTexture(canvas);
      texture.colorSpace = THREE_LIB.SRGBColorSpace;
      texture.minFilter = THREE_LIB.LinearMipmapLinearFilter;
      texture.magFilter = THREE_LIB.LinearFilter;
      texture.generateMipmaps = true;
      texture.anisotropy = 4;
      activeTexture = texture;

      const needsScale = outW !== width || outH !== height;
      const offCanvas = needsScale ? document.createElement("canvas") : canvas;
      if (needsScale) {
        offCanvas.width = width;
        offCanvas.height = height;
      }
      const offCtx = needsScale
        ? offCanvas.getContext("2d", { willReadFrequently: true })
        : ctx;

      // Parsear color chroma si está activado
      let targetR = 0,
        targetG = 255,
        targetB = 0;
      let chromaThreshold = 0;
      if (chromaEnabled && chromaColor && chromaColor.startsWith("#")) {
        const hex = chromaColor.replace("#", "");
        if (hex.length === 6) {
          targetR = parseInt(hex.substring(0, 2), 16);
          targetG = parseInt(hex.substring(2, 4), 16);
          targetB = parseInt(hex.substring(4, 6), 16);
          chromaThreshold = Math.max(0.05, chromaSimilarity || 0.35) * 441.67;
        }
      }

      // Decodificación streaming con 1 solo buffer reutilizable (40x menos RAM en celulares)
      const workPixels = new Uint8ClampedArray(width * height * 4);
      const displayPixels =
        chromaEnabled && chromaThreshold > 0
          ? new Uint8ClampedArray(width * height * 4)
          : workPixels;
      const frameImageData = new ImageData(displayPixels, width, height);
      let backupPixels: Uint8ClampedArray | null = null;

      let frameIdx = 0;
      let prevDisposal = 0;
      let prevInfo: any = null;

      function renderFrame(index: number) {
        if (index === 0) {
          workPixels.fill(0);
          prevDisposal = 0;
          prevInfo = null;
        } else if (prevInfo) {
          if (prevDisposal === 2) {
            for (let r = 0; r < prevInfo.height; r++) {
              const start = ((prevInfo.y + r) * width + prevInfo.x) * 4;
              workPixels.fill(0, start, start + prevInfo.width * 4);
            }
          } else if (prevDisposal === 3 && backupPixels) {
            workPixels.set(backupPixels);
          }
        }

        const info = reader.frameInfo(index);
        if (info.disposal === 3) {
          if (!backupPixels) {
            backupPixels = new Uint8ClampedArray(workPixels.length);
          }
          backupPixels.set(workPixels);
        }

        reader.decodeAndBlitFrameRGBA(index, workPixels);

        if (chromaEnabled && chromaThreshold > 0 && displayPixels !== workPixels) {
          displayPixels.set(workPixels);
          for (let p = 0; p < displayPixels.length; p += 4) {
            if (displayPixels[p + 3] === 0) continue;
            const dr = displayPixels[p] - targetR;
            const dg = displayPixels[p + 1] - targetG;
            const db = displayPixels[p + 2] - targetB;
            const dist = Math.sqrt(dr * dr + dg * dg + db * db);
            if (dist < chromaThreshold) {
              displayPixels[p + 3] = 0;
            }
          }
        }

        if (offCtx) {
          offCtx.putImageData(frameImageData, 0, 0);
        }
        if (needsScale && ctx) {
          ctx.clearRect(0, 0, outW, outH);
          ctx.drawImage(offCanvas, 0, 0, outW, outH);
        }
        texture.needsUpdate = true;

        prevDisposal = info.disposal;
        prevInfo = info;

        return Math.max(20, (info.delay || 10) * 10);
      }

      const firstDelay = renderFrame(0);
      if (onLoaded && !stopped) {
        onLoaded(texture, width, height);
      }

      function step() {
        if (stopped || isPaused) return;
        frameIdx = (frameIdx + 1) % numFrames;
        const baseDelay = renderFrame(frameIdx);
        const delay = Math.max(16, baseDelay / currentSpeed);
        timerId = setTimeout(step, delay);
      }

      playNextFn = step;
      if (numFrames > 1) {
        timerId = setTimeout(step, Math.max(16, firstDelay / currentSpeed));
      }
      return;
    } catch (err) {
      console.warn("Fallo decodificación con omggif, usando fallback Image:", err);
    }

    // Fallback estándar en caso de error
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (stopped) return;
      const fallbackCanvas = document.createElement("canvas");
      fallbackCanvas.width = img.width || 256;
      fallbackCanvas.height = img.height || 256;
      const fallbackCtx = fallbackCanvas.getContext("2d");
      if (fallbackCtx) {
        fallbackCtx.clearRect(0, 0, fallbackCanvas.width, fallbackCanvas.height);
        fallbackCtx.drawImage(img, 0, 0);
      }
      const fallbackTex = new THREE_LIB.CanvasTexture(fallbackCanvas);
      fallbackTex.colorSpace = THREE_LIB.SRGBColorSpace;
      fallbackTex.minFilter = THREE_LIB.LinearFilter;
      fallbackTex.magFilter = THREE_LIB.LinearFilter;
      fallbackTex.generateMipmaps = false;
      fallbackTex.needsUpdate = true;
      activeTexture = fallbackTex;
      if (onLoaded) onLoaded(fallbackTex, fallbackCanvas.width, fallbackCanvas.height);
    };
    img.src = url;
  }

  loadAndDecode();

  return {
    get texture() {
      return activeTexture;
    },
    setSpeed: (newSpeed: number) => {
      currentSpeed = Math.max(0.1, Math.min(newSpeed || 1.0, 5.0));
    },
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
      if (activeTexture) {
        activeTexture.dispose();
        activeTexture = null;
      }
    },
  };
}

// =========================================================
// SISTEMA DE ANIMACIONES MÁGICAS (RAYOS, ÁTOMOS, PORTAL, CHISPAS)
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

  const electricLight = new THREE_INSTANCE.PointLight(color, 2.2 * intensity, 6);
  electricLight.position.set(0, 0, 0.15);
  root.add(electricLight);

  // 1. ÁTOMOS CUÁNTICOS Y COLISIÓN
  if (activeEffects.includes("atoms")) {
    const atomsGroup = new THREE_INSTANCE.Group();
    root.add(atomsGroup);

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

    const haloGeo = new THREE_INSTANCE.SphereGeometry(0.13, 20, 20);
    const haloMat = new THREE_INSTANCE.MeshBasicMaterial({
      color: color,
      transparent: true,
      opacity: 0.22,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const halo = new THREE_INSTANCE.Mesh(haloGeo, haloMat);
    atomsGroup.add(halo);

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

      const trail1 = new THREE_INSTANCE.Mesh(
        new THREE_INSTANCE.SphereGeometry(0.02, 10, 10),
        new THREE_INSTANCE.MeshBasicMaterial({
          color: color,
          transparent: true,
          opacity: 0.45,
          blending: THREE_INSTANCE.AdditiveBlending,
        })
      );
      atomsGroup.add(trail1);

      electronItems.push({
        ring: ringMesh,
        electron: electronOuter,
        trail1,
        radius: orbitRadii[i],
        speed: orbitSpeeds[i],
        inc: orbitInclinations[i],
      });
    }

    const collisionRayCount = 18;
    const trunkSegments = 5;
    const branchSegments = 3;
    const totalSegments = collisionRayCount * (trunkSegments + branchSegments);
    const collisionRayPositions = new Float32Array(totalSegments * 2 * 3);
    const collisionRayGeo = new THREE_INSTANCE.BufferGeometry();
    collisionRayGeo.setAttribute("position", new THREE_INSTANCE.BufferAttribute(collisionRayPositions, 3));
    const collisionRayMat = new THREE_INSTANCE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const collisionRays = new THREE_INSTANCE.LineSegments(collisionRayGeo, collisionRayMat);
    collisionRays.visible = false;
    atomsGroup.add(collisionRays);

    const sparkCount = 50;
    const sparkGeo = new THREE_INSTANCE.BufferGeometry();
    const sparkPos = new Float32Array(sparkCount * 3);
    const sparkVel = new Float32Array(sparkCount * 3);
    sparkGeo.setAttribute("position", new THREE_INSTANCE.BufferAttribute(sparkPos, 3));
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

    const blastGeo1 = new THREE_INSTANCE.TorusGeometry(0.2, 0.008, 8, 48);
    const blastMat1 = new THREE_INSTANCE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const blastMesh1 = new THREE_INSTANCE.Mesh(blastGeo1, blastMat1);
    blastMesh1.visible = false;
    atomsGroup.add(blastMesh1);

    let collisionTime = -999;
    let collisionPoint = new THREE_INSTANCE.Vector3();

    updaters.push((elapsed) => {
      const eTime = elapsed * sFactor;
      icosaCore.rotation.x = eTime * 0.4;
      icosaCore.rotation.y = eTime * 0.6;

      const positions: any[] = [];
      electronItems.forEach((item, idx) => {
        const theta = eTime * item.speed * 2.5;
        const ePos = new THREE_INSTANCE.Vector3(
          Math.cos(theta) * item.radius,
          Math.sin(theta) * item.radius,
          0
        );
        ePos.applyAxisAngle(new THREE_INSTANCE.Vector3(1, 0, 0), item.inc.x);
        ePos.applyAxisAngle(new THREE_INSTANCE.Vector3(0, 1, 0), item.inc.y + eTime * 0.1);

        item.electron.position.copy(ePos);
        item.ring.rotation.x = item.inc.x;
        item.ring.rotation.y = item.inc.y + eTime * 0.1;

        const prevPos = new THREE_INSTANCE.Vector3(
          Math.cos(theta - 0.15) * item.radius,
          Math.sin(theta - 0.15) * item.radius,
          0
        );
        prevPos.applyAxisAngle(new THREE_INSTANCE.Vector3(1, 0, 0), item.inc.x);
        prevPos.applyAxisAngle(new THREE_INSTANCE.Vector3(0, 1, 0), item.inc.y + eTime * 0.1);
        item.trail1.position.copy(prevPos);

        positions[idx] = ePos;
      });

      for (let i = 0; i < positions.length; i++) {
        for (let j = i + 1; j < positions.length; j++) {
          const dist = positions[i].distanceTo(positions[j]);
          if (dist < 0.18 && elapsed - collisionTime > 0.45) {
            collisionTime = elapsed;
            collisionPoint.copy(positions[i]).add(positions[j]).multiplyScalar(0.5);

            for (let s = 0; s < sparkCount; s++) {
              sparkPos[s * 3] = collisionPoint.x;
              sparkPos[s * 3 + 1] = collisionPoint.y;
              sparkPos[s * 3 + 2] = collisionPoint.z;
              const theta = Math.random() * Math.PI * 2;
              const phi = (Math.random() - 0.5) * Math.PI;
              const spd = (0.5 + Math.random() * 0.9) * intensity;
              sparkVel[s * 3] = Math.cos(theta) * Math.cos(phi) * spd;
              sparkVel[s * 3 + 1] = Math.sin(phi) * spd;
              sparkVel[s * 3 + 2] = Math.sin(theta) * Math.cos(phi) * spd;
            }
            sparkGeo.attributes.position.needsUpdate = true;
            sparks.visible = true;

            let segIdx = 0;
            for (let r = 0; r < collisionRayCount; r++) {
              let curX = collisionPoint.x;
              let curY = collisionPoint.y;
              let curZ = collisionPoint.z;
              const theta = Math.random() * Math.PI * 2;
              const phi = (Math.random() - 0.5) * Math.PI;
              const dir = new THREE_INSTANCE.Vector3(
                Math.cos(theta) * Math.cos(phi),
                Math.sin(phi),
                Math.sin(theta) * Math.cos(phi)
              ).normalize();

              let branchStart = new THREE_INSTANCE.Vector3();
              for (let t = 0; t < trunkSegments; t++) {
                const nextX = curX + dir.x * 0.05 + (Math.random() - 0.5) * 0.035;
                const nextY = curY + dir.y * 0.05 + (Math.random() - 0.5) * 0.035;
                const nextZ = curZ + dir.z * 0.05 + (Math.random() - 0.5) * 0.035;

                collisionRayPositions[segIdx * 6] = curX;
                collisionRayPositions[segIdx * 6 + 1] = curY;
                collisionRayPositions[segIdx * 6 + 2] = curZ;
                collisionRayPositions[segIdx * 6 + 3] = nextX;
                collisionRayPositions[segIdx * 6 + 4] = nextY;
                collisionRayPositions[segIdx * 6 + 5] = nextZ;
                segIdx++;

                curX = nextX;
                curY = nextY;
                curZ = nextZ;
                if (t === 2) branchStart.set(curX, curY, curZ);
              }

              let bCurX = branchStart.x;
              let bCurY = branchStart.y;
              let bCurZ = branchStart.z;
              const bDir = dir.clone().add(new THREE_INSTANCE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8)).normalize();
              for (let b = 0; b < branchSegments; b++) {
                const bNextX = bCurX + bDir.x * 0.04 + (Math.random() - 0.5) * 0.025;
                const bNextY = bCurY + bDir.y * 0.04 + (Math.random() - 0.5) * 0.025;
                const bNextZ = bCurZ + bDir.z * 0.04 + (Math.random() - 0.5) * 0.025;

                collisionRayPositions[segIdx * 6] = bCurX;
                collisionRayPositions[segIdx * 6 + 1] = bCurY;
                collisionRayPositions[segIdx * 6 + 2] = bCurZ;
                collisionRayPositions[segIdx * 6 + 3] = bNextX;
                collisionRayPositions[segIdx * 6 + 4] = bNextY;
                collisionRayPositions[segIdx * 6 + 5] = bNextZ;
                segIdx++;

                bCurX = bNextX;
                bCurY = bNextY;
                bCurZ = bNextZ;
              }
            }
            collisionRayGeo.attributes.position.needsUpdate = true;
            collisionRays.visible = true;

            blastMesh1.position.copy(collisionPoint);
            blastMesh1.scale.set(0.1, 0.1, 0.1);
            blastMesh1.visible = true;
            break;
          }
        }
      }

      const colElapsed = elapsed - collisionTime;
      if (colElapsed < 0.28) {
        const factor = 1 - colElapsed / 0.28;
        collisionRayMat.opacity = factor * 0.95;
        collisionRays.visible = true;

        const bScale = 0.1 + colElapsed * 2.8;
        blastMesh1.scale.set(bScale, bScale, bScale);
        blastMat1.opacity = factor * 0.85;
        blastMesh1.visible = true;

        const dt = 0.016;
        for (let s = 0; s < sparkCount; s++) {
          sparkPos[s * 3] += sparkVel[s * 3] * dt;
          sparkPos[s * 3 + 1] += sparkVel[s * 3 + 1] * dt;
          sparkPos[s * 3 + 2] += sparkVel[s * 3 + 2] * dt;
        }
        sparkGeo.attributes.position.needsUpdate = true;
        sparkMat.opacity = factor * 0.95;
        sparks.visible = true;

        electricLight.intensity = (2.2 + factor * 4.0) * intensity;
      } else {
        collisionRays.visible = false;
        blastMesh1.visible = false;
        sparks.visible = false;
        electricLight.intensity = (2.2 + Math.sin(elapsed * 4.0 * sFactor) * 0.4) * intensity;
      }
    });
  }

  // 2. RAYOS DE PLASMA (TESLA)
  if (activeEffects.includes("lightning")) {
    const lightningGroup = new THREE_INSTANCE.Group();
    root.add(lightningGroup);

    const electrodeGeo = new THREE_INSTANCE.SphereGeometry(0.045, 16, 16);
    const electrodeMat = new THREE_INSTANCE.MeshBasicMaterial({ color: 0xffffff });
    const electrode = new THREE_INSTANCE.Mesh(electrodeGeo, electrodeMat);
    lightningGroup.add(electrode);

    const auraGeo = new THREE_INSTANCE.SphereGeometry(0.12, 16, 16);
    const auraMat = new THREE_INSTANCE.MeshBasicMaterial({
      color: color,
      transparent: true,
      opacity: 0.35,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const aura = new THREE_INSTANCE.Mesh(auraGeo, auraMat);
    lightningGroup.add(aura);

    const rayCount = 12;
    const trunkPts = 7;
    const branchPts = 4;
    const totalLines = rayCount * (trunkPts + branchPts);
    const linePositions = new Float32Array(totalLines * 2 * 3);
    const rayGeo = new THREE_INSTANCE.BufferGeometry();
    rayGeo.setAttribute("position", new THREE_INSTANCE.BufferAttribute(linePositions, 3));

    const lineMat = new THREE_INSTANCE.LineBasicMaterial({
      color: color,
      transparent: true,
      opacity: 0.9,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const lines = new THREE_INSTANCE.LineSegments(rayGeo, lineMat);
    lightningGroup.add(lines);

    const tipCount = rayCount;
    const tipGeo = new THREE_INSTANCE.BufferGeometry();
    const tipPos = new Float32Array(tipCount * 3);
    tipGeo.setAttribute("position", new THREE_INSTANCE.BufferAttribute(tipPos, 3));
    const tipMat = new THREE_INSTANCE.PointsMaterial({
      color: 0xffffff,
      size: 0.05,
      map: getSparkTexture(THREE_INSTANCE),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const tipPoints = new THREE_INSTANCE.Points(tipGeo, tipMat);
    lightningGroup.add(tipPoints);

    const raysData: {
      theta: number;
      phi: number;
      targetR: number;
      speedTheta: number;
      speedPhi: number;
      phase: number;
    }[] = [];

    for (let r = 0; r < rayCount; r++) {
      raysData.push({
        theta: Math.random() * Math.PI * 2,
        phi: (Math.random() - 0.5) * Math.PI,
        targetR: 0.35 + Math.random() * 0.35,
        speedTheta: (Math.random() - 0.5) * 0.8,
        speedPhi: (Math.random() - 0.5) * 0.6,
        phase: Math.random() * 10,
      });
    }

    updaters.push((elapsed) => {
      const eTime = elapsed * sFactor;
      aura.scale.setScalar(1 + Math.sin(eTime * 8) * 0.08);

      const posAttr = lines.geometry.attributes.position;
      const tipAttr = tipPoints.geometry.attributes.position;
      let lineIdx = 0;

      for (let r = 0; r < rayCount; r++) {
        const rd = raysData[r];
        const curTheta = rd.theta + Math.sin(eTime * 0.5 + rd.phase) * 0.3 + eTime * rd.speedTheta;
        const curPhi = rd.phi + Math.cos(eTime * 0.6 + rd.phase) * 0.2 + eTime * rd.speedPhi;
        const radius = rd.targetR;

        const targetX = Math.cos(curTheta) * Math.cos(curPhi) * radius;
        const targetY = Math.sin(curPhi) * radius;
        const targetZ = Math.sin(curTheta) * Math.cos(curPhi) * radius;

        tipAttr.setXYZ(r, targetX, targetY, targetZ);

        let curX = 0;
        let curY = 0;
        let curZ = 0;
        let branchStart = new THREE_INSTANCE.Vector3();

        for (let t = 1; t <= trunkPts; t++) {
          const frac = t / trunkPts;
          const jitter = (1 - frac) * frac * 0.15;
          const nx = targetX * frac + (Math.random() - 0.5) * jitter;
          const ny = targetY * frac + (Math.random() - 0.5) * jitter;
          const nz = targetZ * frac + (Math.random() - 0.5) * jitter;

          posAttr.setXYZ(lineIdx * 2, curX, curY, curZ);
          posAttr.setXYZ(lineIdx * 2 + 1, nx, ny, nz);
          lineIdx++;

          curX = nx;
          curY = ny;
          curZ = nz;
          if (t === 3) branchStart.set(curX, curY, curZ);
        }

        let bCurX = branchStart.x;
        let bCurY = branchStart.y;
        let bCurZ = branchStart.z;
        for (let b = 1; b <= branchPts; b++) {
          const bNextX = bCurX + (Math.random() - 0.5) * 0.08;
          const bNextY = bCurY + (Math.random() - 0.5) * 0.08;
          const bNextZ = bCurZ + (Math.random() - 0.5) * 0.08;

          posAttr.setXYZ(lineIdx * 2, bCurX, bCurY, bCurZ);
          posAttr.setXYZ(lineIdx * 2 + 1, bNextX, bNextY, bNextZ);
          lineIdx++;

          bCurX = bNextX;
          bCurY = bNextY;
          bCurZ = bNextZ;
        }
      }
      posAttr.needsUpdate = true;
      tipAttr.needsUpdate = true;
      if (!activeEffects.includes("atoms")) {
        electricLight.intensity = (2.2 + Math.sin(elapsed * 3.5 * sFactor) * 0.4) * intensity;
      }
    });
  }

  // 3. VÓRTICE SAGRADO
  if (activeEffects.includes("portal")) {
    const portalGroup = new THREE_INSTANCE.Group();
    portalGroup.position.z = 0.02;
    root.add(portalGroup);

    const outerRingGeo = new THREE_INSTANCE.RingGeometry(0.48, 0.51, 64);
    const outerRingMat = new THREE_INSTANCE.MeshBasicMaterial({
      color: color,
      side: THREE_INSTANCE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const outerRing = new THREE_INSTANCE.Mesh(outerRingGeo, outerRingMat);
    portalGroup.add(outerRing);

    const midRingGeo = new THREE_INSTANCE.RingGeometry(0.35, 0.38, 48);
    const midRingMat = new THREE_INSTANCE.MeshBasicMaterial({
      color: color.clone().offsetHSL(0.08, 0, 0.15),
      side: THREE_INSTANCE.DoubleSide,
      transparent: true,
      opacity: 0.7,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const midRing = new THREE_INSTANCE.Mesh(midRingGeo, midRingMat);
    portalGroup.add(midRing);

    const innerRingGeo = new THREE_INSTANCE.RingGeometry(0.22, 0.24, 32);
    const innerRingMat = new THREE_INSTANCE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE_INSTANCE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const innerRing = new THREE_INSTANCE.Mesh(innerRingGeo, innerRingMat);
    portalGroup.add(innerRing);

    updaters.push((elapsed) => {
      outerRing.rotation.z = elapsed * 0.15 * sFactor;
      midRing.rotation.z = -elapsed * 0.22 * sFactor;
      innerRing.rotation.z = elapsed * 0.35 * sFactor;
      portalGroup.position.z = 0.02 + Math.sin(elapsed * 0.8 * sFactor) * 0.015;
    });
  }

  // 4. CHISPAS Y POLVO DE ESTRELLAS
  if (activeEffects.includes("sparks")) {
    const count = 75;
    const geo = new THREE_INSTANCE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const vels: { x: number; y: number; z: number; speed: number; seed: number }[] = [];

    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const r = 0.1 + Math.random() * 0.55;
      pos[i * 3] = Math.cos(theta) * r;
      pos[i * 3 + 1] = Math.sin(theta) * r;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
      vels.push({
        x: (Math.random() - 0.5) * 0.08,
        y: 0.08 + Math.random() * 0.14,
        z: (Math.random() - 0.5) * 0.08,
        speed: 0.8 + Math.random() * 0.6,
        seed: Math.random() * 10,
      });
    }
    geo.setAttribute("position", new THREE_INSTANCE.BufferAttribute(pos, 3));
    const mat = new THREE_INSTANCE.PointsMaterial({
      color: color,
      size: 0.055,
      map: getSparkTexture(THREE_INSTANCE),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE_INSTANCE.AdditiveBlending,
    });
    const pMesh = new THREE_INSTANCE.Points(geo, mat);
    root.add(pMesh);

    updaters.push((elapsed, delta) => {
      const dt = Math.min(delta || 0.016, 0.05);
      const posAttr = pMesh.geometry.attributes.position;
      for (let i = 0; i < count; i++) {
        const v = vels[i];
        let py = posAttr.getY(i) + v.y * dt * sFactor;
        let px = posAttr.getX(i) + Math.sin(elapsed * v.speed + v.seed) * 0.003;
        let pz = posAttr.getZ(i) + Math.cos(elapsed * v.speed + v.seed) * 0.003;
        if (py > 0.65) {
          py = -0.55;
          const theta = Math.random() * Math.PI * 2;
          const r = 0.1 + Math.random() * 0.5;
          px = Math.cos(theta) * r;
          pz = (Math.random() - 0.5) * 0.3;
        }
        posAttr.setXYZ(i, px, py, pz);
      }
      posAttr.needsUpdate = true;
    });
  }

  return {
    group: root,
    update: (elapsed: number, delta: number) => {
      updaters.forEach((fn) => fn(elapsed, delta));
    },
    dispose: () => {
      root.traverse((obj: any) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m: any) => m.dispose());
          else obj.material.dispose();
        }
      });
      root.removeFromParent();
    },
  };
}

// =========================================================
// CARGADOR MINDAR COMPILER
// =========================================================
async function loadMindARCompilerClass(): Promise<any> {
  if ((window as any).MINDAR?.IMAGE?.Compiler) {
    return (window as any).MINDAR.IMAGE.Compiler;
  }
  const urls = [
    "https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image.prod.js",
    "https://unpkg.com/mind-ar@1.2.5/dist/mindar-image.prod.js",
  ];
  for (const url of urls) {
    try {
      const mod = await import(/* @vite-ignore */ url);
      const C = mod.Compiler || mod.default?.Compiler || (window as any).MINDAR?.IMAGE?.Compiler;
      if (C) return C;
    } catch (e) {}
  }
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = urls[0];
    s.onload = () => resolve((window as any).MINDAR?.IMAGE?.Compiler || null);
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Error cargando script: ${src}`));
    document.head.appendChild(script);
  });
}

// Sanitizar nombres de archivo para Supabase Storage (evita error 'Invalid key' por caracteres no ASCII)
const sanitizeStorageName = (filename: string) => {
  const clean = filename
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "_");
  return clean.replace(/_+/g, "_");
};

// =========================================================
// COMPONENTE PRINCIPAL APP
// =========================================================
export default function App() {
  const params = new URLSearchParams(window.location.search);
  const arMode = params.get("ar") === "true";
  const experienceId = params.get("id");

  // REFS
  const previewRef = useRef<HTMLDivElement>(null);
  const arRef = useRef<HTMLDivElement>(null);

  // DATOS BÁSICOS
  const [name, setName] = useState("");
  const [markerFile, setMarkerFile] = useState<File | null>(null);
  const [markerUrl, setMarkerUrl] = useState("");
  const [targetFile, setTargetFile] = useState<File | null>(null);
  const [targetUrl, setTargetUrl] = useState("");

  // ESTADO DEL COMPILADOR MINDAR
  const [compiling, setCompiling] = useState(false);
  const [compileProgress, setCompileProgress] = useState(0);
  const [compileSuccess, setCompileSuccess] = useState(false);
  const [compilerError, setCompilerError] = useState("");

  // MULTI-ELEMENTOS ANCLADOS (VIDEOS, GIFS, MODELOS 3D, IMÁGENES)
  const [arItems, setArItems] = useState<ArContentItem[]>([
    {
      id: "item-default-1",
      name: "Video / Contenido Principal",
      file: null,
      url: "",
      type: "video",
      x: 0,
      y: 0,
      z: 0.05,
      scale: 1.0,
      rx: 0,
      ry: 0,
      rz: 0,
      chromaEnabled: false,
      chromaColor: "#00ff00",
      chromaSimilarity: 0.35,
      chromaSmoothness: 0.1,
      gifSpeed: 1.0,
    },
  ]);
  const [activeItemId, setActiveItemId] = useState<string>("item-default-1");

  // EFECTOS MÁGICOS
  const [activeEffects, setActiveEffects] = useState<string[]>(["lightning", "sparks"]);
  const [effectColor, setEffectColor] = useState<string>("#38bdf8");
  const [effectIntensity, setEffectIntensity] = useState<number>(1.0);
  const [effectSpeed, setEffectSpeed] = useState<number>(0.8);
  const [fxPosX, setFxPosX] = useState<number>(0.0);
  const [fxPosY, setFxPosY] = useState<number>(0.0);
  const [fxPosZ, setFxPosZ] = useState<number>(0.08);
  const [fxScale, setFxScale] = useState<number>(1.0);

  // ESTADOS GENERALES
  const [qr, setQr] = useState("");
  const [savedExperienceId, setSavedExperienceId] = useState<string | null>(null);
  const [savedItemsCount, setSavedItemsCount] = useState<number>(0);
  const [legacyQrWarning, setLegacyQrWarning] = useState<boolean>(false);
  const [qrSource, setQrSource] = useState<"current" | "ghpages">("current");
  const [copiedLink, setCopiedLink] = useState(false);
  const [loading, setLoading] = useState(false);
  const [arStarted, setArStarted] = useState(false);
  const [isTargetDetected, setIsTargetDetected] = useState(false);
  const [arError, setArError] = useState("");

  // Elemento seleccionado actualmente
  const activeItem = arItems.find((it) => it.id === activeItemId) || arItems[0];

  const updateActiveItem = (updates: Partial<ArContentItem>) => {
    if (!activeItem) return;
    setArItems((prev) =>
      prev.map((item) => (item.id === activeItem.id ? { ...item, ...updates } : item))
    );
  };

  const addItem = (type: AssetType = "video") => {
    const newId = `item-${Date.now()}`;
    const newItem: ArContentItem = {
      id: newId,
      name: `Nuevo ${type.toUpperCase()} #${arItems.length + 1}`,
      file: null,
      url: "",
      type,
      x: (Math.random() - 0.5) * 0.4,
      y: (Math.random() - 0.5) * 0.4,
      z: 0.05,
      scale: 0.85,
      rx: 0,
      ry: 0,
      rz: 0,
      chromaEnabled: false,
      chromaColor: "#00ff00",
      chromaSimilarity: 0.35,
      chromaSmoothness: 0.1,
      gifSpeed: 1.0,
    };
    setArItems((prev) => [...prev, newItem]);
    setActiveItemId(newId);
  };

  const removeItem = (id: string) => {
    if (arItems.length <= 1) {
      alert("Debes tener al menos un elemento.");
      return;
    }
    setArItems((prev) => prev.filter((it) => it.id !== id));
    if (activeItemId === id) {
      const remaining = arItems.filter((it) => it.id !== id);
      setActiveItemId(remaining[0]?.id || "");
    }
  };

  const toggleEffect = (effId: string) => {
    setActiveEffects((prev) =>
      prev.includes(effId) ? prev.filter((id) => id !== effId) : [...prev, effId]
    );
  };

  // Previsualización del archivo de marcador local
  useEffect(() => {
    if (!markerFile) return;
    const url = URL.createObjectURL(markerFile);
    setMarkerUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [markerFile]);

  // Previsualización del archivo .mind local
  useEffect(() => {
    if (!targetFile) return;
    const url = URL.createObjectURL(targetFile);
    setTargetUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [targetFile]);

  // COMPILAR MARCADOR AUTOMÁTICAMENTE
  const compileMarkerToMind = async () => {
    if (!markerFile) {
      alert("Primero selecciona una imagen de marcador (JPG o PNG).");
      return;
    }
    setCompiling(true);
    setCompileProgress(0);
    setCompilerError("");

    try {
      const Compiler = await loadMindARCompilerClass();
      if (!Compiler) throw new Error("No se pudo cargar MindAR Compiler.");

      const img = new Image();
      const objectUrl = URL.createObjectURL(markerFile);
      img.src = objectUrl;

      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("No se pudo leer la imagen del marcador."));
      });

      const compiler = new Compiler();
      await compiler.compileImageTargets([img], (progress: number) => {
        setCompileProgress(Math.round(progress * 100));
      });

      const exportedBuffer = await compiler.exportData();
      const mindBlob = new Blob([exportedBuffer], { type: "application/octet-stream" });
      const mindFile = new File([mindBlob], `${markerFile.name.split(".")[0]}.mind`, {
        type: "application/octet-stream",
      });

      setTargetFile(mindFile);
      setCompileSuccess(true);
      URL.revokeObjectURL(objectUrl);
    } catch (err: any) {
      console.error(err);
      setCompilerError(err.message || "Error al compilar el marcador.");
    } finally {
      setCompiling(false);
    }
  };

  // =========================================================
  // CARGAR EXPERIENCIA DESDE SUPABASE O URL (MODO AR)
  // =========================================================
  useEffect(() => {
    if (!arMode) return;

    const loadExperience = async () => {
      setLoading(true);

      if (experienceId) {
        try {
          // 1. Descargar configuración completa desde Supabase Storage (URL pública con anti-caché)
          let config: any = null;
          const { data: pubData } = supabase.storage
            .from(BUCKET)
            .getPublicUrl(`configs/${experienceId}.json`);
          if (pubData?.publicUrl) {
            const resp = await fetch(`${pubData.publicUrl}?t=${Date.now()}`);
            if (resp.ok) {
              config = await resp.json();
            }
          }

          if (!config) {
            const { data: configBlob, error: cfgErr } = await supabase.storage
              .from(BUCKET)
              .download(`configs/${experienceId}.json`);
            if (!cfgErr && configBlob) {
              const configText = await configBlob.text();
              config = JSON.parse(configText);
            }
          }

          if (config) {
            if (config.name) setName(config.name);
            if (config.markerUrl) setMarkerUrl(config.markerUrl);
            if (config.targetUrl) setTargetUrl(config.targetUrl);
            if (Array.isArray(config.items) && config.items.length > 0) {
              setArItems(config.items);
            }
            if (config.effects) {
              const fx = config.effects;
              if (Array.isArray(fx.activeEffects)) setActiveEffects(fx.activeEffects);
              if (fx.effectColor) setEffectColor(fx.effectColor);
              if (typeof fx.effectIntensity === "number") setEffectIntensity(fx.effectIntensity);
              if (typeof fx.effectSpeed === "number") setEffectSpeed(fx.effectSpeed);
              if (typeof fx.fxPosX === "number") setFxPosX(fx.fxPosX);
              if (typeof fx.fxPosY === "number") setFxPosY(fx.fxPosY);
              if (typeof fx.fxPosZ === "number") setFxPosZ(fx.fxPosZ);
              if (typeof fx.fxScale === "number") setFxScale(fx.fxScale);
            }
            setLoading(false);
            return;
          }
        } catch (e) {
          console.warn("No se pudo descargar config JSON de storage:", e);
        }

        // 2. Fallback a la fila de la base de datos si no existía el json
        if (!params.get("items")) {
          setLegacyQrWarning(true);
        }
        try {
          const { data, error } = await supabase
            .from("experiences")
            .select("*")
            .eq("id", experienceId)
            .single();

          if (!error && data) {
            setName(data.name || "");
            if (data.marker_url) setMarkerUrl(data.marker_url);
            if (data.target_url) setTargetUrl(data.target_url);

            if (data.asset_url) {
              setArItems([
                {
                  id: "item-loaded-1",
                  name: data.name || "Elemento Principal",
                  url: data.asset_url,
                  type: data.asset_type || "video",
                  x: data.pos_x || 0,
                  y: data.pos_y || 0,
                  z: data.pos_z || 0.05,
                  scale: data.scale || 1.0,
                  rx: data.rot_x || 0,
                  ry: data.rot_y || 0,
                  rz: data.rot_z || 0,
                  chromaEnabled: false,
                  chromaColor: "#00ff00",
                  chromaSimilarity: 0.35,
                  chromaSmoothness: 0.1,
                  gifSpeed: 1.0,
                },
              ]);
            }
          }
        } catch (e) {
          console.error("Error al buscar experiencia en Supabase:", e);
        }
      }

      // 3. Fallback a parámetros en la URL si estuvieran presentes
      const itemsParam = params.get("items");
      if (itemsParam) {
        try {
          const jsonStr = decodeURIComponent(escape(atob(decodeURIComponent(itemsParam))));
          const parsed = JSON.parse(jsonStr);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setArItems(parsed);
          }
        } catch (e) {
          console.warn("No se pudieron decodificar los items:", e);
        }
      }

      const fxParam = params.get("fx");
      if (fxParam) setActiveEffects(fxParam.split(",").filter(Boolean));

      const fxcParam = params.get("fxc");
      if (fxcParam) setEffectColor(decodeURIComponent(fxcParam));

      const fxiParam = params.get("fxi");
      if (fxiParam) setEffectIntensity(parseFloat(fxiParam) || 1.0);

      const fxsParam = params.get("fxs");
      if (fxsParam) setEffectSpeed(parseFloat(fxsParam) || 0.8);

      const fxpParam = params.get("fxp");
      if (fxpParam) {
        const [x, y, z] = fxpParam.split(",").map(Number);
        if (!isNaN(x)) setFxPosX(x);
        if (!isNaN(y)) setFxPosY(y);
        if (!isNaN(z)) setFxPosZ(z);
      }

      const fxscParam = params.get("fxsc");
      if (fxscParam) setFxScale(parseFloat(fxscParam) || 1.0);

      const targetParam = params.get("target");
      if (targetParam) setTargetUrl(decodeURIComponent(targetParam));

      const markerParam = params.get("marker");
      if (markerParam) setMarkerUrl(decodeURIComponent(markerParam));

      setLoading(false);
    };

    loadExperience();
  }, [arMode, experienceId]);

  // =========================================================
  // REFS PARA EL VISOR 3D (ULTRA-FLUIDO: 0 LAG AL EDITAR POSICIONES)
  // =========================================================
  const sceneItemsMapRef = useRef<Map<string, THREE.Group>>(new Map());
  const gifControllersRef = useRef<Map<string, any>>(new Map());
  const markerMeshRef = useRef<THREE.Mesh | null>(null);
  const magicSystemRef = useRef<any>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  // Mantenemos referencias vivas a las posiciones para el loop de animación a 60 FPS
  const latestItemsRef = useRef(arItems);
  latestItemsRef.current = arItems;

  const latestFxRef = useRef({ fxPosX, fxPosY, fxPosZ, fxScale });
  latestFxRef.current = { fxPosX, fxPosY, fxPosZ, fxScale };

  // 1. INICIALIZAR THREE.JS (UNA SOLA VEZ)
  useEffect(() => {
    if (arMode || !previewRef.current) return;

    const container = previewRef.current;
    container.innerHTML = "";

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0b0f19");

    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    camera.position.set(0, 0, 2.8);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 15;
    controls.minDistance = 0.3;
    controlsRef.current = controls;

    const ambientLight = new THREE.AmbientLight(0xffffff, 2.0);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 2.5);
    dirLight.position.set(2, 3, 4);
    scene.add(dirLight);

    // Rejilla de fondo
    const grid = new THREE.GridHelper(3.5, 14, 0x4f46e5, 0x1e293b);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -0.02;
    scene.add(grid);

    const markerGroup = new THREE.Group();
    scene.add(markerGroup);

    const defaultGeo = new THREE.PlaneGeometry(1, 1);
    const defaultMat = new THREE.MeshBasicMaterial({
      color: 0x1e293b,
      wireframe: true,
      side: THREE.DoubleSide,
    });
    const defaultMesh = new THREE.Mesh(defaultGeo, defaultMat);
    defaultMesh.position.set(0, 0, 0);
    markerGroup.add(defaultMesh);
    markerMeshRef.current = defaultMesh;

    const itemsGroup = new THREE.Group();
    itemsGroup.name = "ITEMS_HOLDER";
    scene.add(itemsGroup);

    let reqId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      reqId = requestAnimationFrame(animate);
      const delta = clock.getDelta();
      const elapsed = clock.getElapsedTime();

      controls.update();

      // Actualizar transformaciones de cada elemento DIRECTAMENTE en Three.js a 60 FPS
      const currentItems = latestItemsRef.current;
      const map = sceneItemsMapRef.current;

      currentItems.forEach((item) => {
        const itemGroup = map.get(item.id);
        if (itemGroup) {
          itemGroup.position.set(item.x, item.y, item.z);
          itemGroup.rotation.order = "YXZ";
          itemGroup.rotation.set(
            (item.rx * Math.PI) / 180,
            (item.ry * Math.PI) / 180,
            (item.rz * Math.PI) / 180
          );
          itemGroup.scale.set(item.scale, item.scale, item.scale);
        }
      });

      if (magicSystemRef.current) {
        const fx = latestFxRef.current;
        magicSystemRef.current.group.position.set(fx.fxPosX, fx.fxPosY, fx.fxPosZ);
        magicSystemRef.current.group.scale.set(fx.fxScale, fx.fxScale, fx.fxScale);
        magicSystemRef.current.update(elapsed, delta);
      }

      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", handleResize);

    (container as any).__threeData = { scene, camera, itemsGroup, markerGroup };

    return () => {
      cancelAnimationFrame(reqId);
      window.removeEventListener("resize", handleResize);
      controls.dispose();
      renderer.dispose();
      if (magicSystemRef.current) magicSystemRef.current.dispose();
      gifControllersRef.current.forEach((ctrl) => ctrl?.stop?.());
      gifControllersRef.current.clear();
      sceneItemsMapRef.current.clear();
    };
  }, [arMode]);

  // 2. ACTUALIZAR MARCADOR EN VISOR 3D (ESCALA EXACTA 1:1 CON MINDAR: ANCHO SIEMPRE = 1.0)
  useEffect(() => {
    if (arMode || !previewRef.current) return;
    const threeData = (previewRef.current as any)?.__threeData;
    if (!threeData) return;

    const { markerGroup } = threeData;
    if (markerMeshRef.current) {
      markerGroup.remove(markerMeshRef.current);
      if (markerMeshRef.current.geometry) markerMeshRef.current.geometry.dispose();
      markerMeshRef.current = null;
    }

    if (markerUrl) {
      new THREE.TextureLoader().load(markerUrl, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        const aspect = (tex.image.width || 1) / (tex.image.height || 1);
        // En MindAR el ancho del marcador siempre equivale exactamente a 1.0 y el alto a 1.0 / aspect
        const w = 1.0;
        const h = 1.0 / aspect;
        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
        );
        mesh.position.set(0, 0, 0);
        markerGroup.add(mesh);
        markerMeshRef.current = mesh;
      });
    } else {
      const defaultGeo = new THREE.PlaneGeometry(1, 1);
      const defaultMat = new THREE.MeshBasicMaterial({
        color: 0x1e293b,
        wireframe: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(defaultGeo, defaultMat);
      mesh.position.set(0, 0, 0);
      markerGroup.add(mesh);
      markerMeshRef.current = mesh;
    }
  }, [arMode, markerUrl]);

  // 3. SINCRONIZAR ELEMENTOS (VIDEOS, GIFS, GLB, IMÁGENES, PLACEHOLDERS) EN VISOR 3D
  const itemSignatures = useMemo(() => {
    return arItems.map((i) => `${i.id}-${i.type}-${i.url}-${i.chromaEnabled}-${i.gifSpeed ?? 1.0}`).join("|");
  }, [arItems]);

  useEffect(() => {
    if (arMode || !previewRef.current) return;
    const threeData = (previewRef.current as any)?.__threeData;
    if (!threeData) return;

    const { itemsGroup } = threeData;
    const map = sceneItemsMapRef.current;

    const currentItemIds = new Set(arItems.map((i) => i.id));
    for (const [id, grp] of map.entries()) {
      if (!currentItemIds.has(id)) {
        itemsGroup.remove(grp);
        map.delete(id);
        const oldCtrl = gifControllersRef.current.get(id);
        if (oldCtrl) {
          oldCtrl.stop();
          gifControllersRef.current.delete(id);
        }
      }
    }

    arItems.forEach((item, idx) => {
      const oldCtrl = gifControllersRef.current.get(item.id);
      if (oldCtrl) {
        oldCtrl.stop();
        gifControllersRef.current.delete(item.id);
      }

      let itemGroup = map.get(item.id);
      if (!itemGroup) {
        itemGroup = new THREE.Group();
        itemsGroup.add(itemGroup);
        map.set(item.id, itemGroup);
      }

      while (itemGroup.children.length > 0) {
        const child = itemGroup.children[0];
        itemGroup.remove(child);
      }

      // Placeholder si no tiene archivo subido todavía
      if (!item.url) {
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 160;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "rgba(30, 41, 59, 0.85)";
        ctx.fillRect(0, 0, 256, 160);
        ctx.strokeStyle = item.type === "video" ? "#38bdf8" : item.type === "gif" ? "#a855f7" : item.type === "glb" ? "#10b981" : "#f59e0b";
        ctx.lineWidth = 6;
        ctx.strokeRect(4, 4, 248, 152);

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 24px system-ui, sans-serif";
        ctx.textAlign = "center";
        const iconLabel = item.type === "video" ? "🎬 Video" : item.type === "gif" ? "👾 GIF" : item.type === "glb" ? "📦 Modelo 3D" : "🖼️ Imagen";
        ctx.fillText(iconLabel, 128, 70);
        ctx.font = "14px system-ui, sans-serif";
        ctx.fillStyle = "#94a3b8";
        ctx.fillText(item.name || "(Sin archivo)", 128, 105);

        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), mat);
        itemGroup.add(mesh);
        return;
      }

      // Cargar recurso real
      if (item.type === "glb") {
        const loader = new GLTFLoader();
        loader.load(
          item.url,
          (gltf) => {
            const model = gltf.scene;
            const box = new THREE.Box3().setFromObject(model);
            const center = box.getCenter(new THREE.Vector3());
            model.position.sub(center);
            itemGroup!.add(model);
          },
          undefined,
          (e) => console.error("Error GLB:", e)
        );
      } else if (item.type === "video") {
        const vid = document.createElement("video");
        vid.crossOrigin = "anonymous";
        vid.src = item.url;
        vid.loop = true;
        vid.muted = true;
        vid.playsInline = true;
        vid.play().catch(() => {});

        const vTex = new THREE.VideoTexture(vid);
        vTex.colorSpace = THREE.SRGBColorSpace;
        const vMat = new THREE.MeshBasicMaterial({
          map: vTex,
          transparent: true,
          side: THREE.DoubleSide,
        });
        const vMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.6), vMat);
        itemGroup.add(vMesh);
      } else if (item.type === "gif") {
        const gGeo = new THREE.PlaneGeometry(1, 1);
        const gMat = new THREE.MeshBasicMaterial({
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        });
        const gMesh = new THREE.Mesh(gGeo, gMat);
        gMesh.visible = false;
        gMesh.renderOrder = 10 + idx;
        itemGroup.add(gMesh);

        const ctrl = createGifTexture(
          THREE,
          item.url,
          (tex, w, h) => {
            const aspect = (w || 1) / (h || 1);
            const gw = aspect >= 1 ? 1 : aspect;
            const gh = aspect >= 1 ? 1 / aspect : 1;
            gMesh.geometry.dispose();
            gMesh.geometry = new THREE.PlaneGeometry(gw, gh);
            gMat.map = tex;
            gMat.needsUpdate = true;
            gMesh.visible = true;
          },
          item.gifSpeed ?? 1.0,
          item.chromaEnabled,
          item.chromaColor,
          item.chromaSimilarity
        );
        gifControllersRef.current.set(item.id, ctrl);
      } else {
        new THREE.TextureLoader().load(item.url, (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          const aspect = (tex.image.width || 1) / (tex.image.height || 1);
          const iw = aspect >= 1 ? 1 : aspect;
          const ih = aspect >= 1 ? 1 / aspect : 1;
          const iMat = new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            alphaTest: 0.01,
          });
          const iMesh = new THREE.Mesh(new THREE.PlaneGeometry(iw, ih), iMat);
          itemGroup!.add(iMesh);
        });
      }
    });
  }, [arMode, itemSignatures]);

  // 4. ACTUALIZAR EFECTOS MÁGICOS EN VISOR 3D
  const effectsKey = activeEffects.join(",") + effectColor;
  useEffect(() => {
    if (arMode || !previewRef.current) return;
    const threeData = (previewRef.current as any)?.__threeData;
    if (!threeData) return;

    const { scene } = threeData;
    if (magicSystemRef.current) {
      magicSystemRef.current.dispose();
      magicSystemRef.current = null;
    }

    if (activeEffects.length > 0) {
      const magicSystem = createMagicEffectsSystem(
        THREE,
        activeEffects,
        effectColor,
        effectIntensity,
        effectSpeed
      );
      magicSystem.group.position.set(fxPosX, fxPosY, fxPosZ);
      magicSystem.group.scale.set(fxScale, fxScale, fxScale);
      scene.add(magicSystem.group);
      magicSystemRef.current = magicSystem;
    }
  }, [arMode, effectsKey, effectIntensity, effectSpeed]);

  // =========================================================
  // EJECUCIÓN MODO CÁMARA AR (A-FRAME + MINDAR)
  // =========================================================
  useEffect(() => {
    if (!arMode || !arStarted || !targetUrl) return;

    let stopped = false;

    const startAR = async () => {
      try {
        await loadScript(AFRAME_URL);
        const AFRAME = (window as any).AFRAME;
        if (!AFRAME) throw new Error("A-Frame no se pudo cargar.");

        if (!AFRAME.components?.["ar-magic-effects"]) {
          AFRAME.registerComponent("ar-magic-effects", {
            schema: {
              effects: { type: "string", default: "" },
              color: { type: "string", default: "#38bdf8" },
              intensity: { type: "number", default: 1.0 },
              speed: { type: "number", default: 0.8 },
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
                  self.data.speed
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
              self.video.setAttribute("playsinline", "true");
              self.video.setAttribute("webkit-playsinline", "true");
              self.video.setAttribute("muted", "true");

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

                const material = new THREE_AR.MeshBasicMaterial({
                  map: texture,
                  transparent: true,
                  side: THREE_AR.DoubleSide,
                });

                if (self.data.chromaEnabled) {
                  const cColor = new THREE_AR.Color(self.data.chromaColor);
                  material.onBeforeCompile = (shader: any) => {
                    shader.uniforms.uChromaColor = {
                      value: new THREE_AR.Vector3(cColor.r, cColor.g, cColor.b),
                    };
                    shader.uniforms.uChromaSimilarity = {
                      value: self.data.chromaSimilarity,
                    };
                    shader.uniforms.uChromaSmoothness = {
                      value: self.data.chromaSmoothness,
                    };
                    shader.fragmentShader =
                      `uniform vec3 uChromaColor; uniform float uChromaSimilarity; uniform float uChromaSmoothness; ` +
                      shader.fragmentShader;
                    shader.fragmentShader = shader.fragmentShader.replace(
                      "#include <map_fragment>",
                      `#include <map_fragment>
                      float diff = distance(diffuseColor.rgb, uChromaColor);
                      float alpha = smoothstep(uChromaSimilarity, uChromaSimilarity + uChromaSmoothness, diff);
                      diffuseColor.a *= alpha;
                      if (diffuseColor.a < 0.01) discard;`
                    );
                  };
                }

                self.mesh = new THREE_AR.Mesh(new THREE_AR.PlaneGeometry(width, height), material);
                self.el.object3D.add(self.mesh);
                self.video.play().catch(() => {});
              };

              self.video.addEventListener("loadedmetadata", self.build);
              self.video.src = self.data.src;
              self.video.load();
            },
            remove() {
              const self = this as any;
              if (self.video) self.video.pause();
              if (self.mesh) self.mesh.removeFromParent();
            },
          });
        }

        if (!AFRAME.components?.["ar-gif"]) {
          AFRAME.registerComponent("ar-gif", {
            schema: {
              src: { type: "string" },
              speed: { type: "number", default: 1.0 },
              chromaEnabled: { type: "boolean", default: false },
              chromaColor: { type: "string", default: "#00ff00" },
              chromaSimilarity: { type: "number", default: 0.35 },
              order: { type: "number", default: 10 },
            },
            init() {
              const self = this as any;
              const THREE_AR = (window.AFRAME as any).THREE;

              const geo = new THREE_AR.PlaneGeometry(1, 1);
              const mat = new THREE_AR.MeshBasicMaterial({
                transparent: true,
                side: THREE_AR.DoubleSide,
                depthWrite: false,
                toneMapped: false,
              });
              self.mesh = new THREE_AR.Mesh(geo, mat);
              self.mesh.visible = false;
              self.mesh.renderOrder = self.data.order || 10;
              self.el.object3D.add(self.mesh);

              self.gif = createGifTexture(
                THREE_AR,
                self.data.src,
                (tex: any, w: number, h: number) => {
                  const aspect = (w || 1) / (h || 1);
                  const width = aspect >= 1 ? 1 : aspect;
                  const height = aspect >= 1 ? 1 / aspect : 1;
                  self.mesh.geometry.dispose();
                  self.mesh.geometry = new THREE_AR.PlaneGeometry(width, height);
                  self.mesh.material.map = tex;
                  self.mesh.material.needsUpdate = true;
                  self.mesh.visible = true;
                },
                self.data.speed || 1.0,
                self.data.chromaEnabled,
                self.data.chromaColor,
                self.data.chromaSimilarity
              );
            },
            update(oldData: any) {
              const self = this as any;
              if (self.gif && oldData.speed !== self.data.speed) {
                self.gif.setSpeed(self.data.speed);
              }
            },
            remove() {
              const self = this as any;
              if (self.gif) self.gif.stop();
              if (self.mesh) self.mesh.removeFromParent();
            },
          });
        }

        if (!AFRAME.components?.["ar-image-custom"]) {
          AFRAME.registerComponent("ar-image-custom", {
            schema: { src: { type: "string" } },
            init() {
              const self = this as any;
              const THREE_AR = (window.AFRAME as any).THREE;
              const loader = new THREE_AR.TextureLoader();
              loader.load(self.data.src, (texture: any) => {
                texture.colorSpace = THREE_AR.SRGBColorSpace;
                const aspect = (texture.image.width || 1) / (texture.image.height || 1);
                const width = aspect >= 1 ? 1 : aspect;
                const height = aspect >= 1 ? 1 / aspect : 1;
                const mat = new THREE_AR.MeshBasicMaterial({
                  map: texture,
                  transparent: true,
                  side: THREE_AR.DoubleSide,
                  depthWrite: false,
                  alphaTest: 0.01,
                });
                const mesh = new THREE_AR.Mesh(new THREE_AR.PlaneGeometry(width, height), mat);
                self.el.object3D.add(mesh);
              });
            },
          });
        }

        await loadScript(MINDAR_URL);

        if (stopped || !arRef.current) return;
        const container = arRef.current;
        container.innerHTML = "";

        const scene = document.createElement("a-scene");
        scene.setAttribute("embedded", "true");
        scene.setAttribute("color-space", "sRGB");
        scene.setAttribute("renderer", "colorManagement: true; physicallyCorrectLights: true; alpha: true");
        scene.setAttribute("vr-mode-ui", "enabled: false");
        scene.setAttribute("device-orientation-permission-ui", "enabled: false");
        scene.setAttribute(
          "mindar-image",
          `imageTargetSrc: ${targetUrl}; autoStart: true; filterMinCF: 0.001; filterBeta: 0.001; missTolerance: 15; warmupTolerance: 5; maxTrack: 1; uiScanning: no`
        );

        const camera = document.createElement("a-camera");
        camera.setAttribute("position", "0 0 0");
        camera.setAttribute("look-controls", "enabled: false");
        camera.setAttribute("wasd-controls", "enabled: false");
        scene.appendChild(camera);

        const ambient = document.createElement("a-light");
        ambient.setAttribute("type", "ambient");
        ambient.setAttribute("intensity", "2.0");
        scene.appendChild(ambient);

        const dirLight = document.createElement("a-light");
        dirLight.setAttribute("type", "directional");
        dirLight.setAttribute("position", "1 2 3");
        dirLight.setAttribute("intensity", "1.5");
        scene.appendChild(dirLight);

        // ANCHOR PRINCIPAL DEL MARCADOR EN MINDAR
        const anchor = document.createElement("a-entity");
        anchor.id = "ar-marker-anchor";
        anchor.setAttribute("mindar-image-target", "targetIndex: 0");

        // EFECTOS MÁGICOS ANCLADOS AL MARCADOR
        if (activeEffects.length > 0) {
          const fxEntity = document.createElement("a-entity");
          fxEntity.setAttribute("position", `${fxPosX} ${fxPosY} ${fxPosZ}`);
          fxEntity.setAttribute("scale", `${fxScale} ${fxScale} ${fxScale}`);
          fxEntity.setAttribute(
            "ar-magic-effects",
            `effects: ${activeEffects.join(",")}; color: ${effectColor}; intensity: ${effectIntensity}; speed: ${effectSpeed}`
          );
          anchor.appendChild(fxEntity);
        }

        // CONTENIDOS DEL USUARIO ANCLADOS AL MARCADOR
        arItems.forEach((item, idx) => {
          if (!item.url) return;
          const itemEntity = document.createElement("a-entity");
          itemEntity.setAttribute("position", `${item.x} ${item.y} ${item.z}`);
          itemEntity.setAttribute("rotation", `${item.rx} ${item.ry} ${item.rz}`);
          itemEntity.setAttribute("scale", `${item.scale} ${item.scale} ${item.scale}`);

          if (item.type === "glb") {
            const model = document.createElement("a-gltf-model");
            model.setAttribute("src", item.url);
            model.addEventListener("model-loaded", () => {
              try {
                const AFRAME_G = (window as any).AFRAME;
                const THREE_AR = AFRAME_G?.THREE;
                const object = (model as any).object3D;
                if (!object || !THREE_AR) return;
                const box = new THREE_AR.Box3().setFromObject(object);
                const center = box.getCenter(new THREE_AR.Vector3());
                object.position.sub(center);
              } catch (e) {}
            });
            itemEntity.appendChild(model);
          } else if (item.type === "video") {
            itemEntity.setAttribute(
              "ar-video",
              `src: ${item.url}; chromaEnabled: ${item.chromaEnabled}; chromaColor: ${item.chromaColor}; chromaSimilarity: ${item.chromaSimilarity}; chromaSmoothness: ${item.chromaSmoothness}`
            );
          } else if (item.type === "gif") {
            itemEntity.setAttribute(
              "ar-gif",
              `src: ${item.url}; speed: ${item.gifSpeed ?? 1.0}; chromaEnabled: ${item.chromaEnabled || false}; chromaColor: ${item.chromaColor || "#00ff00"}; chromaSimilarity: ${item.chromaSimilarity ?? 0.35}; order: ${10 + idx}`
            );
          } else {
            itemEntity.setAttribute("ar-image-custom", `src: ${item.url}`);
          }

          anchor.appendChild(itemEntity);
        });

        scene.appendChild(anchor);
        container.appendChild(scene);

        // EVENTOS DE DETECCIÓN DEL MARCADOR FÍSICO
        anchor.addEventListener("targetFound", () => {
          setIsTargetDetected(true);
          const vids = container.querySelectorAll("video");
          vids.forEach((v) => {
            v.play().catch(() => {});
          });
        });

        anchor.addEventListener("targetLost", () => {
          setIsTargetDetected(false);
        });
      } catch (err: any) {
        console.error(err);
        setArError(err.message || "Error al inicializar la cámara AR.");
      }
    };

    startAR();

    return () => {
      stopped = true;
      if (arRef.current) arRef.current.innerHTML = "";
    };
  }, [arMode, arStarted, targetUrl, activeEffects, arItems, effectColor, effectIntensity, effectSpeed, fxPosX, fxPosY, fxPosZ, fxScale]);

  // =========================================================
  // GUARDAR EXPERIENCIA Y SUBIR A SUPABASE
  // =========================================================
  const saveExperience = async () => {
    if (!name.trim()) {
      alert("Por favor ingresa un nombre para la experiencia.");
      return;
    }
    if (!markerFile && !markerUrl) {
      alert("Debes seleccionar una imagen de marcador.");
      return;
    }
    if (!targetFile && !targetUrl) {
      alert("Debes compilar el marcador (.mind) o subir un archivo .mind.");
      return;
    }

    setLoading(true);
    try {
      const stamp = Date.now();
      let finalMarkerUrl = markerUrl;
      let finalTargetUrl = targetUrl;

      if (markerFile) {
        const safeName = sanitizeStorageName(markerFile.name);
        const path = `markers/${stamp}-${safeName}`;
        const { error: mErr } = await supabase.storage.from(BUCKET).upload(path, markerFile);
        if (mErr) throw mErr;
        const { data: mData } = supabase.storage.from(BUCKET).getPublicUrl(path);
        finalMarkerUrl = mData.publicUrl;
      }

      if (targetFile) {
        const safeName = sanitizeStorageName(targetFile.name);
        const path = `targets/${stamp}-${safeName}`;
        const { error: tErr } = await supabase.storage.from(BUCKET).upload(path, targetFile);
        if (tErr) throw tErr;
        const { data: tData } = supabase.storage.from(BUCKET).getPublicUrl(path);
        finalTargetUrl = tData.publicUrl;
      }

      const uploadedItems: ArContentItem[] = await Promise.all(
        arItems.map(async (item, idx) => {
          if (item.file) {
            const safeName = sanitizeStorageName(item.file.name);
            const path = `assets/${stamp}-${idx}-${safeName}`;
            const { error: aErr } = await supabase.storage.from(BUCKET).upload(path, item.file);
            if (aErr) throw aErr;
            const { data: aData } = supabase.storage.from(BUCKET).getPublicUrl(path);
            return { ...item, file: null, url: aData.publicUrl };
          }
          return { ...item, file: null };
        })
      );

      const validItems = uploadedItems.filter((it) => Boolean(it.url));
      const primaryItem = validItems[0] || uploadedItems[0] || ({} as any);
      const { data, error } = await supabase
        .from("experiences")
        .insert({
          name,
          marker_url: finalMarkerUrl,
          target_url: finalTargetUrl,
          asset_url: primaryItem.url || "",
          asset_type: primaryItem.type || "video",
          scale: primaryItem.scale || 1.0,
          pos_x: primaryItem.x || 0,
          pos_y: primaryItem.y || 0,
          pos_z: primaryItem.z || 0.05,
          rot_x: primaryItem.rx || 0,
          rot_y: primaryItem.ry || 0,
          rot_z: primaryItem.rz || 0,
        })
        .select()
        .single();

      if (error) throw error;

      // Guardar configuración completa en JSON en Supabase Storage
      const configPayload = {
        id: data.id,
        name,
        markerUrl: finalMarkerUrl,
        targetUrl: finalTargetUrl,
        items: validItems.length > 0 ? validItems : uploadedItems,
        effects: {
          activeEffects,
          effectColor,
          effectIntensity,
          effectSpeed,
          fxPosX,
          fxPosY,
          fxPosZ,
          fxScale,
        },
      };

      const configBlob = new Blob([JSON.stringify(configPayload)], {
        type: "application/json",
      });
      const { error: cfgUploadErr } = await supabase.storage
        .from(BUCKET)
        .upload(`configs/${data.id}.json`, configBlob, {
          contentType: "application/json",
          upsert: false,
        });
      if (cfgUploadErr) {
        console.error("Error al guardar configs JSON:", cfgUploadErr);
        throw new Error("No se pudo guardar la configuración completa de capas: " + cfgUploadErr.message);
      }

      // URL ULTRA CORTA (< 70 caracteres) para escaneo instantáneo
      const shortUrl = `${window.location.origin}${window.location.pathname}?ar=true&id=${data.id}`;
      setSavedExperienceId(data.id);
      setSavedItemsCount(validItems.length);
      setQr(shortUrl);
    } catch (err: any) {
      console.error(err);
      alert("Error al guardar: " + (err.message || err.error_description || "Error desconocido"));
    } finally {
      setLoading(false);
    }
  };

  // =========================================================
  // RENDER MODO AR (MÓVIL / PANTALLA COMPLETA)
  // =========================================================
  if (arMode) {
    return (
      <div style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh", background: "#000", overflow: "hidden", fontFamily: "system-ui, -apple-system, sans-serif" }}>
        <style>{`
          html, body, #root {
            width: 100% !important;
            height: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: hidden !important;
            background: #000 !important;
          }
          #ar-container {
            position: fixed !important;
            inset: 0 !important;
            width: 100vw !important;
            height: 100vh !important;
            overflow: hidden !important;
            background: #000 !important;
          }
          #ar-container a-scene {
            position: fixed !important;
            inset: 0 !important;
            width: 100vw !important;
            height: 100vh !important;
          }
          #ar-container video {
            position: absolute !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            object-fit: cover !important;
          }
          #ar-container canvas {
            position: absolute !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
          }
        `}</style>

        {!arStarted ? (
          <div style={{ position: "relative", zIndex: 10, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", padding: 24, textAlign: "center", color: "#fff", background: "radial-gradient(circle at center, #1e1b4b 0%, #030712 100%)" }}>
            <div style={{ width: 72, height: 72, borderRadius: 20, background: "linear-gradient(135deg, #6366f1, #38bdf8)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 20, boxShadow: "0 8px 30px rgba(99,102,241,0.5)" }}>
              <Sparkles size={36} color="#fff" />
            </div>

            <h1 style={{ fontSize: 26, fontWeight: 800, margin: "0 0 10px", letterSpacing: "-0.5px" }}>
              {name || "Experiencia de Realidad Aumentada"}
            </h1>
            <p style={{ fontSize: 15, color: "#94a3b8", maxWidth: 360, margin: "0 0 24px", lineHeight: 1.5 }}>
              Enfocá el marcador físico con la cámara de tu celular para hacer aparecer tus videos, gifs y efectos mágicos en 3D.
            </p>

            {markerUrl && (
              <div style={{ marginBottom: 20, padding: 10, background: "rgba(255,255,255,0.05)", borderRadius: 16, border: "1px solid rgba(255,255,255,0.15)" }}>
                <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8, fontWeight: 600 }}>
                  Marcador físico a enfocar:
                </div>
                <img src={markerUrl} alt="Marcador" style={{ maxWidth: 180, maxHeight: 180, objectFit: "contain", borderRadius: 10 }} />
              </div>
            )}

            {!loading && targetUrl && (
              <div style={{ marginBottom: 14, fontSize: 12, color: "#cbd5e1", background: "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.3)", padding: "6px 14px", borderRadius: 20 }}>
                {arItems.filter((i) => Boolean(i.url)).length} elemento(s) • {activeEffects.length} efecto(s) cargados
              </div>
            )}

            {!loading && legacyQrWarning && (
              <div style={{ marginBottom: 16, maxWidth: 340, fontSize: 12, color: "#fde68a", background: "rgba(245,158,11,0.15)", border: "1px solid rgba(245,158,11,0.4)", padding: "8px 12px", borderRadius: 12, lineHeight: 1.4 }}>
                ⚠️ Este QR es de una versión anterior (solo incluye 1 capa). Guardá de nuevo la experiencia en el editor para generar un QR nuevo con todos tus GIFs y posiciones.
              </div>
            )}

            {loading || (!targetUrl && experienceId) ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "16px 28px",
                  borderRadius: 30,
                  background: "rgba(30, 41, 59, 0.8)",
                  border: "1px solid rgba(99, 102, 241, 0.4)",
                  color: "#cbd5e1",
                  fontSize: 15,
                  fontWeight: 600,
                }}
              >
                <RefreshCw size={20} className="animate-spin" color="#38bdf8" />
                <span>Cargando experiencia mágica...</span>
              </div>
            ) : (
              <button
                onClick={() => setArStarted(true)}
                style={{
                  padding: "16px 36px",
                  borderRadius: 30,
                  background: "linear-gradient(135deg, #6366f1, #38bdf8)",
                  border: 0,
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: 17,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  boxShadow: "0 6px 20px rgba(99,102,241,0.5)",
                }}
              >
                <Camera size={20} />
                Iniciar Cámara AR
              </button>
            )}
          </div>
        ) : (
          <>
            <div id="ar-container" ref={arRef} />

            {/* HUD SUPERIOR DE ESTADO */}
            <div
              style={{
                position: "fixed",
                top: 16,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 9999,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 8,
                pointerEvents: "none",
                width: "90%",
                maxWidth: 380,
              }}
            >
              <div
                style={{
                  padding: "8px 18px",
                  borderRadius: 30,
                  background: isTargetDetected
                    ? "rgba(16, 185, 129, 0.95)"
                    : "rgba(15, 23, 42, 0.90)",
                  border:
                    "1px solid " + (isTargetDetected ? "#10b981" : "#6366f1"),
                  color: "#fff",
                  fontSize: 13,
                  fontWeight: 700,
                  backdropFilter: "blur(8px)",
                  boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
                  textAlign: "center",
                  transition: "all 0.3s ease",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span>
                  {isTargetDetected
                    ? "🎯 ¡Marcador Detectado!"
                    : "🔍 Enfoca el marcador físico con la cámara"}
                </span>
              </div>
            </div>

            {/* RETÍCULA GUÍA EN PANTALLA */}
            {!isTargetDetected && (
              <div
                style={{
                  position: "fixed",
                  top: "50%",
                  left: "50%",
                  transform: "translate(-50%, -50%)",
                  width: 260,
                  height: 260,
                  border: "2px dashed rgba(99,102,241,0.6)",
                  borderRadius: 24,
                  pointerEvents: "none",
                  zIndex: 9998,
                  boxShadow: "0 0 30px rgba(99,102,241,0.15) inset",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <div style={{ fontSize: 12, color: "rgba(255,255,255,0.75)", textAlign: "center", padding: "0 20px", fontWeight: 500 }}>
                  Alineá la imagen del marcador aquí
                </div>
              </div>
            )}

            {/* BOTÓN SALIR / VOLVER */}
            <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", zIndex: 9999 }}>
              <a
                href={window.location.pathname}
                style={{
                  padding: "10px 20px",
                  borderRadius: 20,
                  background: "rgba(15, 23, 42, 0.85)",
                  border: "1px solid #334155",
                  color: "#cbd5e1",
                  fontSize: 12,
                  fontWeight: 600,
                  textDecoration: "none",
                  backdropFilter: "blur(8px)",
                }}
              >
                ← Volver al Editor
              </a>
            </div>
          </>
        )}

        {arError && (
          <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", zIndex: 99999, background: "rgba(239, 68, 68, 0.95)", color: "#fff", padding: "12px 20px", borderRadius: 12, fontSize: 13, maxWidth: "90%", textAlign: "center" }}>
            {arError}
          </div>
        )}
      </div>
    );
  }

  // =========================================================
  // VISTA EDITOR ESTUDIO
  // =========================================================
  return (
    <div style={{ minHeight: "100vh", background: "#0b0f19", color: "#f1f5f9", fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", padding: "24px 16px" }}>
      <div style={{ maxWidth: 1240, margin: "0 auto" }}>

        {/* HEADER */}
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16, paddingBottom: 20, borderBottom: "1px solid #1e293b", marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: "linear-gradient(135deg, #6366f1, #38bdf8)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 16px rgba(99,102,241,0.4)" }}>
              <Wand2 size={24} color="#fff" />
            </div>
            <div>
              <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: "#f8fafc", letterSpacing: "-0.5px" }}>
                ✨ Red de Museos RA
              </h1>
              <p style={{ margin: "2px 0 0", fontSize: 13, color: "#94a3b8" }}>
                Ancla múltiples videos, GIFs, modelos 3D y animaciones mágicas a cualquier marcador físico
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              onClick={saveExperience}
              disabled={loading}
              style={{
                padding: "12px 24px",
                borderRadius: 10,
                border: 0,
                background: "linear-gradient(135deg, #6366f1, #38bdf8)",
                color: "#fff",
                fontWeight: 700,
                fontSize: 14,
                cursor: loading ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                gap: 8,
                boxShadow: "0 4px 14px rgba(99,102,241,0.35)",
              }}
            >
              {loading ? <RefreshCw size={16} style={{ animation: "spin 1s linear infinite" }} /> : <Sparkles size={16} />}
              {loading ? "Guardando..." : "🚀 Guardar y Generar QR"}
            </button>
          </div>
        </header>

        {/* NOMBRE DE LA EXPERIENCIA */}
        <div style={{ marginBottom: 24 }}>
          <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#cbd5e1", marginBottom: 8 }}>
            🏷️ Nombre de la Experiencia:
          </label>
          <input
            type="text"
            placeholder="Ej: Tarjeta Mágica con Video, GIFs y Rayos Tesla"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ width: "100%", boxSizing: "border-box", padding: "12px 16px", borderRadius: 10, border: "1px solid #334155", background: "#1e293b", color: "#fff", fontSize: 15 }}
          />
        </div>

        {/* GRID: 2 COLUMNAS (CONFIGURACIÓN + VISOR 3D) */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(480px, 1fr))", gap: 24 }}>

          {/* COLUMNA IZQUIERDA */}
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>

            {/* SECCIÓN 1: MARCADOR DE IMAGEN */}
            <div style={{ background: "#131b2e", border: "1px solid #1e293b", borderRadius: 16, padding: 20 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
                <span style={{ width: 28, height: 28, borderRadius: "50%", background: "#6366f1", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700 }}>1</span>
                <div>
                  <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: "#f8fafc" }}>
                    🖼️ Marcador de Imagen (Objetivo Físico)
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: 12, color: "#94a3b8" }}>
                    Subí la foto, tarjeta o imagen impresa que la cámara de tu celular va a reconocer
                  </p>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "#94a3b8", marginBottom: 6 }}>Imagen de Marcador (JPG/PNG):</label>
                  <label style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: 12, background: "#1e293b", border: "1px dashed #475569", borderRadius: 10, cursor: "pointer", fontSize: 13, color: "#cbd5e1" }}>
                    <Upload size={16} color="#818cf8" />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {markerFile ? markerFile.name : "Seleccionar imagen"}
                    </span>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        if (e.target.files?.[0]) {
                          setMarkerFile(e.target.files[0]);
                          setCompileSuccess(false);
                        }
                      }}
                    />
                  </label>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 12, color: "#94a3b8", marginBottom: 6 }}>Archivo .MIND (Opcional si ya lo tienes):</label>
                  <label style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: 12, background: "#1e293b", border: "1px dashed #475569", borderRadius: 10, cursor: "pointer", fontSize: 13, color: "#cbd5e1" }}>
                    <FileCode size={16} color="#38bdf8" />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {targetFile ? targetFile.name : "Subir archivo .mind"}
                    </span>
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

              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  disabled={compiling || !markerFile}
                  onClick={compileMarkerToMind}
                  style={{
                    padding: "10px 18px",
                    borderRadius: 8,
                    border: 0,
                    background: compileSuccess
                      ? "#10b981"
                      : compiling
                      ? "#475569"
                      : "linear-gradient(135deg, #6366f1, #38bdf8)",
                    color: "#fff",
                    fontWeight: 600,
                    fontSize: 13,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    cursor: compiling || !markerFile ? "not-allowed" : "pointer",
                  }}
                >
                  {compiling ? (
                    <>
                      <RefreshCw size={14} style={{ animation: "spin 1s linear infinite" }} />
                      <span>Compilando imagen... ({compileProgress}%)</span>
                    </>
                  ) : compileSuccess ? (
                    <>
                      <Check size={16} />
                      <span>¡Marcador .mind compilado listo!</span>
                    </>
                  ) : (
                    <>
                      <Zap size={14} />
                      <span>⚡ Transformar imagen a .mind Automáticamente</span>
                    </>
                  )}
                </button>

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
                    style={{ padding: "10px 14px", borderRadius: 8, background: "#1e293b", border: "1px solid #334155", color: "#cbd5e1", fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}
                  >
                    <Download size={14} />
                    <span>Descargar .mind</span>
                  </button>
                )}
              </div>

              {compilerError && (
                <div style={{ marginTop: 10, padding: 10, background: "rgba(239,68,68,0.15)", borderRadius: 8, color: "#fca5a5", fontSize: 12 }}>
                  {compilerError}
                </div>
              )}
            </div>

            {/* SECCIÓN 2: MULTI-ARCHIVOS ANCLADOS */}
            <div style={{ background: "#131b2e", border: "1px solid #1e293b", borderRadius: 16, padding: 20 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 28, height: 28, borderRadius: "50%", background: "#6366f1", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700 }}>2</span>
                  <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: "#f8fafc" }}>
                    🎬 Elementos Anclados ({arItems.length})
                  </h2>
                </div>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => addItem("video")}
                    style={{ padding: "6px 12px", borderRadius: 6, background: "#1e293b", border: "1px solid #334155", color: "#38bdf8", fontSize: 12, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
                  >
                    <Video size={13} /> + Video
                  </button>
                  <button
                    type="button"
                    onClick={() => addItem("gif")}
                    style={{ padding: "6px 12px", borderRadius: 6, background: "#1e293b", border: "1px solid #334155", color: "#a855f7", fontSize: 12, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
                  >
                    <Sparkles size={13} /> + GIF
                  </button>
                  <button
                    type="button"
                    onClick={() => addItem("glb")}
                    style={{ padding: "6px 12px", borderRadius: 6, background: "#1e293b", border: "1px solid #334155", color: "#10b981", fontSize: 12, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
                  >
                    <Box size={13} /> + 3D GLB
                  </button>
                  <button
                    type="button"
                    onClick={() => addItem("image")}
                    style={{ padding: "6px 12px", borderRadius: 6, background: "#1e293b", border: "1px solid #334155", color: "#f59e0b", fontSize: 12, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
                  >
                    <ImageIcon size={13} /> + Imagen
                  </button>
                </div>
              </div>

              {/* LISTA DE PESTAÑAS DE ITEMS */}
              <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 10, marginBottom: 16 }}>
                {arItems.map((item, idx) => (
                  <div
                    key={item.id}
                    onClick={() => setActiveItemId(item.id)}
                    style={{
                      padding: "8px 14px",
                      borderRadius: 8,
                      background: activeItemId === item.id ? "rgba(99,102,241,0.2)" : "#1e293b",
                      border: activeItemId === item.id ? "1px solid #6366f1" : "1px solid #334155",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      whiteSpace: "nowrap",
                      fontSize: 13,
                    }}
                  >
                    {item.type === "video" && <Video size={14} color="#38bdf8" />}
                    {item.type === "gif" && <Sparkles size={14} color="#a855f7" />}
                    {item.type === "glb" && <Box size={14} color="#10b981" />}
                    {item.type === "image" && <ImageIcon size={14} color="#f59e0b" />}
                    <span style={{ color: activeItemId === item.id ? "#fff" : "#94a3b8", fontWeight: 600 }}>
                      {item.name || `Capa #${idx + 1}`}
                    </span>
                    {arItems.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeItem(item.id);
                        }}
                        style={{ background: "none", border: 0, color: "#f87171", cursor: "pointer", padding: 0 }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* PANEL DE CONTROL DEL ELEMENTO ACTIVO */}
              {activeItem && (
                <div style={{ background: "#0b0f19", border: "1px solid #1e293b", borderRadius: 12, padding: 16 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 12, color: "#94a3b8", marginBottom: 6 }}>
                        Nombre del elemento:
                      </label>
                      <input
                        type="text"
                        value={activeItem.name}
                        onChange={(e) => updateActiveItem({ name: e.target.value })}
                        style={{ width: "100%", boxSizing: "border-box", padding: "8px 12px", borderRadius: 8, border: "1px solid #334155", background: "#1e293b", color: "#fff", fontSize: 13 }}
                      />
                    </div>

                    <div>
                      <label style={{ display: "block", fontSize: 12, color: "#94a3b8", marginBottom: 6 }}>
                        Archivo ({activeItem.type.toUpperCase()}):
                      </label>
                      <label style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "8px 12px", background: "#1e293b", border: "1px dashed #475569", borderRadius: 8, cursor: "pointer", fontSize: 12, color: "#cbd5e1" }}>
                        <Upload size={14} color="#818cf8" />
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {activeItem.file ? activeItem.file.name : activeItem.url ? "Cambiar archivo" : "Subir archivo"}
                        </span>
                        <input
                          key={activeItem.id}
                          type="file"
                          accept={
                            activeItem.type === "video"
                              ? ".mp4,.webm,.mov"
                              : activeItem.type === "gif"
                              ? ".gif"
                              : activeItem.type === "glb"
                              ? ".glb,.gltf"
                              : ".png,.jpg,.jpeg,.webp"
                          }
                          style={{ display: "none" }}
                          onChange={(e) => {
                            if (e.target.files?.[0]) {
                              const f = e.target.files[0];
                              const u = URL.createObjectURL(f);
                              updateActiveItem({ file: f, url: u, name: f.name });
                            }
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  {/* BARRA SUPERIOR DE POSICIÓN */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, borderBottom: "1px solid #1e293b", paddingBottom: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: "#38bdf8" }}>
                      <Move size={15} />
                      <span>Posición, Escala y Rotación 3D:</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateActiveItem({ x: 0, y: 0, z: 0.05, rx: 0, ry: 0, rz: 0, scale: 1.0 })}
                      style={{ padding: "4px 10px", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, color: "#94a3b8", fontSize: 11, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
                    >
                      <RotateCcw size={12} />
                      <span>Centrar</span>
                    </button>
                  </div>

                  {/* SLIDERS + INPUTS NUMÉRICOS DE POSICIÓN */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
                    {/* X */}
                    <div style={{ background: "#131b2e", padding: 10, borderRadius: 8, border: "1px solid #1e293b" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "#f87171" }}>↔ Posición X (Lateral)</span>
                        <input
                          type="number"
                          step="0.05"
                          value={activeItem.x}
                          onChange={(e) => updateActiveItem({ x: parseFloat(e.target.value) || 0 })}
                          style={{ width: 68, padding: "2px 6px", background: "#0b0f19", border: "1px solid #334155", borderRadius: 4, color: "#fff", fontSize: 12, textAlign: "right" }}
                        />
                      </div>
                      <input
                        type="range"
                        min="-2.0"
                        max="2.0"
                        step="0.01"
                        value={activeItem.x}
                        onChange={(e) => updateActiveItem({ x: parseFloat(e.target.value) })}
                        style={{ width: "100%", accentColor: "#f87171" }}
                      />
                    </div>

                    {/* Y */}
                    <div style={{ background: "#131b2e", padding: 10, borderRadius: 8, border: "1px solid #1e293b" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "#4ade80" }}>↕ Posición Y (Vertical)</span>
                        <input
                          type="number"
                          step="0.05"
                          value={activeItem.y}
                          onChange={(e) => updateActiveItem({ y: parseFloat(e.target.value) || 0 })}
                          style={{ width: 68, padding: "2px 6px", background: "#0b0f19", border: "1px solid #334155", borderRadius: 4, color: "#fff", fontSize: 12, textAlign: "right" }}
                        />
                      </div>
                      <input
                        type="range"
                        min="-2.0"
                        max="2.0"
                        step="0.01"
                        value={activeItem.y}
                        onChange={(e) => updateActiveItem({ y: parseFloat(e.target.value) })}
                        style={{ width: "100%", accentColor: "#4ade80" }}
                      />
                    </div>

                    {/* Z */}
                    <div style={{ background: "#131b2e", padding: 10, borderRadius: 8, border: "1px solid #1e293b" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "#60a5fa" }}>⤢ Distancia Z (Frente)</span>
                        <input
                          type="number"
                          step="0.02"
                          value={activeItem.z}
                          onChange={(e) => updateActiveItem({ z: parseFloat(e.target.value) || 0 })}
                          style={{ width: 68, padding: "2px 6px", background: "#0b0f19", border: "1px solid #334155", borderRadius: 4, color: "#fff", fontSize: 12, textAlign: "right" }}
                        />
                      </div>
                      <input
                        type="range"
                        min="-0.5"
                        max="2.0"
                        step="0.01"
                        value={activeItem.z}
                        onChange={(e) => updateActiveItem({ z: parseFloat(e.target.value) })}
                        style={{ width: "100%", accentColor: "#60a5fa" }}
                      />
                    </div>

                    {/* ESCALA */}
                    <div style={{ background: "#131b2e", padding: 10, borderRadius: 8, border: "1px solid #1e293b" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "#facc15" }}>🔍 Tamaño / Escala</span>
                        <input
                          type="number"
                          step="0.05"
                          min="0.05"
                          max="5.0"
                          value={activeItem.scale}
                          onChange={(e) => updateActiveItem({ scale: parseFloat(e.target.value) || 0.1 })}
                          style={{ width: 68, padding: "2px 6px", background: "#0b0f19", border: "1px solid #334155", borderRadius: 4, color: "#fff", fontSize: 12, textAlign: "right" }}
                        />
                      </div>
                      <input
                        type="range"
                        min="0.1"
                        max="3.5"
                        step="0.02"
                        value={activeItem.scale}
                        onChange={(e) => updateActiveItem({ scale: parseFloat(e.target.value) })}
                        style={{ width: "100%", accentColor: "#facc15" }}
                      />
                    </div>
                  </div>

                  {/* ROTACIÓN */}
                  <div style={{ background: "#131b2e", padding: 10, borderRadius: 8, border: "1px solid #1e293b", marginBottom: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "#c084fc", marginBottom: 6 }}>
                      🔄 Rotación en Grados (°):
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#94a3b8" }}>
                          <span>Giro X</span>
                          <span>{activeItem.rx}°</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="360"
                          step="1"
                          value={activeItem.rx}
                          onChange={(e) => updateActiveItem({ rx: parseInt(e.target.value) || 0 })}
                          style={{ width: "100%" }}
                        />
                      </div>

                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#94a3b8" }}>
                          <span>Giro Y</span>
                          <span>{activeItem.ry}°</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="360"
                          step="1"
                          value={activeItem.ry}
                          onChange={(e) => updateActiveItem({ ry: parseInt(e.target.value) || 0 })}
                          style={{ width: "100%" }}
                        />
                      </div>

                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#94a3b8" }}>
                          <span>Giro Z</span>
                          <span>{activeItem.rz}°</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="360"
                          step="1"
                          value={activeItem.rz}
                          onChange={(e) => updateActiveItem({ rz: parseInt(e.target.value) || 0 })}
                          style={{ width: "100%" }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* REGULADOR DE VELOCIDAD DEL GIF */}
                  {activeItem.type === "gif" && (
                    <div style={{ padding: 12, background: "#131b2e", borderRadius: 8, border: "1px solid #1e293b", marginBottom: 14 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#c084fc", display: "flex", alignItems: "center", gap: 6 }}>
                          <Sparkles size={14} color="#c084fc" />
                          ⚡ Velocidad de Reproducción del GIF:
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#f8fafc", background: "rgba(192, 132, 252, 0.2)", padding: "2px 8px", borderRadius: 6, border: "1px solid rgba(192, 132, 252, 0.4)" }}>
                          {(activeItem.gifSpeed ?? 1.0).toFixed(2)}x
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontSize: 11, color: "#64748b" }}>0.2x</span>
                        <input
                          type="range"
                          min="0.2"
                          max="3.0"
                          step="0.05"
                          value={activeItem.gifSpeed ?? 1.0}
                          onChange={(e) => updateActiveItem({ gifSpeed: parseFloat(e.target.value) || 1.0 })}
                          style={{ flex: 1, accentColor: "#c084fc", cursor: "pointer" }}
                        />
                        <span style={{ fontSize: 11, color: "#64748b" }}>3.0x</span>
                        <button
                          type="button"
                          onClick={() => updateActiveItem({ gifSpeed: 1.0 })}
                          title="Restablecer velocidad normal"
                          style={{ padding: "4px 8px", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, color: "#94a3b8", fontSize: 11, cursor: "pointer" }}
                        >
                          1.0x
                        </button>
                      </div>
                    </div>
                  )}

                  {/* CHROMA KEY */}
                  {(activeItem.type === "video" || activeItem.type === "gif" || activeItem.type === "image") && (
                    <div style={{ padding: 10, background: "#131b2e", borderRadius: 8, border: "1px solid #1e293b", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, cursor: "pointer", color: "#cbd5e1" }}>
                        <input
                          type="checkbox"
                          checked={activeItem.chromaEnabled}
                          onChange={(e) => updateActiveItem({ chromaEnabled: e.target.checked })}
                        />
                        <span>🟢 Chroma Key (Fondo Transparente)</span>
                      </label>

                      {activeItem.chromaEnabled && (
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <input
                            type="color"
                            value={activeItem.chromaColor}
                            onChange={(e) => updateActiveItem({ chromaColor: e.target.value })}
                            style={{ width: 28, height: 28, border: 0, borderRadius: 4, cursor: "pointer", background: "none" }}
                          />
                          <span style={{ fontSize: 11, color: "#94a3b8" }}>Tolerancia:</span>
                          <input
                            type="range"
                            min="0.1"
                            max="0.8"
                            step="0.02"
                            value={activeItem.chromaSimilarity}
                            onChange={(e) => updateActiveItem({ chromaSimilarity: parseFloat(e.target.value) })}
                            style={{ width: 70 }}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* SECCIÓN 3: ANIMACIONES MÁGICAS */}
            <div style={{ background: "#131b2e", border: "1px solid #1e293b", borderRadius: 16, padding: 20 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
                <span style={{ width: 28, height: 28, borderRadius: "50%", background: "#6366f1", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700 }}>3</span>
                <div>
                  <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: "#f8fafc" }}>
                    ⚡ Animaciones Mágicas (Multiselección)
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: 12, color: "#94a3b8" }}>
                    Elegí qué animaciones acompañarán a tus elementos en el marcador
                  </p>
                </div>
              </div>

              {/* TARJETAS DE EFECTOS */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
                {AVAILABLE_MAGIC_EFFECTS.map((eff) => {
                  const isSelected = activeEffects.includes(eff.id);
                  return (
                    <div
                      key={eff.id}
                      onClick={() => toggleEffect(eff.id)}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        background: isSelected ? "rgba(99,102,241,0.18)" : "#1e293b",
                        border: isSelected ? "1.5px solid #818cf8" : "1px solid #334155",
                        cursor: "pointer",
                        transition: "all 0.2s ease",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13, color: isSelected ? "#fff" : "#cbd5e1" }}>
                          {eff.id === "lightning" && <Zap size={15} color="#38bdf8" />}
                          {eff.id === "atoms" && <Atom size={15} color="#a855f7" />}
                          {eff.id === "portal" && <Radio size={15} color="#6366f1" />}
                          {eff.id === "sparks" && <Stars size={15} color="#f59e0b" />}
                          <span>{eff.name}</span>
                        </div>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          readOnly
                          style={{ cursor: "pointer" }}
                        />
                      </div>
                      <p style={{ margin: 0, fontSize: 11, color: "#94a3b8", lineHeight: 1.4 }}>
                        {eff.description}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* CONTROLES DE COLOR, POSICIÓN, ESCALA, INTENSIDAD Y VELOCIDAD DE EFECTOS */}
              {activeEffects.length > 0 && (
                <div style={{ background: "#0b0f19", borderRadius: 10, padding: 14, border: "1px solid #1e293b" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                    <Palette size={14} color="#818cf8" />
                    <span style={{ fontSize: 12, fontWeight: 600, color: "#cbd5e1" }}>Color del Resplandor:</span>
                    <div style={{ display: "flex", gap: 6, alignItems: "center", marginLeft: "auto" }}>
                      {PRESET_COLORS.map((c) => (
                        <div
                          key={c.hex}
                          title={c.name}
                          onClick={() => setEffectColor(c.hex)}
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: "50%",
                            background: c.hex,
                            cursor: "pointer",
                            border: effectColor === c.hex ? "2px solid #fff" : "1px solid transparent",
                          }}
                        />
                      ))}
                      <input
                        type="color"
                        value={effectColor}
                        onChange={(e) => setEffectColor(e.target.value)}
                        style={{ width: 22, height: 22, border: 0, borderRadius: 4, cursor: "pointer", background: "none" }}
                      />
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                    <div style={{ background: "#131b2e", padding: 8, borderRadius: 6 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#cbd5e1", marginBottom: 2 }}>
                        <span>↔ Posición X Efectos</span>
                        <span>{fxPosX.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min="-1.5"
                        max="1.5"
                        step="0.02"
                        value={fxPosX}
                        onChange={(e) => setFxPosX(parseFloat(e.target.value))}
                        style={{ width: "100%" }}
                      />
                    </div>

                    <div style={{ background: "#131b2e", padding: 8, borderRadius: 6 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#cbd5e1", marginBottom: 2 }}>
                        <span>↕ Posición Y Efectos</span>
                        <span>{fxPosY.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min="-1.5"
                        max="1.5"
                        step="0.02"
                        value={fxPosY}
                        onChange={(e) => setFxPosY(parseFloat(e.target.value))}
                        style={{ width: "100%" }}
                      />
                    </div>

                    <div style={{ background: "#131b2e", padding: 8, borderRadius: 6 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#cbd5e1", marginBottom: 2 }}>
                        <span>⤢ Distancia Z Efectos</span>
                        <span>{fxPosZ.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min="-0.5"
                        max="1.5"
                        step="0.02"
                        value={fxPosZ}
                        onChange={(e) => setFxPosZ(parseFloat(e.target.value))}
                        style={{ width: "100%" }}
                      />
                    </div>

                    <div style={{ background: "#131b2e", padding: 8, borderRadius: 6 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#cbd5e1", marginBottom: 2 }}>
                        <span>🔍 Escala / Tamaño Efectos</span>
                        <span>{fxScale.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min="0.2"
                        max="2.5"
                        step="0.05"
                        value={fxScale}
                        onChange={(e) => setFxScale(parseFloat(e.target.value))}
                        style={{ width: "100%" }}
                      />
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <div>
                      <label style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#94a3b8" }}>
                        <span>Brillo / Intensidad</span>
                        <span>{effectIntensity.toFixed(1)}x</span>
                      </label>
                      <input
                        type="range"
                        min="0.3"
                        max="2.5"
                        step="0.1"
                        value={effectIntensity}
                        onChange={(e) => setEffectIntensity(parseFloat(e.target.value))}
                        style={{ width: "100%" }}
                      />
                    </div>

                    <div>
                      <label style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#94a3b8" }}>
                        <span>Velocidad de Animación</span>
                        <span>{effectSpeed.toFixed(1)}x</span>
                      </label>
                      <input
                        type="range"
                        min="0.2"
                        max="2.0"
                        step="0.1"
                        value={effectSpeed}
                        onChange={(e) => setEffectSpeed(parseFloat(e.target.value))}
                        style={{ width: "100%" }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

          </div>

          {/* COLUMNA DERECHA: VISOR 3D & CÓDIGO QR */}
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>

            {/* VISOR 3D */}
            <div style={{ background: "#131b2e", border: "1px solid #1e293b", borderRadius: 16, padding: 20, display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Eye size={18} color="#818cf8" />
                  <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: "#f8fafc" }}>
                    Visor 3D Interactivo en Tiempo Real
                  </h3>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => {
                      if (controlsRef.current) {
                        controlsRef.current.reset();
                      }
                    }}
                    style={{
                      padding: "4px 10px",
                      borderRadius: 6,
                      border: "1px solid #334155",
                      background: "#1e293b",
                      color: "#94a3b8",
                      fontSize: 11,
                      cursor: "pointer",
                    }}
                  >
                    Restablecer Vista
                  </button>
                  <span style={{ fontSize: 12, color: "#64748b" }}>Girar con clic • Zoom con rueda</span>
                </div>
              </div>

              <div
                ref={previewRef}
                style={{
                  width: "100%",
                  height: 440,
                  borderRadius: 12,
                  overflow: "hidden",
                  background: "#0b0f19",
                  position: "relative",
                  border: "1px solid #1e293b",
                }}
              />

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12, fontSize: 12, color: "#94a3b8" }}>
                <span>Plano base: <b>Marcador Físico</b></span>
                <span>Capas activas: <b>{arItems.length}</b></span>
                <span>Efectos: <b>{activeEffects.length} activos</b></span>
              </div>
            </div>

            {/* CÓDIGO QR */}
            {qr && (
              <div
                style={{
                  background:
                    "linear-gradient(135deg, rgba(99,102,241,0.15), rgba(56,189,248,0.1))",
                  border: "1px solid rgba(99,102,241,0.4)",
                  borderRadius: 16,
                  padding: 20,
                  marginTop: 16,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 20,
                    flexWrap: "wrap",
                  }}
                >
                  <div
                    style={{
                      background: "#fff",
                      padding: 14,
                      borderRadius: 16,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      boxShadow: "0 8px 30px rgba(0,0,0,0.35)",
                    }}
                  >
                    <QRCodeSVG
                      value={
                        qrSource === "ghpages" && savedExperienceId
                          ? `https://thomascons-boop.github.io/red-de-museos-ra/?ar=true&id=${savedExperienceId}`
                          : qr
                      }
                      size={200}
                      level="M"
                      marginSize={2}
                    />
                  </div>

                  <div style={{ flex: 1, minWidth: 260 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        marginBottom: 6,
                      }}
                    >
                      <Sparkles size={18} color="#38bdf8" />
                      <h3
                        style={{
                          fontSize: 17,
                          fontWeight: 800,
                          margin: 0,
                          color: "#f8fafc",
                        }}
                      >
                        ¡Experiencia Lista para Celular!
                      </h3>
                    </div>

                    <p
                      style={{
                        margin: "0 0 10px",
                        fontSize: 13,
                        color: "#cbd5e1",
                        lineHeight: 1.5,
                      }}
                    >
                      Escaneá este código QR con la cámara de tu celular para abrir la experiencia en realidad aumentada al instante con videos, GIFs y efectos.
                    </p>

                    {savedExperienceId && (
                      <div
                        style={{
                          marginBottom: 10,
                          fontSize: 12,
                          fontWeight: 600,
                          color: "#34d399",
                          background: "rgba(16,185,129,0.12)",
                          border: "1px solid rgba(16,185,129,0.35)",
                          padding: "5px 10px",
                          borderRadius: 8,
                          width: "fit-content",
                        }}
                      >
                        ✅ Guardado en la nube: {savedItemsCount} capa(s) + {activeEffects.length} efecto(s)
                      </div>
                    )}

                    {/* Selector de dominio para el QR */}
                    {savedExperienceId && (
                      <div
                        style={{
                          display: "flex",
                          gap: 6,
                          marginBottom: 12,
                          background: "#0f172a",
                          padding: 4,
                          borderRadius: 8,
                          border: "1px solid #1e293b",
                          width: "fit-content",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setQrSource("current")}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 6,
                            border: 0,
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: "pointer",
                            background:
                              qrSource === "current"
                                ? "linear-gradient(135deg, #6366f1, #38bdf8)"
                                : "transparent",
                            color: qrSource === "current" ? "#fff" : "#94a3b8",
                          }}
                        >
                          🌐 Enlace Actual (Túnel)
                        </button>
                        <button
                          type="button"
                          onClick={() => setQrSource("ghpages")}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 6,
                            border: 0,
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: "pointer",
                            background:
                              qrSource === "ghpages"
                                ? "linear-gradient(135deg, #6366f1, #38bdf8)"
                                : "transparent",
                            color: qrSource === "ghpages" ? "#fff" : "#94a3b8",
                          }}
                        >
                          🚀 GitHub Pages Oficial
                        </button>
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => {
                          const activeUrl =
                            qrSource === "ghpages" && savedExperienceId
                              ? `https://thomascons-boop.github.io/red-de-museos-ra/?ar=true&id=${savedExperienceId}`
                              : qr;
                          navigator.clipboard.writeText(activeUrl);
                          setCopiedLink(true);
                          setTimeout(() => setCopiedLink(false), 2000);
                        }}
                        style={{
                          padding: "8px 14px",
                          borderRadius: 8,
                          background: "#1e293b",
                          border: "1px solid #334155",
                          color: "#fff",
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        {copiedLink ? (
                          <Check size={14} color="#10b981" />
                        ) : (
                          <Copy size={14} />
                        )}
                        <span>{copiedLink ? "¡Copiado!" : "Copiar Enlace"}</span>
                      </button>

                      <a
                        href={
                          qrSource === "ghpages" && savedExperienceId
                            ? `https://thomascons-boop.github.io/red-de-museos-ra/?ar=true&id=${savedExperienceId}`
                            : qr
                        }
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          padding: "8px 14px",
                          borderRadius: 8,
                          background:
                            "linear-gradient(135deg, #6366f1, #38bdf8)",
                          color: "#fff",
                          fontSize: 12,
                          fontWeight: 600,
                          textDecoration: "none",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <ExternalLink size={14} />
                        <span>Abrir AR acá</span>
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            )}

          </div>

        </div>

      </div>
    </div>
  );
}
