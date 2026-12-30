// The 3D gallery: reads the page's painting data, hangs the building, and runs
// a loop that only draws when something changed.

import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, MathUtils,
} from "./vendor/three/three.module.js";
import { layoutGallery } from "./plan/layout.js";
import { createMaterials } from "./scene/materials.js";
import { buildBuilding } from "./scene/building.js";
import { buildFrames, buildPaintings } from "./scene/artworks.js";
import { createWallLabels } from "./scene/wall-labels.js";
import { createHint } from "./runtime/hint.js";
import { createSight } from "./runtime/sight.js";
import { createNavigation } from "./runtime/navigation.js";
import { createTextureTiers } from "./runtime/textures.js";
import { createDebugOverlay } from "./runtime/debug.js";
import { createRouter } from "./runtime/router.js";
import { createZoomGestures } from "./runtime/zoom.js";
import {
  MAX_PIXEL_RATIO, MAX_TOUCH_PIXEL_RATIO, MAX_ANISOTROPY, LOD_INTERVAL_MS,
  DEFAULT_VERTICAL_FOV_DEGREES, MIN_HORIZONTAL_FOV_DEGREES, MAX_VERTICAL_FOV_DEGREES, MAX_ZOOM,
} from "./constants.js";

const BACKGROUND = "#DCE4E9"; // behind the sky dome, only ever glimpsed past its edge
const NEAR_PLANE = 0.1; // the closest view stands 0.35 m back; a nearer plane only costs depth precision
const FAR_PLANE = 120;
const MAX_FRAME_SECONDS = 0.1; // after a stall (tab switch, GC), resume instead of leaping

// The page's loader stays up until this (see site.js): the paintings in the
// first view have arrived, or the gallery gave up on 3D.
const announceReady = () => document.dispatchEvent(new Event("page-ready"));

function reportError(detail) {
  console.error(`[gallery] ${detail}`);
  if (typeof umami !== "undefined") umami.track("gallery_error", { kind: detail.split(" ")[0] });
}

function verticalFovFor(aspect) {
  const minimumHorizontal = MathUtils.degToRad(MIN_HORIZONTAL_FOV_DEGREES);
  const needed = MathUtils.radToDeg(2 * Math.atan(Math.tan(minimumHorizontal / 2) / aspect));
  return Math.min(MAX_VERTICAL_FOV_DEGREES, Math.max(DEFAULT_VERTICAL_FOV_DEGREES, needed));
}

function start() {
  const canvas = document.getElementById("gallery-canvas");
  const data = JSON.parse(document.getElementById("gallery-data").textContent);
  const { building: plan, artworks } = layoutGallery(data);

  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  document.documentElement.classList.add("gallery-is-3d");
  const isTouch = window.matchMedia("(pointer: coarse)").matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? MAX_TOUCH_PIXEL_RATIO : MAX_PIXEL_RATIO));
  const anisotropy = Math.min(MAX_ANISOTROPY, renderer.capabilities.getMaxAnisotropy());

  const scene = new Scene();
  scene.background = new Color(BACKGROUND);
  const camera = new PerspectiveCamera(DEFAULT_VERTICAL_FOV_DEGREES, 1, NEAR_PLANE, FAR_PLANE);
  const materials = createMaterials(anisotropy);

  const building = buildBuilding(plan, materials, anisotropy);
  const paintings = buildPaintings(artworks);
  const labels = createWallLabels(artworks);
  scene.add(building.group, paintings.group, buildFrames(artworks, materials), ...labels.meshes);

  let needsRender = true;
  const requestRender = () => { needsRender = true; };

  const hint = createHint(canvas, isTouch);
  const { pick, isInSight } = createSight({ canvas, camera, building, paintingMeshes: paintings.meshes });

  // Zoom narrows the lens; the texture tiers see the narrower lens as a closer
  // painting and sharpen it.
  let baseFov = DEFAULT_VERTICAL_FOV_DEGREES;
  let zoomLevel = 1;
  let focalPx = 1;
  function updateLens() {
    const halfBase = MathUtils.degToRad(baseFov) / 2;
    camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.tan(halfBase) / zoomLevel));
    camera.updateProjectionMatrix();
    focalPx = (canvas.clientHeight * renderer.getPixelRatio()) / (2 * Math.tan(MathUtils.degToRad(camera.fov) / 2));
    requestRender();
  }
  function setZoom(level) {
    zoomLevel = MathUtils.clamp(level, 1, MAX_ZOOM);
    updateLens();
  }
  const gestures = createZoomGestures(canvas, (scale) => setZoom(zoomLevel * scale));
  const zoom = { level: () => zoomLevel, reset: () => setZoom(1), isPinching: gestures.isPinching };

  const navigation = createNavigation({
    canvas, camera, plan, pick, zoom,
    onFocusChange: (artwork) => {
      hint.focusChanged(artwork);
      requestRender();
      router.focusChanged(artwork);
    },
  });
  const textures = createTextureTiers({
    renderer, paintingMeshes: paintings.meshes, anisotropy, isInSight, onError: reportError,
    onFirstView: announceReady,
  });

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    baseFov = verticalFovFor(camera.aspect);
    updateLens();
    navigation.refit();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const router = createRouter({ artworks, navigation });
  router.arrive();

  const debug = new URLSearchParams(location.search).has("debug")
    && createDebugOverlay({ renderer, residentBytes: textures.residentBytes });

  // Phones drop the 3D context under memory pressure; offer a clean restart.
  const reload = document.getElementById("gallery-reload");
  reload.addEventListener("click", () => location.reload());
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    reload.hidden = false;
    reportError("context-lost");
  });

  let previous = performance.now();
  let lastLod = -Infinity;
  function frame(now) {
    const seconds = Math.min(MAX_FRAME_SECONDS, (now - previous) / 1000);
    previous = now;
    const moved = navigation.update(seconds);
    const isLodTick = now - lastLod > LOD_INTERVAL_MS;
    if (moved) requestRender();
    if (isLodTick) {
      lastLod = now;
      textures.update(camera, focalPx, navigation.focusedSlug());
    }
    if ((moved || isLodTick) && labels.update(camera.position, zoomLevel)) requestRender();
    if (textures.applyOne()) requestRender();
    if (needsRender) {
      needsRender = false;
      renderer.render(scene, camera);
      if (debug) debug.frameRendered(now);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// Without WebGL2 (or on any failure starting it) the page stays the plain list.
try {
  start();
} catch (error) {
  document.documentElement.classList.remove("gallery-is-3d");
  document.getElementById("gallery-hint").hidden = true;
  reportError(`start ${error.message}`);
  announceReady();
}
