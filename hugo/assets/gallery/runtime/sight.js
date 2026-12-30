// What the camera sees: the painting or floor under a tap, and whether a point
// on a wall is in plain sight.

import { Raycaster, Vector2, Vector3 } from "../vendor/three/three.module.js";

const SIGHT_TOLERANCE = 0.05; // a painting's own wall and frame never hide it

export function createSight({ canvas, camera, building, paintingMeshes }) {
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const sightLine = new Vector3();
  const blockers = building.group.children.filter((mesh) => !building.floors.includes(mesh));

  function pick(clientX, clientY) {
    const bounds = canvas.getBoundingClientRect();
    pointer.set(((clientX - bounds.left) / bounds.width) * 2 - 1, -((clientY - bounds.top) / bounds.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const [hit] = raycaster.intersectObjects([...paintingMeshes, ...building.floors, ...blockers], false);
    if (!hit) return null;
    if (hit.object.userData.artwork) return { kind: "painting", artwork: hit.object.userData.artwork };
    if (building.floors.includes(hit.object)) return { kind: "floor", point: { x: hit.point.x, z: hit.point.z } };
    return null;
  }

  // Not hidden behind another wall from where the camera stands.
  function isInSight(point) {
    sightLine.subVectors(point, camera.position);
    const distance = sightLine.length();
    raycaster.set(camera.position, sightLine.normalize());
    raycaster.far = distance - SIGHT_TOLERANCE;
    const isHidden = raycaster.intersectObjects(blockers, false).length > 0;
    raycaster.far = Infinity;
    return !isHidden;
  }

  return { pick, isInSight };
}
