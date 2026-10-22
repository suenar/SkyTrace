import type { OrthographicCamera } from 'three';

export function updateFlatCamera(
  camera: OrthographicCamera,
  view: { width: number; height: number; scale: number; longitude: number; panY: number },
) {
  const { width, height, scale, longitude, panY } = view;
  camera.left = -width / (2 * scale);
  camera.right = width / (2 * scale);
  camera.top = height / (2 * scale);
  camera.bottom = -height / (2 * scale);
  // Positive screen pan moves geography down: the north-up camera must move north, too.
  camera.position.set((longitude * Math.PI) / 180, panY / scale, 10);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
