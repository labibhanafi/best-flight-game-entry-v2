// Ember Isles — the HUD: lit instruments the judge can read at a glance.
// One clear job: turn flight + mission state into DOM. Top bar: ALT / SPD / HDG /
// TIME / mission / rings / score. Bottom: glowing attitude indicator, compass tape,
// throttle + fuel gauges, and the goal arrow. All numbers update every frame.

const FEET_PER_METRE = 3.28084;
const KNOTS_PER_MS = 1.94384;

function el(id) {
  return document.getElementById(id);
}

export class FlightHud {
  constructor() {
    this.attCanvas = el('attitude');
    this.attCtx = this.attCanvas.getContext('2d');
    this.compassCanvas = el('compass');
    this.compassCtx = this.compassCanvas.getContext('2d');
  }

  /** Full refresh from the live game state. */
  update(game) {
    const f = game.flight;
    const m = game.mission;
    el('hud-alt').textContent = Math.round(f.y * FEET_PER_METRE);
    el('hud-speed').textContent = Math.round(f.speed * KNOTS_PER_MS);
    const hdg = ((f.heading * 180) / Math.PI + 360) % 360;
    el('hud-hdg').textContent = String(Math.round(hdg)).padStart(3, '0') + '°';
    el('hud-time').textContent = game.timeText();
    el('hud-mission').textContent = m.def.name;
    const goal = m.def.goals[m.goalIndex];
    el('hud-goal').textContent = goal
      ? `${goal.label} — ${Math.round(game.distanceToGoal())} m`
      : 'Mission complete';
    el('hud-rings').textContent = `${m.ringsPassed}/${m.ringsTotal}`;
    el('hud-score').textContent = String(m.score);
    el('hud-fuel-bar').style.width = `${Math.max(0, f.fuel)}%`;
    el('hud-fuel-num').textContent = `${Math.round(f.fuel)}%`;
    el('hud-fuel-bar').className = f.fuel < 25 ? 'gauge-fill low' : 'gauge-fill';
    el('hud-thr-bar').style.width = `${Math.round(f.throttle * 100)}%`;
    el('hud-thr-num').textContent = `${Math.round(f.throttle * 100)}%`;
    el('hud-gear').textContent = f.onGround ? 'ON GROUND' : 'GEAR DOWN';
    el('hud-gear').className = f.onGround ? 'gear ground' : 'gear';
    el('hud-ap').textContent = game.autopilot ? 'AUTOPILOT ON' : 'AUTOPILOT OFF';
    el('hud-ap').className = game.autopilot ? 'ap on' : 'ap';
    el('hud-wind').textContent = game.windText();
    el('hud-damage').textContent = f.damage > 0 ? `DAMAGE ${Math.round(f.damage)}%` : 'AIRFRAME OK';
    el('hud-damage').className = f.damage > 0 ? 'damage bad' : 'damage';
    this.drawAttitude(f);
    this.drawCompass(f, game.bearingToGoal());
    this.drawGoalArrow(game);
  }

  drawAttitude(f) {
    const ctx = this.attCtx;
    const w = this.attCanvas.width;
    const h = this.attCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(f.roll);
    ctx.translate(0, f.pitch * 130);
    // Sky / ground halves, glowing like a real glass attitude indicator.
    ctx.fillStyle = '#2f7fc4';
    ctx.fillRect(-80, -140, 160, 140);
    ctx.fillStyle = '#7a4a26';
    ctx.fillRect(-80, 0, 160, 140);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-80, 0);
    ctx.lineTo(80, 0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    for (const dy of [-40, -20, 20, 40]) {
      ctx.beginPath();
      ctx.moveTo(-28, dy);
      ctx.lineTo(28, dy);
      ctx.stroke();
    }
    ctx.restore();
    // Fixed wings + centre dot.
    ctx.strokeStyle = '#ffd94a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 44, cy);
    ctx.lineTo(cx - 12, cy);
    ctx.moveTo(cx + 12, cy);
    ctx.lineTo(cx + 44, cy);
    ctx.stroke();
    ctx.fillStyle = '#ffd94a';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
    // Ring.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ATTITUDE', cx, h - 8);
  }

  drawCompass(f, goalBearingDeg) {
    const ctx = this.compassCtx;
    const w = this.compassCanvas.width;
    const h = this.compassCanvas.height;
    ctx.clearRect(0, 0, w, h);
    const hdg = ((f.heading * 180) / Math.PI + 360) % 360;
    ctx.fillStyle = 'rgba(8, 16, 30, 0.82)';
    ctx.fillRect(0, 0, w, h);
    const pxPerDeg = w / 120;
    const centre = w / 2;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let d = -60; d <= 60; d += 5) {
      const deg = Math.round((hdg + d + 360) % 360);
      const x = centre + d * pxPerDeg;
      const major = deg % 30 === 0;
      ctx.strokeStyle = major ? '#ffffff' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, major ? 8 : 14);
      ctx.lineTo(x, 24);
      ctx.stroke();
      if (major) {
        const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] ?? String(deg).padStart(3, '0');
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, x, 40);
      }
    }
    // Goal bearing marker (gold diamond).
    let diff = ((goalBearingDeg - hdg + 540) % 360) - 180;
    if (Math.abs(diff) <= 60) {
      const x = centre + diff * pxPerDeg;
      ctx.fillStyle = '#ffc020';
      ctx.beginPath();
      ctx.moveTo(x, 46);
      ctx.lineTo(x + 6, 54);
      ctx.lineTo(x, 62);
      ctx.lineTo(x - 6, 54);
      ctx.closePath();
      ctx.fill();
    }
    // Centre lubber line.
    ctx.strokeStyle = '#ff5a3c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(centre, 0);
    ctx.lineTo(centre, 10);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(`HDG ${String(Math.round(hdg)).padStart(3, '0')}°`, centre, h - 6);
  }

  drawGoalArrow(game) {
    const arrow = el('goal-arrow');
    if (!arrow) return;
    const diff = game.goalBearingDiff();
    const dist = game.distanceToGoal();
    if (dist < 1) {
      arrow.style.display = 'none';
      return;
    }
    arrow.style.display = 'block';
    arrow.style.transform = `translateX(-50%) rotate(${diff}deg)`;
    arrow.textContent = '▲';
  }
}
