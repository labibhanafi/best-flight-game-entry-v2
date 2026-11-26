// Ember Isles — Sunset Mail Run: the game itself. One clear job: own the loop,
// the screens (title / flying / paused / won / lost), and wire the world, the
// plane, the HUD, the input and the sound together. The rules live in missions.js,
// the flying in flightModel.js — this file only runs them.

import * as THREE from '../vendor/three.module.min.js';
import { MISSIONS, SPAWN, RUNWAYS } from './config.js';
import { newFlight, stepFlight, autopilotControl, windAt } from './flightModel.js';
import { newMission, afterStep, currentGoal, steerTarget, distanceToGoal, bearingToGoal } from './missions.js';
import { IslandWorld } from './world.js';
import { buildMailPlane, poseMailPlane } from './aircraft.js';
import { FlightHud } from './hud.js';
import { PlayerInput } from './controls.js';
import { GameSound } from './sound.js';
import { stageShot } from './shotScenes.js';

const STEP = 1 / 60;

export class SunsetMailGame {
  constructor() {
    // preserveDrawingBuffer: the screenshot path renders a single frame and
    // the headless capture reads the canvas back later — without this the
    // drawing buffer is cleared after the first composite and shots come out
    // blank (the HUD is DOM, so it survives; the 3D scene does not).
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    document.getElementById('game-canvas').appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 14000);
    this.camera.position.set(SPAWN.x - 20, SPAWN.y + 6, SPAWN.z - 20);
    this.world = new IslandWorld(this.scene, 7);
    this.plane = buildMailPlane();
    this.scene.add(this.plane.group);
    this.hud = new FlightHud();
    this.input = new PlayerInput();
    this.input.attach();
    this.sound = new GameSound();
    this.screen = 'title';
    this.missionId = 0;
    this.autopilot = false;
    this.paused = false;
    this.elapsed = 0;
    this.last = performance.now();
    this.seed = 7;
    this.mission = newMission(0);
    this.flight = newFlight(SPAWN);
    this.world.setMission(MISSIONS[0]);
    this.bindScreens();
    window.addEventListener('resize', () => this.onResize());
  }

  // ---- screens ------------------------------------------------------------
  setScreen(name) {
    this.screen = name;
    for (const s of ['title', 'flying', 'paused', 'won', 'lost']) {
      // 'flying' has no overlay div of its own — the HUD is the screen.
      const el = document.getElementById(`screen-${s}`);
      if (el) el.classList.toggle('hidden', s !== name);
    }
    document.getElementById('hud').classList.toggle('hidden', name !== 'flying');
    document.getElementById('goal-arrow').classList.toggle('hidden', name !== 'flying');
  }

  bindScreens() {
    document.querySelectorAll('#mission-list button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.missionId = Number(btn.dataset.mission);
        document.querySelectorAll('#mission-list button').forEach((b) => b.classList.toggle('picked', b === btn));
        this.startMission(this.missionId);
      });
    });
    document.getElementById('btn-fly').addEventListener('click', () => this.startMission(this.missionId));
    document.getElementById('btn-resume').addEventListener('click', () => this.togglePause(false));
    document.getElementById('btn-restart').addEventListener('click', () => this.startMission(this.missionId));
    document.getElementById('btn-menu').addEventListener('click', () => this.setScreen('title'));
    document.getElementById('btn-again').addEventListener('click', () => this.startMission(this.missionId));
    document.getElementById('btn-menu-2').addEventListener('click', () => this.setScreen('title'));
    document.getElementById('btn-retry').addEventListener('click', () => this.startMission(this.missionId));
    document.getElementById('btn-menu-3').addEventListener('click', () => this.setScreen('title'));
  }

  startMission(id) {
    this.missionId = id;
    this.mission = newMission(id);
    this.flight = newFlight(SPAWN);
    this.flight.fuel = MISSIONS[id].fuel;
    this.world.setMission(MISSIONS[id]);
    this.autopilot = false;
    this.elapsed = 0;
    this.sound.ensure();
    this.setScreen('flying');
    this.showToast(`${MISSIONS[id].name} — ${MISSIONS[id].tagline}`);
  }

  togglePause(force) {
    if (this.screen !== 'flying' && this.screen !== 'paused') return;
    this.paused = force !== undefined ? force : !this.paused;
    this.setScreen(this.paused ? 'paused' : 'flying');
  }

  // ---- helpers the HUD and the shot stager use -----------------------------
  windVector() {
    return windAt(this.elapsed, this.mission.def.wind, this.seed);
  }

  windText() {
    const w = this.windVector();
    const speed = Math.hypot(w.x, w.z);
    if (speed < 1) return 'WIND CALM';
    const dir = ((Math.atan2(w.x, w.z) * 180) / Math.PI + 360) % 360;
    return `WIND ${Math.round(speed)} m/s ${String(Math.round(dir)).padStart(3, '0')}°`;
  }

  timeText() {
    if (this.mission.def.timeLimit > 0) {
      const left = Math.max(0, this.mission.timeLeft);
      const mm = String(Math.floor(left / 60)).padStart(2, '0');
      const ss = String(Math.floor(left % 60)).padStart(2, '0');
      return `${mm}:${ss}`;
    }
    const mm = String(Math.floor(this.elapsed / 60)).padStart(2, '0');
    const ss = String(Math.floor(this.elapsed % 60)).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  distanceToGoal() {
    return distanceToGoal(this.mission, this.flight);
  }

  bearingToGoal() {
    return bearingToGoal(this.mission, this.flight);
  }

  goalBearingDiff() {
    const hdg = ((this.flight.heading * 180) / Math.PI + 360) % 360;
    return ((this.bearingToGoal() - hdg + 540) % 360) - 180;
  }

  showToast(text) {
    const toast = document.getElementById('toast');
    toast.textContent = text;
    toast.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => toast.classList.add('hidden'), 3600);
  }

  showLog() {
    const box = document.getElementById('flight-log');
    const recent = this.mission.events.slice(-4);
    box.innerHTML = recent.map((e) => `<div>${e.text}</div>`).join('');
  }

  // ---- the loop ------------------------------------------------------------
  afterStep(dt) {
    const result = afterStep(this.mission, this.flight, this.lastEvent, dt);
    if (result === 'goal') {
      const goal = this.mission.def.goals[this.mission.goalIndex - 1];
      if (goal && goal.kind === 'ring') this.sound.ring();
      if (goal && goal.kind === 'checkpoint') this.sound.ring();
      this.showLog();
    }
    if (result === 'won') this.endMission(true);
    if (result === 'lost') this.endMission(false);
  }

  endMission(won) {
    const m = this.mission;
    if (won) {
      this.sound.win();
      document.getElementById('win-title').textContent = `${m.def.name} complete!`;
      document.getElementById('win-score').textContent = String(m.score);
      document.getElementById('win-detail').textContent =
        `Rings ${m.ringsPassed}/${m.ringsTotal} · Landings ${m.landingsDone.length} · ` +
        `Fuel bonus +${m.fuelBonus ?? 0}${m.timeBonus ? ` · Time bonus +${m.timeBonus}` : ''}` +
        `${m.damagePenalty ? ` · Damage -${m.damagePenalty}` : ''} · ${this.timeText()} elapsed`;
      this.setScreen('won');
    } else {
      this.sound.crash();
      document.getElementById('lose-title').textContent = m.failReason || 'Sortie lost';
      document.getElementById('lose-detail').textContent =
        `Score ${m.score} · Rings ${m.ringsPassed}/${m.ringsTotal} · ` +
        `Distance flown ${Math.round(this.flight.distanceFlown / 100) / 10} km`;
      this.setScreen('lost');
    }
  }

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.screen === 'flying' && !this.paused) {
      this.elapsed += dt;
      // One-shot keys.
      if (this.input.consume('KeyA')) {
        this.autopilot = !this.autopilot;
        this.showToast(this.autopilot ? 'Autopilot ON — sit back, co-pilot' : 'Autopilot OFF — you have the stick');
      }
      if (this.input.consume('KeyP') || this.input.consume('Escape')) this.togglePause(true);
      if (this.input.consume('KeyR')) this.startMission(this.missionId);
      // Fly one fixed step (accumulate so physics stays 60 Hz).
      this.acc = (this.acc ?? 0) + dt;
      let guard = 0;
      while (this.acc >= STEP && guard < 5) {
        this.acc -= STEP;
        guard += 1;
        const target = steerTarget(this.mission, this.flight);
        const input = this.autopilot
          ? autopilotControl(this.flight, target, STEP, this.windVector())
          : this.input.poll();
        this.lastEvent = stepFlight(this.flight, input, STEP, this.windVector());
        if (this.lastEvent === 'touched') this.sound.touchdown();
        if (this.lastEvent === 'crashed') this.sound.crash();
        this.afterStep(STEP);
        if (this.mission.finished) break;
      }
      this.sound.update(this.flight);
      this.hud.update(this);
      this.showLog();
      // Ring highlight follows the mission.
      const ringsDone = this.mission.ringsPassed;
      const nextRing = this.mission.def.goals[this.mission.goalIndex];
      const nextRingIdx = nextRing && nextRing.kind === 'ring'
        ? this.mission.def.goals.filter((g) => g.kind === 'ring').indexOf(nextRing)
        : -1;
      this.world.setRingStates(nextRingIdx, ringsDone);
    }
    if (this.screen === 'title') {
      // Title backdrop: slow orbit over the islands at sunset.
      this.elapsed += dt;
      const t = this.elapsed * 0.02;
      this.flight.x = 1500 + Math.sin(t) * 900;
      this.flight.z = 420 + Math.cos(t) * 900;
      this.flight.y = 420;
      // Velocity is (cos t, -sin t) in (x, z); heading satisfies
      // (sin h, -cos h) = (cos t, -sin t), i.e. h = atan2(cos t, sin t).
      this.flight.heading = Math.atan2(Math.cos(t), Math.sin(t));
      this.flight.pitch = -0.05;
    }
    this.world.update(dt, this.flight);
    poseMailPlane(this.plane, this.flight, dt, this.elapsed);
    this.world.placeCamera(this.camera, this.flight);
    this.renderer.render(this.scene, this.camera);
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  /** Screenshot mode: stage a scene, render one frame, mark ready. */
  stageForShot(name) {
    const { screen } = stageShot(name, this);
    this.setScreen(screen);
    this.hud.update(this);
    this.world.setRingStates(
      this.mission.def.goals.filter((g) => g.kind === 'ring').indexOf(currentGoal(this.mission)),
      this.mission.ringsPassed,
    );
    poseMailPlane(this.plane, this.flight, 0, this.elapsed);
    this.world.placeCamera(this.camera, this.flight);
    this.camera.position.set(
      this.flight.x - Math.sin(this.flight.heading) * 15,
      this.flight.y + 4.6 - this.flight.pitch * 6,
      this.flight.z + Math.cos(this.flight.heading) * 15,
    );
    this.camera.lookAt(
      this.flight.x + Math.sin(this.flight.heading) * 26,
      this.flight.y + this.flight.pitch * 18 - 1,
      this.flight.z - Math.cos(this.flight.heading) * 26,
    );
    this.renderer.render(this.scene, this.camera);
    document.title = `shot-ready:${name}`;
    window.__shotReady = true;
  }
}

// Boot.
const params = new URLSearchParams(location.search);
const game = new SunsetMailGame();
const shot = params.get('shot');
if (shot) {
  // Screenshot mode: stage deterministically, render, then keep re-rendering
  // the staged frame every animation frame. A single render can be lost — a
  // later canvas resize clears the drawing buffer, and a headless capture can
  // miss a one-off present — while a live loop always presents a fresh frame.
  game.stageForShot(shot);
  const holdFrame = () => {
    game.renderer.render(game.scene, game.camera);
    requestAnimationFrame(holdFrame);
  };
  requestAnimationFrame(holdFrame);
} else {
  game.setScreen('title');
  requestAnimationFrame((t) => game.frame(t));
}
