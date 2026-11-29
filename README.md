# 🏛️ Red de Museos RA — WebAR Studio

Estudio de Realidad Aumentada web (WebAR) de alto rendimiento para museos, exhibiciones interactivas y patrimonio cultural. Permite vincular y superponer múltiples contenidos multimedia y efectos mágicos tridimensionales sobre cualquier marcador visual físico (cuadros, fichas, tarjetas, pedestales o impresiones).

---

## ✨ Características Principales

- **🎯 Reconocimiento 6-DOF de Marcador de Imagen (MindAR + A-Frame):**
  - Compilador integrado en el navegador para transformar imágenes (`.jpg`, `.png`, `.webp`) a formato `.mind` al instante.
  - Anclaje estable y fluido sin necesidad de instalar apps nativas.
- **🎬 Soporte Multi-Archivo Simultáneo:**
  - **GIFs Animados:** Decodificación nativa con transparencia alfa y **regulador de velocidad de reproducción (0.2x a 3.0x)**.
  - **Videos:** Soporte para fondos transparentes mediante **Chroma Key** (pantalla verde o cualquier color personalizable).
  - **Modelos 3D (`.glb`, `.gltf`):** Centrado y normalización de escalas con iluminación PBR.
  - **Imágenes (`.png`, `.jpg`, `.webp`):** Soporte de capas superpuestas.
- **⚡ Sistema de Animaciones Mágicas:**
  - ⚡ Rayos de Plasma y Arcos Tesla.
  - ⚛️ Átomos Cuánticos y Partículas en Colisión.
  - 🌀 Vórtice Sagrado y Runas Mágicas.
  - 🌟 Chispas y Polvo de Estrellas.
  - Controles 3D independientes: Posición X/Y/Z, escala, color neón, brillo y velocidad.
- **👁️ Visor 3D Interactivo en Tiempo Real:**
  - Previsualización 60 FPS con Three.js y OrbitControls para ajustar posiciones con respuesta inmediata y sin lag.
- **📲 Generación de Experiencias y Código QR:**
  - Almacenamiento en la nube (Supabase) con serialización de capas y parámetros para acceso instantáneo desde celulares.

---

## 🚀 Instalación y Desarrollo Local

```bash
# Instalar dependencias
npm install

# Iniciar servidor de desarrollo
npm run dev

# Compilar para producción
npm run build
```

---

## 📄 Licencia

MIT License.
