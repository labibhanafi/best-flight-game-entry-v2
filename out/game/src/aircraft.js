// Ember Isles — the mail plane. One clear job: build the aircraft mesh (a red-and-
// cream bush plane with a spinning prop, nav lights and landing gear) and pose it
// from the flight state. No game logic lives here.

import * as THREE from '../vendor/three.module.min.js';

/** Build the plane. Returns { group, prop, navLeft, navRight, beacon }. */
export function buildMailPlane() {
  const group = new THREE.Group();
  const red = new THREE.MeshLambertMaterial({ color: 0xc23a2e });
  const cream = new THREE.MeshLambertMaterial({ color: 0xf2e3c2 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2e2a28 });
  const glass = new THREE.MeshPhongMaterial({ color: 0x9fd4e8, shininess: 120, specular: 0xffffff });

  // Fuselage: a tapered body, cream belly, red spine.
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.55, 6.4, 10), red);
  body.rotation.x = Math.PI / 2;
  body.position.z = 0.4;
  group.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.8, 10), cream);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 4.5;
  group.add(nose);
  // Cabin + windscreen, glowing warm from inside.
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.15, 2.4), glass);
  cabin.position.set(0, 0.85, 0.6);
  group.add(cabin);
  const cabinGlow = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.9, 2.0),
    new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.25 }),
  );
  cabinGlow.position.set(0, 0.85, 0.6);
  group.add(cabinGlow);
  // Main wing (high wing) + struts.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.28, 2.3), cream);
  wing.position.set(0, 1.05, 0.9);
  group.add(wing);
  const wingTipL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 2.3), red);
  wingTipL.position.set(-5.75, 1.05, 0.9);
  group.add(wingTipL);
  const wingTipR = wingTipL.clone();
  wingTipR.position.x = 5.75;
  group.add(wingTipR);
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.7, 0.16), dark);
    strut.position.set(side * 2.2, 0.35, 0.9);
    strut.rotation.z = side * 0.5;
    group.add(strut);
  }
  // Tail: horizontal stabiliser + fin, red with cream flash.
  const tailplane = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.22, 1.4), cream);
  tailplane.position.set(0, 0.35, -2.9);
  group.add(tailplane);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.9, 1.6), red);
  fin.position.set(0, 1.0, -2.9);
  group.add(fin);
  // Propeller: hub + two blades + a translucent spin disc.
  const prop = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.5, 8), dark);
  hub.rotation.x = Math.PI / 2;
  prop.add(hub);
  for (const a of [0, Math.PI]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.34, 3.4, 0.12), dark);
    blade.rotation.z = a;
    prop.add(blade);
  }
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.85, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.10, side: THREE.DoubleSide, depthWrite: false }),
  );
  prop.add(disc);
  prop.position.set(0, 0, 5.5);
  group.add(prop);
  // Landing gear: two wheels + tail wheel.
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.3, 0.18), dark);
    leg.position.set(side * 0.95, -1.15, 1.4);
    group.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.35, 12), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 0.95, -1.8, 1.4);
    group.add(wheel);
  }
  const tailWheel = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), dark);
  tailWheel.position.set(0, -0.9, -3.1);
  group.add(tailWheel);
  // Navigation lights: red left, green right, white tail — emissive, always lit.
  const navLeft = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xff2a20 }),
  );
  navLeft.position.set(-5.9, 1.05, 0.9);
  group.add(navLeft);
  const navRight = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0x2aff5a }),
  );
  navRight.position.set(5.9, 1.05, 0.9);
  group.add(navRight);
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xff3a30 }),
  );
  beacon.position.set(0, 1.75, -2.9);
  group.add(beacon);
  // Mail sacks strapped under the belly — she is a courier, after all.
  const sack = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.7, 1.6), new THREE.MeshLambertMaterial({ color: 0x8a6a3a }));
  sack.position.set(0, -1.05, -0.6);
  group.add(sack);

  return { group, prop, navLeft, navRight, beacon };
}

/** Pose the plane group from the flight state. Model faces +z when heading = 0. */
export function poseMailPlane(plane, flight, dt, time) {
  const { group, prop, beacon } = plane;
  group.position.set(flight.x, flight.y, flight.z);
  // Heading 0 = north (-z); the model faces +z, so rotate by heading + PI.
  group.rotation.set(0, flight.heading + Math.PI, 0);
  group.rotateX(-flight.pitch);
  group.rotateZ(flight.roll);
  // Prop spins with throttle; the beacon blinks.
  prop.rotation.z += dt * (6 + flight.throttle * 55);
  const blink = Math.sin(time * 6) > 0 ? 1 : 0.15;
  beacon.material.color.setHex(0xff3a30).multiplyScalar(blink);
  // Gear tucks slightly when airborne at speed (visual only).
  group.position.y = flight.y;
}
