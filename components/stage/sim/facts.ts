/**
 * The numbers of the driving simulator, in metres, kilograms, seconds and radians.
 * Robot: Complete Robot #2, measured in the CAD of 2026-12-21. Field: FIRST's field CAD v26-27.2 and the Competition
 * Manual. Driving: the robot's TELEOP code. "Assumed" marks what nobody has measured yet.
 *
 * Field: x away from the red wall, y toward the far wall, z up, 0 in the middle of the tiles.
 * Robot: r to the right, f toward the intake, 0 on the turret's axis. Heading 0 faces +y, counter-clockwise.
 */
import { box, hull, type Poly } from "./solid.ts";

export const DEG = Math.PI / 180;
export const G = 9.81;

/* ---------------------------------------------------------------- the robot */

export const BODY: Poly = [
  [-0.1664, -0.2144],
  [0.1664, -0.2144],
  [0.17, -0.0157],
  [0.17, 0.1553],
  [0.1664, 0.2334],
  [-0.1664, 0.2334],
  [-0.17, 0.1553],
  [-0.17, -0.0157],
];
export const BODY_Z = [0.01, 0.193] as const;
/** the shooter on the turret, looking along +f at yaw 0 */
export const HEAD: Poly = [
  [-0.066, -0.1237],
  [0.066, -0.1237],
  [0.1224, -0.068],
  [0.1224, 0.1345],
  [0.06, 0.1789],
  [-0.06, 0.1789],
  [-0.1224, 0.1345],
  [-0.1224, -0.068],
];
export const HEAD_Z = [0.171, 0.345] as const;
export const FRONT = 0.2334;
export const RAMP_LEFT = -0.1424;
export const RAMP_RIGHT = 0.1522;

export const MASS = 16.04;
export const INERTIA = 0.264;

/** ramp angle in degrees: how far ahead it reaches, its underside, its top, the lowest point of its arms (mm) */
const RAMP: [number, number, number, number, number][] = [
  [0, 350.6, 10, 27, 0.4],
  [5, 360.4, 19.1, 42.6, 15.9],
  [10, 368.8, 29.1, 58.8, 27.7],
  [15, 375.7, 39.8, 75.6, 39.8],
  [20, 381.1, 51.3, 92.9, 52.5],
  [25, 385.7, 63.3, 110.4, 65.8],
  [30, 388.7, 75.8, 128.2, 79.6],
  [35, 390.1, 88.8, 146, 93.8],
  [40, 389.8, 102.1, 163.6, 108.1],
  [45, 387.9, 115.6, 181.1, 116.3],
  [50, 384.3, 129.3, 198.2, 116.3],
  [55, 379.2, 142.9, 214.9, 116.3],
  [60, 372.5, 156.5, 230.9, 116.3],
  [65, 364.3, 169.9, 246.2, 116.3],
  [70, 354.7, 182.9, 260.6, 116.3],
  [75, 343.7, 195.6, 274.4, 116.3],
  [80, 331.3, 207.8, 288, 116.3],
  [85, 317.9, 219.4, 300.4, 116.3],
  [90, 303.3, 230.4, 311.6, 116.3],
  [95, 287.7, 240.6, 321.4, 116.3],
  [100, 275.9, 249.9, 329.7, 116.3],
  [105, 263.8, 258.4, 336.6, 116.3],
  [110, 252.4, 265.9, 342, 116.3],
  [115, 240.3, 272.3, 345.8, 116.3],
];

export type RampShape = { reach: number; under: number; top: number; low: number };
export function rampAt(degrees: number): RampShape {
  const k = Math.min(RAMP.length - 1.001, Math.max(0, degrees / 5));
  const a = RAMP[Math.floor(k)];
  const b = RAMP[Math.floor(k) + 1];
  const t = k - Math.floor(k);
  const at = (i: 1 | 2 | 3 | 4) => (a[i] + (b[i] - a[i]) * t) / 1000;
  return { reach: at(1), under: at(2), top: at(3), low: at(4) };
}

export const RAMP_DOWN = 0;
/** carried like this, the shooter's camera sees over it */
export const RAMP_UP = 85;
/** folded further, for a ball that lies against a wall */
export const RAMP_TUCKED = 113;
export const RAMP_RATE = 200; // degrees a second, assumed

/**
 * The turret's own angle is 0 when it shoots over the robot's rear. The code lets it turn 162 degrees either way from
 * there, so it never points within 18 degrees of the intake and never goes all the way round.
 */
export const TURRET_LIMIT = 162 * DEG;
export const TURRET_RATE = 5; // assumed
export const TURRET_PUSH = 60;

/** launch angle above level for the hood's angle, and back */
export const lift = (hood: number) => (66.4 + (hood - 10) * 0.8875) * DEG;
export const HOOD = [1, 24] as const;
export const EXIT = { out: 0.105, up: 0.355 };
export const BALL_SPEED = [4.3, 6.5] as const;

/** the way of a ball through the robot, from a FLOWER over the ramp and up to the gate: [f, height], from our pickup recordings */
export const LANE: [number, number][] = [
  [0.3205, 0.0356],
  [0.295, 0.051],
  [0.263, 0.046],
  [0.231, 0.044],
  [0.192, 0.042],
  [0.148, 0.049],
  [0.118, 0.05],
  [0.096, 0.061],
  [0.073, 0.075],
  [0.054, 0.09],
  [0.031, 0.117],
  [0.011, 0.142],
  [0, 0.168],
];
export const LANE_AT: number[] = [0];
for (let i = 1; i < LANE.length; i++)
  LANE_AT.push(LANE_AT[i - 1] + Math.hypot(LANE[i][0] - LANE[i - 1][0], LANE[i][1] - LANE[i - 1][1]));
export const LANE_END = LANE_AT[LANE_AT.length - 1];
/** where a ball from the floor joins it: at the front roller */
export const LANE_ROLLER = LANE_AT[3];
export const LANE_STEP = 0.0735;
export const LANE_SPEED = 0.8;
/** the volley: a ball every 0.058 s */
export const VOLLEY_SPEED = LANE_STEP / 0.058;
export const MOUTH = 0.148;
/** a ball on the floor touches the front roller here */
export const ROLLER = 0.229;
export const FULL = 4;

/* ------------------------------------------------- driving, as in the TELEOP code */

export const STICK = 0.8 * 2.0066; // m/s at full stick
export const TURN = 0.5 * (2.0066 / 0.2715); // rad/s at full stick: the code's rule with this robot's wheels
export const SLOW = 0.4;
export const DEADBAND = 0.05;
export const WHEEL_TOP = 2.0066;
export const LEVER = 0.2715;
export const TOP_FORWARD = 1.96;
export const TOP_SIDEWAYS = 1.32;
export const PULL = { forward: 3.2, back: 2.7, side: 2.4 };
export const TURN_PULL = 10.98;
export const HOLD = { gain: 3, most: 2 };
/** faster than this the robot holds its fire */
export const FIRE_SPEED = 1.143;
export const FIRE_TURN = 60 * DEG;

/* ---------------------------------------------------------------- the field */

export const WALL = 1.7927;
export const WALL_TOP = 0.2958;
export const HIVE_X = 0.3239;
export const PIVOT = 1.1163;

export type Block = { poly: Poly; z0: number; z1: number; kind: "wall" | "bar" | "flower" };
export const WALLS: Block[] = [
  box(-WALL - 1, -4, -WALL, 4),
  box(WALL, -4, WALL + 1, 4),
  box(-4, -WALL - 1, 4, -WALL),
  box(-4, WALL, 4, WALL + 1),
].map((poly) => ({ poly, z0: 0, z1: WALL_TOP, kind: "wall" }));

/** the HIVE's two foot bars */
export const BARS: Block[] = [box(-0.6283, -0.4946, -0.5778, 0.4946), box(0.5778, -0.4946, 0.6283, 0.4946)].map((poly) => ({
  poly,
  z0: 0,
  z1: 0.0546,
  kind: "bar",
}));

export const LEG_TOP = 0.777;
const legAt = (z: number) => [0.6085 - 0.2731 * z, 0.4775 - 0.4452 * z];
/** the four legs of the frame between two heights: they lean in */
export function legs(z0: number, z1: number): Poly[] {
  const top = Math.min(z1, LEG_TOP);
  const corners: [number, number][] = [];
  for (const z of [Math.max(0.0546, z0), top]) {
    const [x, y] = legAt(z);
    for (const a of [-0.0145, 0.0145]) for (const b of [-0.014, 0.014]) corners.push([x + a, y + b]);
  }
  const out: Poly[] = [];
  for (const sx of [1, -1]) for (const sy of [1, -1]) out.push(hull(corners.map(([x, y]) => [x * sx, y * sy] as const)));
  return out;
}

/** wx, wy: the way to the wall behind it */
export type Flower = { x: number; y: number; wx: number; wy: number; blocks: Block[]; solid: Poly };
export const FLOWERS: Flower[] = (
  [
    [-1.7282, -0.5942, -1, 0],
    [-0.5942, 1.7282, 0, 1],
    [0.5942, -1.7282, 0, -1],
    [1.7282, 0.5942, 1, 0],
  ] as const
).map(([x, y, wx, wy]) => {
  // t toward the wall, s along it; the plates have cut corners
  const at = (t0: number, s: number, t1: number, cut = 0): Poly =>
    hull(
      [-1, 1].flatMap((k) => [
        [x + wx * t0 + wy * k * (s - cut), y + wy * t0 + wx * k * (s - cut)] as const,
        [x + wx * (t0 + cut) + wy * k * s, y + wy * (t0 + cut) + wx * k * s] as const,
        [x + wx * t1 + wy * k * s, y + wy * t1 + wx * k * s] as const,
      ]),
    );
  return {
    x,
    y,
    wx,
    wy,
    solid: at(-0.064, 0.077, 0.07, 0.033),
    blocks: [
      { poly: at(-0.0625, 0.077, 0.063, 0.033), z0: 0, z1: 0.009, kind: "flower" },
      // the two supports, with the opening for the ramp in front of them
      { poly: at(0.0301, 0.0481, 0.07), z0: 0.009, z1: 0.099, kind: "flower" },
      { poly: at(-0.064, 0.077, 0.07, 0.033), z0: 0.099, z1: 0.575, kind: "flower" },
    ],
  };
});
export const FLOWER_TOP = 0.575;
export const FLOWER_STEP = 0.0734;
/** the turret's axis stands this far from the FLOWER when the ramp is all the way in */
export const DOCK = 0.3205;

/* a CELL, measured along the HIVE from the pivot (a) and up from its floor (b), when that HIVE is level */
export const CELL_A = [0.2394, 0.5444] as const;
export const CELL_B = -0.0374;
export const CELL_W = 0.2565;
export const CELL: Poly = [
  [-CELL_W, CELL_B],
  [CELL_W, CELL_B],
  [CELL_W, 0.163],
  [0, 0.3231],
  [-CELL_W, 0.163],
];
export const REST = 30 * DEG;
/** weight times distance from the pivot at which a HIVE goes over (kg m): fitted to counts in match videos */
export const TIP_AT = 0.045316;
export const TIP_WAIT = 0.9;
export const TIP_TIME = 1.6;

/** red's LOADING ZONE and GARDEN */
export const LOADING: Poly = box(-WALL, 0.6073, -1.5011, 1.1836);
/** a piece counts when any of it is over the tape */
export const GARDEN = { x: -1.2042, y: -1.7298 };

export const POLLEN = { r: 0.0356, m: 0.0249 };
export const NECTAR = { r: 0.046, m: 0.0413 };
