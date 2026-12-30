// What the camera sees: the work or floor under a tap, and whether a point on a
// wall is in plain sight.

import { Mesh, PlaneGeometry, Raycaster, Vector2, Vector3 } from "../vendor/three/three.module.js";
import { yawFacing } from "../plan/focus-pose.js";

const SIGHT_TOLERANCE = 0.05; // a painting's own wall and frame never hide it

// What a tap on a work lands on: its whole frame, mat included, not only the
// painted surface. Never added to the scene, so never drawn.
function tapTarget(artwork) {
  const { centre, normal, frame, width } = artwork;
  const target = new Mesh(new PlaneGeometry(width, frame.outerHeight));
  target.position.set(centre.x + normal.x * frame.depth, centre.y, centre.z + normal.z * frame.depth);
  target.rotation.y = yawFacing(normal);
  target.updateMatrixWorld();
  target.userData.artwork = artwork;
  return target;
}

export function createSight({ canvas, camera, building, artworks }) {
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const sightLine = new Vector3();
  const tapTargets = artworks.map(tapTarget);
  const blockers = building.group.children.filter((mesh) => !building.floors.includes(mesh));

  function pick(clientX, clientY) {
    const bounds = canvas.getBoundingClientRect();
    pointer.set(((clientX - bounds.left) / bounds.width) * 2 - 1, -((clientY - bounds.top) / bounds.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const [hit] = raycaster.intersectObjects([...tapTargets, ...building.floors, ...blockers], false);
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
