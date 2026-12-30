/** Pixels of the pixel art for each cell of the map. */
export const CELL = 16;

export interface Camera {
  /** The middle of the screen, in pixels of the art. */
  x: number;
  y: number;
  /** Pixels of the screen for each pixel of the art. */
  zoom: number;
}

export interface Size {
  width: number;
  height: number;
}

export const MAX_ZOOM = 8;

/** The map always fills the screen. */
export function minZoom(screen: Size, map: Size): number {
  return Math.max(screen.width / (map.width * CELL), screen.height / (map.height * CELL));
}

export function limitCamera(camera: Camera, screen: Size, map: Size): Camera {
  const zoom = Math.min(Math.max(camera.zoom, minZoom(screen, map)), MAX_ZOOM);
  const limit = (value: number, visible: number, total: number) =>
    Math.min(Math.max(value, visible / 2), total - visible / 2);
  return {
    x: limit(camera.x, screen.width / zoom, map.width * CELL),
    y: limit(camera.y, screen.height / zoom, map.height * CELL),
    zoom,
  };
}

/** Where a point of the screen is on the map, in pixels of the art. */
export function toMap(camera: Camera, screen: Size, x: number, y: number) {
  return {
    x: camera.x + (x - screen.width / 2) / camera.zoom,
    y: camera.y + (y - screen.height / 2) / camera.zoom,
  };
}

/** Zooms so that what is under a point of the screen stays there. */
export function zoomAt(camera: Camera, screen: Size, x: number, y: number, zoom: number): Camera {
  const point = toMap(camera, screen, x, y);
  return {
    x: point.x - (x - screen.width / 2) / zoom,
    y: point.y - (y - screen.height / 2) / zoom,
    zoom,
  };
}

/** Pixel art is sharpest when each of its pixels is a whole number of pixels of the device. */
export function snapZoom(zoom: number, ratio: number): number {
  return Math.max(1, Math.round(zoom * ratio)) / ratio;
}

/** The next larger or smaller zoom out of a few sharp ones. The smallest one shows the most. */
export function nextZoom(zoom: number, direction: 1 | -1, smallest: number, ratio: number): number {
  const steps = [smallest, ...[1, 2, 3, 4, 6, MAX_ZOOM].map((step) => snapZoom(step, ratio))]
    .filter((step) => step >= smallest && step <= MAX_ZOOM)
    .sort((a, b) => a - b);
  // Nearly the same does not count as another step.
  if (direction > 0) return steps.find((step) => step > zoom * 1.05) ?? zoom;
  return steps.findLast((step) => step < zoom / 1.05) ?? zoom;
}
