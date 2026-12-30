// Where the camera stands to look at one work closely: square to the wall, at
// the work's centre height, far enough back that frame and label fit the screen
// with a margin. On an upright screen the label beside it would push the work
// small and the label unreadable, so the view frames the work alone and the
// visitor slides across to the label.

import { FOCUS_MARGIN, LABEL_WIDTH, EYE_HEIGHT } from "../constants.js";

const MIN_DISTANCE = 0.35;
const LABEL_IN_VIEW_FROM_ASPECT = 1; // screens at least as wide as tall frame work and label together
const STANDING_FARTHEST = 2.5;
const STANDING_NEAREST = 0.8;
const STANDING_STEP = 0.1;

// The rotation about the vertical axis that faces along a wall's normal.
export function yawFacing(normal) {
  return Math.atan2(normal.x, normal.z);
}

// How far right of the work's centre its label ends. A label usually sits
// beside its work, but a set stacks its labels after the last work.
export function labelReach(artwork) {
  const { centre, right, label } = artwork;
  return (label.x - centre.x) * right.x + (label.z - centre.z) * right.z + (LABEL_WIDTH * label.scale) / 2;
}

// How far from the wall something of this height and width fits the screen with
// a margin.
export function viewingDistance(height, width, verticalFov, aspect) {
  const halfView = Math.tan(verticalFov / 2);
  return FOCUS_MARGIN * Math.max(height / (2 * halfView), width / (2 * halfView * aspect));
}

export function focusPose(artwork, verticalFov, aspect) {
  const { frame, centre, normal, right } = artwork;
  const leftEdge = -artwork.width / 2;
  const rightEdge = aspect >= LABEL_IN_VIEW_FROM_ASPECT ? labelReach(artwork) : artwork.width / 2;
  const sideways = (leftEdge + rightEdge) / 2;
  const distance = Math.max(
    MIN_DISTANCE,
    viewingDistance(frame.outerHeight, rightEdge - leftEdge, verticalFov, aspect),
  ) + frame.depth;
  return {
    x: centre.x + right.x * sideways + normal.x * distance,
    z: centre.z + right.z * sideways + normal.z * distance,
    y: centre.y,
    yaw: yawFacing(normal),
    pitch: 0,
  };
}

// Where a visitor stands to see a work from a comfortable distance: where
// they step back to after looking closely.
export function standingPose(artwork, isWalkableAt) {
  const { centre, normal } = artwork;
  for (let distance = STANDING_FARTHEST; distance > STANDING_NEAREST; distance -= STANDING_STEP) {
    const x = centre.x + normal.x * distance;
    const z = centre.z + normal.z * distance;
    if (isWalkableAt(x, z)) return { x, z, y: EYE_HEIGHT, yaw: yawFacing(normal), pitch: 0 };
  }
  throw new Error(`No floor in front of "${artwork.slug}"`);
}
