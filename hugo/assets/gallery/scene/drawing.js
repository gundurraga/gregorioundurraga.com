// The tools every drawn texture shares: a seeded random, a canvas, grain, the
// skin of concrete, and the texture that repeats a drawing.

import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "../vendor/three/three.module.js";

// Seeded, so the building looks the same on every visit.
export function random(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvas(width, height = width) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  return { element, context: element.getContext("2d") };
}

// Fine grain laid over a texture: one small tile of random light and dark
// pixels, repeated. Grain this fine shows no repeat, and drawing a tile costs a
// fraction of touching every pixel of the texture.
const GRAIN_TILE = 256;

export function speckle(context, size, next, amount) {
  const tile = canvas(GRAIN_TILE);
  const pixels = tile.context.createImageData(GRAIN_TILE, GRAIN_TILE);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const offset = (next() - 0.5) * amount;
    const level = offset > 0 ? 255 : 0;
    pixels.data[index] = level;
    pixels.data[index + 1] = level;
    pixels.data[index + 2] = level;
    pixels.data[index + 3] = Math.abs(offset) * 2;
  }
  tile.context.putImageData(pixels, 0, 0);
  context.fillStyle = context.createPattern(tile.element, "repeat");
  context.fillRect(0, 0, size[0], size[1]);
}

// The skin of poured concrete: a fine sand grain, and here and there a small
// blowhole where an air bubble met the formwork, shadowed above and lit below.
// Kept at the edge of notice. size in pixels; strength scales it (1 for a
// wall; less on a floor, where any dot seen from afar reads as carpet).
const BLOWHOLES_PER_SQUARE_METRE = 12;

export function concreteSkin(context, size, next, pixelsPerMetre, strength) {
  speckle(context, size, next, 40 * strength);
  const holes = Math.round((size[0] * size[1] / pixelsPerMetre ** 2) * BLOWHOLES_PER_SQUARE_METRE * strength);
  for (let hole = 0; hole < holes; hole += 1) {
    const x = next() * size[0];
    const y = next() * size[1];
    const radius = (0.002 + next() * 0.004) * pixelsPerMetre;
    // Drawn again a texture over where it crosses an edge, so the tiling never seams.
    for (const [shiftX, shiftY] of [[0, 0], [-size[0], 0], [0, -size[1]], [-size[0], -size[1]]]) {
      context.fillStyle = `rgba(96, 92, 86, ${0.3 * strength})`;
      context.beginPath();
      context.arc(x + shiftX, y + shiftY, radius, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = `rgba(250, 248, 242, ${0.25 * strength})`;
      context.fillRect(x + shiftX - radius, y + shiftY + radius * 0.6, radius * 2, 0.8);
    }
  }
}

// metres: what one repeat of the image covers, one number or [across, along].
export function tiledTexture(image, metres, anisotropy) {
  const [across, along] = Array.isArray(metres) ? metres : [metres, metres];
  const texture = new CanvasTexture(image);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(1 / across, 1 / along);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  // Once on the GPU the drawing canvas is dead weight; a lost context reloads the page anyway.
  texture.onUpdate = () => {
    image.width = 0;
    image.height = 0;
  };
  return texture;
}
