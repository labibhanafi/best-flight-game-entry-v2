// Ember Isles — flight model + autopilot. One clear job: how the mail plane moves,
// stalls, lands and crashes. Pure functions over plain state — no DOM, no three.js —
// so Node can fly whole missions headlessly and prove the autopilot wins them all.
// Units: metres, seconds, m/s. Heading radians, 0 = north (-z), PI/2 = east (+x).

import {
  STALL_SPEED, MAX_SPEED, CRUISE_SPEED, APPROACH_SPEED,
  FUEL_BURN_FULL, RUNWAYS, runwayGroundHeight, terrainHeight, overRunway, runwayAlong, runwayAcross,
} from './config.js';

export const GEAR_HEIGHT = 1.6;
const GRAVITY_SINK = 9;

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Wrap an angle to [-PI, PI]. */
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Fresh flight state at the spawn point. */
export function newFlight(spawn) {
  return {
    x: spawn.x, y: spawn.y, z: spawn.z,
    heading: spawn.heading, pitch: 0, roll: 0,
    speed: spawn.speed, throttle: 0.55,
    fuel: 100, damage: 0,
    onGround: false, airborne: true, landed: false, crashed: false,
    crashReason: '', vspeed: 0, touchdownVspeed: 0,
    distanceFlown: 0, timeInAir: 0,
  };
}

/**
 * Advance the plane one physics step.
 * input: { pitch: -1..1 (positive = pull up), roll: -1..1, throttle: 0..1 }
 * wind: { x, z } metres-per-second gust vector (already includes base wind).
 * Returns an event string: '' | 'touched' | 'stopped' | 'tookoff' | 'crashed'.
 */
export function stepFlight(f, input, dt, wind) {
  if (f.crashed || f.landed) return '';
  const groundY = runwayGroundHeight(f.x, f.z);

  // Fuel: empty tank means the engine is out; the plane glides.
  if (f.fuel > 0) {
    f.fuel = Math.max(0, f.fuel - input.throttle * FUEL_BURN_FULL * dt);
  }
  const throttle = f.fuel > 0 ? input.throttle : 0;
  f.throttle = throttle;

  if (f.onGround) {
    // Rolling on the strip: throttle accelerates, drag and brakes slow her down.
    const target = throttle * MAX_SPEED;
    f.speed += clamp(target - f.speed, -26 * dt, 14 * dt);
    if (throttle < 0.08) f.speed = Math.max(0, f.speed - 9 * dt);
    f.heading -= clamp(input.roll, -1, 1) * 0.12 * dt * Math.min(1, f.speed / 20);
    f.roll += (clamp(input.roll, -1, 1) * 0.25 - f.roll) * Math.min(1, 4 * dt);
    f.pitch += (0 - f.pitch) * Math.min(1, 4 * dt);
    const move = f.speed * dt;
    f.x += Math.sin(f.heading) * move;
    f.z += -Math.cos(f.heading) * move;
    f.y = groundY + GEAR_HEIGHT;
    f.vspeed = 0;
    f.distanceFlown += move;
    if (throttle > 0.85 && f.speed > 34) {
      f.onGround = false;
      f.airborne = true;
      f.pitch = 0.22;
      return 'tookoff';
    }
    // Stopped only when she has actually rolled to rest AND is not trying to
    // take off again: with full throttle the speed climbs 0.23 a step, so a
    // bare speed check re-fires every step and freezes the plane on the strip
    // (landed short-circuits the whole step) before it can ever spool up.
    if (f.speed < 2.5 && throttle < 0.5) {
      f.landed = true;
      return 'stopped';
    }
    return '';
  }

  // Airborne: speed chases the throttle, pitch steers the flight path.
  const targetSpeed = throttle * MAX_SPEED;
  f.speed += clamp(targetSpeed - f.speed, -10 * dt, 12 * dt);
  if (f.speed < 4) f.speed = 4;

  const targetRoll = clamp(input.roll, -1, 1) * 0.95;
  f.roll += (targetRoll - f.roll) * Math.min(1, 3.5 * dt);
  const targetPitch = clamp(input.pitch, -1, 1) * 0.42;
  f.pitch += (targetPitch - f.pitch) * Math.min(1, 2.8 * dt);

  // Bank turns the nose; faster flight turns gentler.
  const turnAuthority = clamp(55 / Math.max(30, f.speed), 0.55, 1.4);
  f.heading = wrapAngle(f.heading - f.roll * 0.85 * turnAuthority * dt);

  let vspeed = f.speed * Math.sin(f.pitch);
  // Stall: too slow and the wing quits — she sinks and the nose drops.
  if (f.speed < STALL_SPEED) {
    vspeed -= (STALL_SPEED - f.speed) * 0.55;
    f.pitch += (-0.25 - f.pitch) * Math.min(1, 2 * dt);
  }
  // Wind pushes the airframe sideways. Heading 0 = north (-z): forward is
  // (sin h, -cos h), so heading 90 deg = east (+x), 180 = south, 270 = west.
  f.x += (Math.sin(f.heading) * f.speed + wind.x) * dt;
  f.z += (-Math.cos(f.heading) * f.speed + wind.z) * dt;
  f.y += vspeed * dt;
  f.vspeed = vspeed;
  f.distanceFlown += f.speed * dt;
  f.timeInAir += dt;

  // Ground contact.
  if (f.y <= groundY + GEAR_HEIGHT) {
    const terrain = terrainHeight(f.x, f.z);
    // The strip, or the flat grass pad around it: a bush plane may put down on
    // either, but the hillside beyond the pad is a crash.
    const runway = overRunwayHere(f.x, f.z) ?? padRunwayHere(f.x, f.z);
    const aligned = runway ? Math.abs(wrapAngle(f.heading - runway.heading)) < 0.45 : false;
    const gentle = Math.abs(vspeed) < 4.5;
    if (runway && aligned && gentle && f.speed < 58) {
      f.y = groundY + GEAR_HEIGHT;
      f.onGround = true;
      f.airborne = false;
      f.touchdownVspeed = Math.abs(vspeed);
      f.pitch = 0;
      f.roll *= 0.3;
      if (f.touchdownVspeed > 3) f.damage += 25;
      return 'touched';
    }
    f.crashed = true;
    if (terrain <= 0.5) f.crashReason = 'Ditched in the sea';
    else if (!runway) f.crashReason = 'Clipped the hillside';
    else if (!aligned) f.crashReason = 'Landed across the runway';
    else f.crashReason = 'Landed too hard';
    return 'crashed';
  }
  if (f.y < 0.5) {
    f.crashed = true;
    f.crashReason = 'Ditched in the sea';
    return 'crashed';
  }
  return '';
}

// Imported lazily to avoid a cycle: config owns the runway table.
function overRunwayHere(x, z) {
  for (const r of Object.values(RUNWAYS)) {
    if (overRunway(x, z, r)) return r;
  }
  return null;
}

/** The runway whose flat pad (strip + 30 m shoulders) covers (x, z), if any. */
function padRunwayHere(x, z) {
  for (const r of Object.values(RUNWAYS)) {
    if (Math.abs(runwayAlong(x, z, r)) < r.length / 2 + 30
      && Math.abs(runwayAcross(x, z, r)) < r.width / 2 + 30) return r;
  }
  return null;
}

/**
 * Autopilot: steer toward a target and return the input for this step.
 * target: { kind: 'ring'|'checkpoint'|'land'|'takeoff', x, y, z, runway? }
 * Returns { pitch, roll, throttle } in the same shape as player input.
 * The pitch law is a vertical-speed law: it asks for the climb/descent rate
 * that arrives at the target altitude exactly when the plane arrives at the
 * target, so it never dives at a close ring or floats above a far one. Landings
 * cruise at 175 m until 1.2 km out, then join a 3.2-degree slope and flare.
 */
export function autopilotControl(f, target, dt, wind) {
  if (!target) return { pitch: 0, roll: 0, throttle: 0.4 };
  if (target.kind === 'takeoff') {
    return { pitch: f.speed > 40 ? 0.55 : 0.15, roll: 0, throttle: 1 };
  }
  // Rolling out after a touchdown: cut the throttle and let her stop.
  if (f.onGround) return { pitch: 0, roll: 0, throttle: 0 };
  const dx = target.x - f.x;
  const dz = target.z - f.z;
  const dist = Math.hypot(dx, dz);
  let desiredAlt = target.y;
  let targetSpeed = CRUISE_SPEED;
  let aimX = target.x;
  let aimZ = target.z;
  let onFinal = false;
  let committedLand = false;
  // How fast the target altitude itself is falling (m/s): the glideslope
  // drops 5.6 cm per metre flown, so the vertical-speed law needs that
  // feedforward or the plane rides a fixed height above the slope all the
  // way in (the lag is exactly slope * distance-to-threshold).
  let altRate = 0;
  if (target.kind === 'land') {
    const r = target.runway;
    const along = runwayAlong(f.x, f.z, r);
    // Distance to the threshold (which sits at along = -length/2).
    const distToThreshold = Math.max(0, -along - r.length / 2);
    // The gate: 800 m out on the extended centreline. Until the plane has
    // crossed it, it flies a pattern entry to the gate at 175 m. Once it is
    // lined up with the runway and anywhere from far east to the far end of
    // the strip, it is committed to the slope — the heading latch is what
    // stops the entry/final flip-flop: a plane that has turned onto final
    // stays on final, it does not chase the gate again every time its turn
    // carries it a metre back over the line. (The latch must span the whole
    // final, threshold included: an earlier version ended the latch 200 m
    // BEFORE the threshold, so the plane turned for the gate at 550 m out
    // and flew a racetrack until the tank ran dry.)
    const gateAlong = -r.length / 2 - 800;
    const alignedWest = Math.abs(wrapAngle(f.heading - r.heading)) < 1.2;
    const acrossNow = runwayAcross(f.x, f.z, r);
    const committed = along < r.length / 2 && Math.abs(acrossNow) < 200 && alignedWest;
    committedLand = committed;
    onFinal = committed && distToThreshold < 250;
    if (!committed) {
      // Pattern entry: aim 300 m PAST the gate, so the plane flies through
      // it heading east and turns onto final beyond it — aiming AT the gate
      // makes her orbit the point instead of crossing it.
      const entryAlong = gateAlong - 300;
      aimX = r.cx + Math.sin(r.heading) * entryAlong;
      aimZ = r.cz - Math.cos(r.heading) * entryAlong;
      desiredAlt = 175;
      targetSpeed = CRUISE_SPEED;
    } else if (distToThreshold > 250) {
      // Line up on the extended centreline, 250 m out from the threshold.
      const aimAlong = -r.length / 2 - 250;
      aimX = r.cx + Math.sin(r.heading) * aimAlong;
      aimZ = r.cz - Math.cos(r.heading) * aimAlong;
      desiredAlt = r.altitude + 2 + distToThreshold * 0.056;
      altRate = -f.speed * 0.056;
      targetSpeed = APPROACH_SPEED;
    } else {
      // Final: aim BELOW the strip so she keeps descending through touchdown
      // height instead of floating level above it, and track the centreline
      // harder — a 55 m drift at 9 m up is a hillside, not a landing. Aim
      // 300 m PAST the runway centre, not at it: steering at the centre
      // itself makes the bearing spin as she flies over it and she turns
      // around on the numbers instead of landing on them.
      desiredAlt = r.altitude - 3;
      targetSpeed = 34;
      aimX = r.cx + Math.sin(r.heading) * 300;
      aimZ = r.cz - Math.cos(r.heading) * 300;
    }
  } else {
    if (target.kind === 'checkpoint') targetSpeed = 46;
    else if (dist < 120) targetSpeed = 46;
  }

  // Terrain avoidance: never ask for an altitude the ground on the actual
  // flight path cannot give. Sample the ground at the target and halfway
  // there — sampling along the current heading climbs for hills the plane
  // will turn away from. Skipped on final, where the pad is flat.
  if (!onFinal) {
    const midX = (f.x + aimX) / 2;
    const midZ = (f.z + aimZ) / 2;
    const groundOnPath = Math.max(
      terrainHeight(f.x, f.z),
      terrainHeight(midX, midZ),
      terrainHeight(aimX, aimZ),
    );
    desiredAlt = Math.max(desiredAlt, groundOnPath + 40);
  }

  const aimDx = aimX - f.x;
  const aimDz = aimZ - f.z;
  let desiredHeading = Math.atan2(aimDx, -aimDz);
  // Wind-drift compensation: point the nose into the crosswind by the crab
  // angle, so the GROUND track goes at the target instead of sliding
  // sideways off it. Without this a 9 m/s gale blows every ring approach
  // off by 10-15 degrees and the plane circles for re-attacks.
  if (wind && (wind.x !== 0 || wind.z !== 0)) {
    const rightX = Math.cos(desiredHeading);
    const rightZ = Math.sin(desiredHeading);
    const crosswind = wind.x * rightX + wind.z * rightZ;
    desiredHeading -= Math.asin(clamp(crosswind / Math.max(25, f.speed), -0.5, 0.5));
  }
  const headingError = wrapAngle(desiredHeading - f.heading);
  // Positive roll banks left and turns the nose toward DECREASING heading, so
  // the roll sign is the negative of the heading error. On final the gain is
  // higher: the centreline matters more than a gentle bank.
  const rollGain = target.kind === 'land' ? 2.6 : 1.7;
  const roll = clamp(-headingError * rollGain, -1, 1);

  const timeToTarget = Math.max(1.5, dist / Math.max(25, f.speed));
  const desiredVspeed = clamp((desiredAlt - f.y) / timeToTarget + altRate, -16, 16);
  let desiredPitch = Math.asin(clamp(desiredVspeed / Math.max(20, f.speed), -0.45, 0.45));
  // Terrain close below overrides everything: climb hard NOW. The gentle
  // vspeed law spreads a climb over the whole leg, but a volcano slope rises
  // faster than that — 70 m of clearance is the line between flying and
  // becoming part of the hillside. Never on a committed final: the pad is
  // flat and the slope is safe, and this rule would otherwise forbid the
  // plane from ever descending below 70 m to land.
  const clearance = f.y - terrainHeight(f.x, f.z);
  if (clearance < 70 && !committedLand) desiredPitch = Math.max(desiredPitch, 0.38);
  const pitch = clamp((desiredPitch - f.pitch) * 3, -1, 1);
  const throttle = clamp(0.32 + (targetSpeed - f.speed) * 0.05, 0.08, 1);
  return { pitch, roll, throttle };
}

/** Gusting wind vector (m/s) at time t for a mission's base wind strength. */
export function windAt(t, baseWind, seed) {
  if (baseWind <= 0.01) return { x: 0, z: 0 };
  const gust = 1 + 0.55 * Math.sin(t * 0.31 + seed) * Math.sin(t * 0.113 + seed * 2);
  const dir = 0.8 + 0.35 * Math.sin(t * 0.07 + seed);
  return { x: baseWind * gust * Math.cos(dir), z: baseWind * gust * Math.sin(dir) };
}
