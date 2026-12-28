// Every gameplay number. The debug panel edits this object live.
// Units: meters, kilograms, seconds, N*s. Angles are degrees.

export const TICK = 1 / 60;

export const TUNING = {
  world: {
    gravity: 15.24,
  },

  grab: {
    traceRange: 25.4,
    grabRange: 6.35,
    boxHalfExtent: 0.1,
    coneDot: 0.97,
    maxMass: 250,
    pullImpulse: 101.6,
    pullInterval: 0.1,
    pullFullMass: 50,
    pullMassBias: 0.5,
    releaseMaxSpeed: 7.24,
    releaseMaxSpin: 720,
  },

  hold: {
    maxSpeed: 25.4,
    maxSpin: 3600,
    mass: 1,
    angularDamping: 10,
    baseDistance: 0.61,
    radiusBase: 0.575,
    blockedScale: 0.5,
    maxPitch: 75,
    contactFactorMin: 0.1,
    contactFactorRate: 2,
    dropGrace: 1,
    dropError: 0.3,
    errorSmoothing: 0.2,
    // Not in the brief. These two stop a pressed prop from rocking against a wall.
    pressSpeed: 4,
    scrapeTime: 0.25,
  },

  launch: {
    speedLight: 38.1,
    speedHeavy: 17.8,
    massLight: 100,
    massHeavy: 600,
    maxSpin: 600,
  },

  punt: {
    range: 6.35,
    boxHalfExtent: 0.2,
    centerImpulse: 381,
    pointImpulsePerKg: 15.24,
    pointMaxMass: 250,
    downwardScale: -0.65,
  },

  feedback: {
    cooldown: 0.5,
    viewKick: 6,
    flashTime: 0.1,
    flashOpacity: 0.16,
  },

  props: {
    // Without a cap a 2 kg can would leave a punt at 205 m/s.
    maxSpeed: 50.8,
    // CCD stays on until a thrown prop has slowed down.
    ccdOffSpeed: 5,
  },

  player: {
    mass: 85,
    halfWidth: 0.4,
    height: 1.83,
    eye: 1.63,
    crouchHeight: 0.92,
    crouchEye: 0.72,
    crouchTime: 0.18,
    walkSpeed: 4.83,
    sprintSpeed: 8.13,
    carrySpeedHeavy: 3.81,
    carryMassHeavy: 250,
    crouchSpeedScale: 0.34,
    jumpVelocity: 4.06,
    groundAccel: 10,
    airAccel: 10,
    airSpeedCap: 0.76,
    friction: 4,
    stopSpeed: 2.54,
    stepHeight: 0.46,
    minGroundNormal: 0.7,
    pushForce: 1400,
    blockStepMass: 35,
  },
};

export type Tuning = typeof TUNING;
