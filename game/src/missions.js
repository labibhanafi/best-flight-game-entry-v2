// Ember Isles — mission state and scoring. One clear job: track goals, rings,
// checkpoints, landings, fuel and time, and turn them into a score. Pure logic —
// no DOM, no three.js — so Node can play whole missions headlessly.

import {
  MISSIONS, RUNWAYS, RING_RADIUS, RING_SCORE, RING_CENTER_BONUS,
  CHECKPOINT_SCORE, LANDING_SCORE, SOFT_TOUCHDOWN_BONUS,
  overRunway,
} from './config.js';
import { wrapAngle } from './flightModel.js';

export function newMission(missionId) {
  const def = MISSIONS[missionId];
  return {
    def,
    goalIndex: 0,
    score: 0,
    ringsPassed: 0,
    ringsTotal: def.goals.filter((g) => g.kind === 'ring').length,
    checkpointsDone: 0,
    landingsDone: [],
    finished: false,
    won: false,
    failReason: '',
    checkpointHold: 0,
    timeLeft: def.timeLimit,
    elapsed: 0,
    events: [], // { at, text } — shown in the flight log
  };
}

export function currentGoal(mission) {
  return mission.def.goals[mission.goalIndex] ?? null;
}

/** Human-readable "goal 3 of 12" progress. */
export function goalProgress(mission) {
  return { done: mission.goalIndex, total: mission.def.goals.length };
}

function log(mission, text) {
  mission.events.push({ at: mission.elapsed, text });
}

/**
 * Advance mission state one step. Call after stepFlight each frame.
 * flight: the flight state; ev: the event stepFlight returned ('' | 'touched' | ...).
 * Returns '' or a mission event: 'goal' | 'won' | 'lost'.
 */
export function afterStep(mission, flight, ev, dt) {
  if (mission.finished) return '';
  mission.elapsed += dt;
  if (mission.def.timeLimit > 0) {
    mission.timeLeft = Math.max(0, mission.def.timeLimit - mission.elapsed);
    if (mission.timeLeft <= 0 && !mission.finished) {
      mission.finished = true;
      mission.won = false;
      mission.failReason = 'Out of time — the mail is late';
      return 'lost';
    }
  }
  if (flight.crashed) {
    mission.finished = true;
    mission.won = false;
    mission.failReason = flight.crashReason;
    return 'lost';
  }
  if (flight.fuel <= 0 && !flight.onGround && flight.speed < 26) {
    // Gliding to a stop with no fuel and no speed: the sortie is over.
    if (flight.y < 30) {
      mission.finished = true;
      mission.won = false;
      mission.failReason = 'Out of fuel';
      return 'lost';
    }
  }

  const goal = currentGoal(mission);
  if (!goal) return '';

  if (goal.kind === 'ring') {
    // Pass radius is a touch wider than the torus itself: a pass 2 m over the
    // top edge still reads as threading the ring.
    const d = Math.hypot(flight.x - goal.x, flight.y - goal.y, flight.z - goal.z);
    if (d < RING_RADIUS + 4) {
      const centre = d < RING_RADIUS * 0.35;
      mission.score += RING_SCORE + (centre ? RING_CENTER_BONUS : 0);
      mission.ringsPassed += 1;
      log(mission, centre ? `Ring ${mission.ringsPassed} — dead centre! +${RING_SCORE + RING_CENTER_BONUS}` : `Ring ${mission.ringsPassed} +${RING_SCORE}`);
      mission.goalIndex += 1;
      return 'goal';
    }
    return '';
  }

  if (goal.kind === 'checkpoint') {
    const d = Math.hypot(flight.x - goal.x, flight.z - goal.z);
    const inBand = flight.y >= goal.altMin && flight.y <= goal.altMax;
    if (d < 60 && inBand) {
      mission.checkpointHold += dt;
      if (mission.checkpointHold >= 2) {
        mission.score += CHECKPOINT_SCORE;
        mission.checkpointsDone += 1;
        mission.checkpointHold = 0;
        log(mission, `${goal.label} photographed +${CHECKPOINT_SCORE}`);
        mission.goalIndex += 1;
        return 'goal';
      }
    } else {
      mission.checkpointHold = 0;
    }
    return '';
  }

  if (goal.kind === 'land') {
    if (ev === 'touched' && !mission.landingScored) {
      mission.landingScored = true;
      const runway = RUNWAYS[goal.runway];
      const soft = flight.touchdownVspeed < 2;
      mission.score += LANDING_SCORE + (soft ? SOFT_TOUCHDOWN_BONUS : 0);
      mission.landingsDone.push(goal.runway);
      log(mission, soft
        ? `Greased it on ${runway.name}! +${LANDING_SCORE + SOFT_TOUCHDOWN_BONUS}`
        : `Down on ${runway.name} +${LANDING_SCORE}`);
    }
    if (ev === 'stopped' && flight.landed) {
      mission.goalIndex += 1;
      mission.landingScored = false;
      if (mission.goalIndex >= mission.def.goals.length) return finishMission(mission, flight);
      // Landed mid-mission (Island Hop): roll on, the next goal is takeoff.
      flight.landed = false;
      flight.onGround = true;
      return 'goal';
    }
    return '';
  }

  if (goal.kind === 'takeoff') {
    if (ev === 'tookoff' || (flight.airborne && flight.speed > 45)) {
      mission.goalIndex += 1;
      log(mission, 'Airborne again — on to Ember');
      return 'goal';
    }
    return '';
  }

  return '';
}

function finishMission(mission, flight) {
  mission.finished = true;
  mission.won = true;
  const fuelBonus = Math.round(flight.fuel * 2);
  const timeBonus = mission.def.timeLimit > 0 ? Math.round(mission.timeLeft * 2) : 0;
  const damagePenalty = Math.round(flight.damage * 2);
  mission.score += fuelBonus + timeBonus - damagePenalty;
  mission.fuelBonus = fuelBonus;
  mission.timeBonus = timeBonus;
  mission.damagePenalty = damagePenalty;
  log(mission, `Mission complete — fuel +${fuelBonus}${timeBonus ? `, time +${timeBonus}` : ''}${damagePenalty ? `, damage -${damagePenalty}` : ''}`);
  return 'won';
}

/** Where the autopilot (and the HUD arrow) should aim right now.
 *  For rings the aim point leads the ring by 100 m along the course: steering
 *  at the ring's centre makes the plane orbit a ring it has nearly reached
 *  (the bearing spins as the plane circles it), while a lead point flies her
 *  straight through it. The pass check still uses the ring itself. */
export function steerTarget(mission, flight) {
  const goal = currentGoal(mission);
  if (!goal) return null;
  if (goal.kind === 'ring') {
    const goals = mission.def.goals;
    const idx = mission.goalIndex;
    const prev = goals[idx - 1];
    const px = prev && prev.kind === 'ring' ? prev.x : 1500;
    const pz = prev && prev.kind === 'ring' ? prev.z : 420;
    const dx = goal.x - px;
    const dz = goal.z - pz;
    const len = Math.hypot(dx, dz) || 1;
    return {
      kind: 'ring',
      x: goal.x + (dx / len) * 100,
      y: goal.y,
      z: goal.z + (dz / len) * 100,
    };
  }
  if (goal.kind === 'land') {
    const r = RUNWAYS[goal.runway];
    return { kind: 'land', x: r.cx, y: r.altitude, z: r.cz, runway: r };
  }
  if (goal.kind === 'takeoff') return { kind: 'takeoff', x: flight.x, y: flight.y, z: flight.z };
  return { kind: goal.kind, x: goal.x, y: goal.y, z: goal.z };
}

/** Distance to the current goal, in metres (for the HUD). */
export function distanceToGoal(mission, flight) {
  const goal = currentGoal(mission);
  if (!goal) return 0;
  if (goal.kind === 'land') {
    const r = RUNWAYS[goal.runway];
    return Math.hypot(flight.x - r.cx, flight.z - r.cz);
  }
  if (goal.kind === 'takeoff') return 0;
  return Math.hypot(flight.x - goal.x, flight.y - goal.y, flight.z - goal.z);
}

/** Bearing to the current goal, in degrees (for the HUD compass). */
export function bearingToGoal(mission, flight) {
  const goal = currentGoal(mission);
  if (!goal) return 0;
  let tx;
  let tz;
  if (goal.kind === 'land') {
    const r = RUNWAYS[goal.runway];
    tx = r.cx;
    tz = r.cz;
  } else if (goal.kind === 'takeoff') {
    return 0;
  } else {
    tx = goal.x;
    tz = goal.z;
  }
  const heading = Math.atan2(tx - flight.x, -(tz - flight.z));
  return ((heading * 180) / Math.PI + 360) % 360;
}
