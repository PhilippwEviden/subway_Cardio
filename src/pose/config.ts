// All thresholds and times for the body control in one place. Distances are in shoulder widths (sw),
// times in seconds. See docs/gesten.md for the reasoning and the change log.
/// <reference types="vite/client" />

export const POSE = {
  model: 'mediapipe/pose_landmarker_lite.task',
  wasm: 'mediapipe/wasm',
  camera: { width: 640, height: 480, fps: 30 },
  /** run pose detection on every n-th camera frame only (2 → 15 per second at 30 fps); it runs in a worker */
  detectEvery: 2,

  smoothing: { minCutoff: 2, beta: 0.05, dCutoff: 1.0 },

  calibration: {
    duration: 3,
    /** max hip movement while standing still, in sw */
    maxMotion: 0.12,
  }, 

  lane: {
    /** the camera picture is split in thirds; to leave a third the hip must be this far past its border (share of picture width) */
    margin: 0.03,
  },

  jog: {
    /** a wrist turn counts once it moved this far from the last turning point (relative to the shoulder) */
    amplitude: 0.3,
    /** turns per second needed on each arm */
    minRate: 1.5,
    /** window over which the rate is measured */
    window: 1.2,
    /** "jogging" ends when an arm has not turned for this long */
    maxGap: 0.7,
    /** both wrists must move against each other: correlation of their heights below this */
    maxCorrelation: 0.3,
  },

  /** Hip height measured at calibration is the base line. Hip higher than base − margin → jump, lower than base + margin → roll.
   *  Margins in shoulder widths, so the distance to the camera does not matter. */
  jump: {
    /** margin above the base line */
    rise: 0.25,
    /** after a jump nothing fires for this long */
    lock: 0.3,
  },

  crouch: {
    /** margin below the base line (deep enough that dipping down to take off for a jump does not count) */
    drop: 0.6,
    lock: 0.3,
  },

  /** shoulder width follows slow changes (stepping closer to the camera); the hip base line stays as calibrated */
  baseline: { tau: 3 },

  guard: {
    countdown: 3,
    /** after the start and after a resume the runner gets this long to start jogging */
    startGrace: 2,
    /** "Joggen!" shows only after not jogging for this long */
    warnDelay: 1,
    /** after a jump or squat no warning for this long (arms stop while jumping or squatting) */
    afterMove: 2,
    /** while the hip is this far above or below its base height (in sw), a jump or squat is going on */
    holdRise: 0.15,
  },

  tracking: {
    minVisibility: 0.5,
    lostAfter: 0.5,
    /** visible again for this long → resume */
    backAfter: 1,
  },

  /** on the result screen: jog this long to start the next round */
  restartJog: 1.5,
  /** on the result screen: nothing restarts before this many seconds after the crash */
  overDelay: 3,
} as const;

/** Logging configuration. Enable with VITE_LOGGING=true in .env */
export const LOGGING = {
  enabled: import.meta.env.VITE_LOGGING === 'true',
} as const;
