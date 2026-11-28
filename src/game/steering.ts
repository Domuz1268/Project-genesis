export interface SteerInput {
  cameraYaw: number;
  cameraPitch: number;
  moveForward: number;
  moveRight: number;
  moveUp: number;
  isUnderWater: boolean;
}

export interface SteerVector {
  x: number;
  y: number;
  z: number;
  horizLen: number;
}

/**
 * Pure camera-basis steering vector (zero feedback loop with playerYaw).
 * Underwater, pressing W/S naturally climbs or dives along the camera's pitch.
 */
export function computeCameraSteerVector(input: SteerInput): SteerVector {
  const fX = -Math.sin(input.cameraYaw);
  const fZ = -Math.cos(input.cameraYaw);
  const rX = Math.cos(input.cameraYaw);
  const rZ = -Math.sin(input.cameraYaw);

  const dirX = fX * input.moveForward + rX * input.moveRight;
  const dirZ = fZ * input.moveForward + rZ * input.moveRight;
  const pitchSwimY = input.isUnderWater ? -Math.sin(input.cameraPitch) * input.moveForward * 0.85 : 0;
  const dirY = input.isUnderWater ? pitchSwimY + input.moveUp * 0.95 : 0;

  const len = Math.hypot(dirX, dirY, dirZ);
  if (len <= 0.0001) {
    return { x: 0, y: 0, z: 0, horizLen: 0 };
  }
  return {
    x: dirX / len,
    y: dirY / len,
    z: dirZ / len,
    horizLen: Math.hypot(dirX, dirZ),
  };
}

export function normalizeAngleDiff(targetYaw: number, currentYaw: number): number {
  let diff = targetYaw - currentYaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

const COMPASS_LABELS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function computeIslandCompass(x: number, z: number): { label: string; distanceMeters: number } {
  const dx = -x;
  const dz = -z;
  const distanceMeters = Math.max(0, Math.round(Math.hypot(dx, dz) - 124));
  if (distanceMeters <= 0) {
    return { label: 'On Island', distanceMeters: 0 };
  }
  const rad = Math.atan2(dx, -dz);
  const idx = (Math.round(rad / (Math.PI / 4)) + 8) % 8;
  return { label: COMPASS_LABELS[idx], distanceMeters };
}
