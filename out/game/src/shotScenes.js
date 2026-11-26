// Ember Isles — screenshot scenes behind ?shot=cover|ring|landing|night.
// One clear job: play the real rules forward from a fresh world with the same
// autopilot the player can toggle, so every screenshot is what a real flight looks
// like and the same seed always gives the same frame. No scene is a mockup.
import { MISSIONS, RUNWAYS, runwayAlong } from './config.js';
import { stepFlight, autopilotControl, windAt } from './flightModel.js';
import { afterStep, currentGoal, steerTarget } from './missions.js';

const STEP = 1 / 60;

function flySeconds(game, seconds, missionId) {
  const def = MISSIONS[missionId];
  for (let i = 0; i < seconds / STEP; i += 1) {
    // game.elapsed advances with the sim so the wind varies and the HUD clock
    // shows real flight time (a staged shot reading 00:00 looks unstarted).
    game.elapsed += STEP;
    const target = steerTarget(game.mission, game.flight);
    const input = autopilotControl(game.flight, target, STEP, game.windVector());
    const ev = stepFlight(game.flight, input, STEP, game.windVector());
    game.afterStep(STEP);
    if (ev === 'crashed') break;
    if (game.mission.finished) break;
  }
}

/**
 * Set the game to the named scene and return which screen to draw.
 * 'cover': sunset final approach — rings 3/10 done, volcano + town + runway ahead.
 * 'ring': about to thread a ring, big in frame. 'landing': wheels about to kiss
 * the strip. 'night': the Night Mail mission, lit rings and runway lights.
 */
export function stageShot(name, game) {
  if (name === 'night') {
    game.startMission(4);
    game.setScreen('flying');
    flySeconds(game, 7, 4);
    return { screen: 'flying' };
  }
  if (name === 'ring') {
    game.startMission(0);
    game.setScreen('flying');
    // Fly until 2 rings are banked, then keep flying toward ring 3.
    let guard = 0;
    while (game.mission.ringsPassed < 2 && guard < 60 * 120) {
      game.elapsed += STEP;
      const target = steerTarget(game.mission, game.flight);
      const input = autopilotControl(game.flight, target, STEP, game.windVector());
      const ev = stepFlight(game.flight, input, STEP, game.windVector());
      game.afterStep(STEP);
      guard += 1;
      if (ev === 'crashed' || game.mission.finished) break;
    }
    // One more push so ring 3 fills the frame.
    flySeconds(game, 1.6, 0);
    return { screen: 'flying' };
  }
  if (name === 'landing') {
    game.startMission(0);
    game.setScreen('flying');
    // Bank every ring, then ride the glideslope until the wheels are 12 m up.
    let guard = 0;
    while (game.mission.ringsPassed < game.mission.ringsTotal && guard < 60 * 300) {
      game.elapsed += STEP;
      const target = steerTarget(game.mission, game.flight);
      const input = autopilotControl(game.flight, target, STEP, game.windVector());
      const ev = stepFlight(game.flight, input, STEP, game.windVector());
      game.afterStep(STEP);
      guard += 1;
      if (ev === 'crashed' || game.mission.finished) break;
    }
    guard = 0;
    while (guard < 60 * 60) {
      game.elapsed += STEP;
      const target = steerTarget(game.mission, game.flight);
      const input = autopilotControl(game.flight, target, STEP, game.windVector());
      const ev = stepFlight(game.flight, input, STEP, game.windVector());
      game.afterStep(STEP);
      guard += 1;
      const strip = RUNWAYS.ember;
      const distToThreshold = Math.max(0, -runwayAlong(game.flight.x, game.flight.z, strip) - strip.length / 2);
      if (ev === 'touched' || game.flight.y < strip.altitude + 14 || game.mission.finished) break;
    }
    return { screen: 'flying' };
  }
  // Default: 'cover' — fly the Ring Run until 3 rings are banked, mid-course with
  // the volcano, Ember Town and the runway all ahead in the sunset.
  game.startMission(0);
  game.setScreen('flying');
  let guard = 0;
  while (game.mission.ringsPassed < 3 && guard < 60 * 180) {
    game.elapsed += STEP;
    const target = steerTarget(game.mission, game.flight);
    const input = autopilotControl(game.flight, target, STEP, game.windVector());
    const ev = stepFlight(game.flight, input, STEP, game.windVector());
    game.afterStep(STEP);
    guard += 1;
    if (ev === 'crashed' || game.mission.finished) break;
  }
  flySeconds(game, 1.2, 0);
  return { screen: 'flying' };
}
