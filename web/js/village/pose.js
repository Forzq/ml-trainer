"use strict";

// The rig spans 120 units across the button, with y=0 at the soles.
// The screen projection shows a shortened upper/lower limb as it swings in depth.
function raccoonJoint(root, end, length, bend) {
  const x = end.x - root.x, y = end.y - root.y;
  const distance = Math.max(.01, Math.hypot(x, y));
  const offset = bend * Math.sqrt(Math.max(0, length ** 2 - distance ** 2 / 4));
  return { x: root.x + x / 2 + offset * y / distance, y: root.y + y / 2 - offset * x / distance };
}

function raccoonWalk(progress, stride, depth) {
  const route = [
    [.12, .25, stride, depth],
    [.47, .60, -stride, 0],
    [.72, .84, 0, -depth],
  ];
  const section = route.find(([start, end]) => progress >= start && progress < end);
  if (!section) return null;
  const [start, end, dx, dy] = section;
  return raccoonStride((progress - start) / (end - start), dx, dy, 4);
}

function raccoonStride(progress, dx, dy, count) {
  const step = Math.min(count - .00001, Math.max(0, progress * count));
  const beat = Math.floor(step);
  const phase = step - beat;
  const swing = phase ** 2 * (3 - 2 * phase);
  const lift = Math.sin(Math.PI * phase);
  // One paw remains at a fixed world position while the other passes it.
  function foot(side) {
    const moving = side === (beat % 2 ? -1 : 1);
    const from = Math.max(0, beat - 1);
    // Both feet meet the end of the path, one beat apart.
    const to = beat + 1 >= count - 1 ? count : beat + 1;
    const planted = moving ? from + (to - from) * swing : (beat === count - 1 ? count : beat);
    const delta = (planted - step) / count;
    return { x: dx * delta, y: dy * delta, lift: moving ? lift : 0 };
  }
  return { foot, dx, dy, lift, sway: Math.sin(Math.PI * step), swing: Math.cos(Math.PI * step) * Math.min(step, count - step, 1) };
}

function raccoonGesture(id, age, action, beat) {
  const pulse = (t, span) => Math.max(0, 1 - Math.abs(beat - t) / span);
  const at = (...times) => Math.max(...times.map(t => pulse(t, 12)));
  const pose = { reach: 0, both: false, kick: 0, happy: 0, dip: 0, nod: 0, tilt: 0, wave: 0, up: 0, jaw: 0 };
  switch (action) {
    case "pounce":
    case "intercept":
      pose.dip = pulse(22, 18) + pulse(57, 14) * .8;
      pose.reach = pulse(42, 23);
      pose.both = action === "pounce" || age === 0;
      pose.up = pose.reach * .7;
      break;
    case "bite":
      pose.dip = pulse(29, 22);
      pose.nod = pulse(51, 10);
      pose.jaw = pulse(43, 9);
      pose.reach = pulse(48, 20) * .7;
      break;
    case "pet":
      pose.happy = pulse(45, 50);
      pose.dip = pose.happy * .6;
      pose.tilt = Math.sin(beat * .14) * .18;
      break;
    case "tap":
      pose.reach = pulse(46, 34);
      break;
    case "ball":
      pose.kick = id === 5 ? at(9, 56) : at(30);
      pose.reach = id === 4 ? at(78) : .15;
      pose.both = true;
      break;
    case "acorn":
      pose.reach = id === 1 ? at(18, 79) : at(36, 54);
      pose.up = .75;
      pose.both = true;
      break;
    case "butterfly":
    case "firefly":
    case "bubbles":
      pose.reach = action === "firefly" ? (id === 4 ? at(14, 44, 54) : at(26, 82))
        : action === "butterfly" ? (id === 2 ? at(33, 72) : at(25)) : (id === 1 ? at(15, 61) : at(39, 81));
      pose.both = action === "firefly";
      pose.up = .9;
      break;
    case "photo":
    case "portrait":
      pose.reach = id === 3 ? pulse(40, 35) : at(45);
      pose.both = true;
      pose.happy = at(46);
      break;
    case "surprise":
      pose.reach = pulse(58, 18);
      pose.both = true;
      pose.jaw = pose.reach;
      pose.up = 1;
      break;
    case "feather":
      pose.nod = id === 1 ? at(59) : 0;
      pose.happy = id === 1 ? at(57) : at(80);
      pose.reach = id === 1 ? at(55) : at(75);
      break;
    case "echo":
    case "wave":
      pose.reach = action === "wave" ? at(12 + 10 * id, 88) : pulse(id === 3 ? 23 : 59, 21);
      pose.wave = Math.sin(beat * .42) * pose.reach;
      pose.both = true;
      pose.up = 1;
      pose.happy = pose.reach;
      break;
    case "book":
      pose.nod = pulse(32, 30);
      pose.both = true;
      pose.reach = pulse(45, 30);
      break;
    case "house":
    case "star":
    case "box":
      pose.wave = Math.sin(beat * .31) * pulse(55, 45);
      pose.reach = pulse(50, 42);
      pose.up = 1;
      break;
    case "gift-acorn":
      pose.reach = pulse(44, 30);
      pose.dip = pulse(26, 21);
      break;
  }
  return pose;
}

function raccoonPose({ id, age, time, walk, face, action, beat, lift, lean, dip = 0, speaking, aimY, target }) {
  const side = Math.sign(face) || 1;
  const gesture = raccoonGesture(id, age, action, beat);
  const bob = Math.sin(time * 2.8 + id);
  const air = Math.min(1, Math.max(0, lift / 19));
  dip = Math.max(gesture.dip, dip);
  const step = walk?.sway || 0;
  const sway = walk?.swing || 0;
  const feet = [-1, 1].map(sign => walk?.foot(sign) || { x: 0, y: 0, lift: 0 });
  const hip = {
    x: -step * 2.8 + (feet[0].x + feet[1].x) * .32,
    y: -[26, 31, 37][age] + dip * (6 + age) - (walk?.lift || 0) * 2.6 + (feet[0].y + feet[1].y) * .5,
  };
  const bend = lean * .7 + step * .054 + side * gesture.nod * .2;
  const spine = [20, 26, 32][age];
  const neck = { x: hip.x + Math.sin(bend) * spine, y: hip.y - Math.cos(bend) * spine + bob * .8 + dip * 2 };
  const head = { x: neck.x + face * 3 + bend * 12, y: neck.y - 22 - age * 1.8 + gesture.nod * 6 + aimY * 2,
    angle: gesture.tilt + bend * .62 + .045 * Math.sin(time * 1.7 + id) - face * .08 };
  const legs = [], arms = [];
  for (const sign of [-1, 1]) {
    const foot = feet[sign === -1 ? 0 : 1];
    const kick = sign === side ? gesture.kick : 0;
    const root = { x: hip.x + sign * 9, y: hip.y };
    const ankle = {
      x: sign * (11 + dip * 2 + air * 4) + foot.x + face * foot.lift * 4 + side * kick * 17,
      y: -5 + foot.y - foot.lift * (8 + age) - air * (sign === side ? 10 : 6) - kick * 11,
    };
    const knee = raccoonJoint(root, ankle, 11.6 + age * 2.9, sign * .37 + face * .48);
    legs.push({ root, knee, ankle, sign, pitch: sign * (foot.lift * .32 + air * .45 - kick * .55) });

    const shoulder = { x: neck.x + sign * 14, y: neck.y + 5 + sign * bend * 12 };
    const reach = Math.max(sign === side || gesture.both ? gesture.reach : 0, air * .66);
    const arm = 17 + age * 4;
    const wave = gesture.wave * .48 + (speaking && !action && !walk && sign === side ? .3 + Math.sin(time * 6) * .28 : 0);
    const angle = .55 - age * .09 + reach * (1.27 + .84 * gesture.up) + wave + Math.sin(time * 2 + id) * .09;
    const hand = {
      x: shoulder.x + sign * Math.sin(angle) * (arm + 6 * reach) + sign * sway * face * 9,
      y: shoulder.y + Math.cos(angle) * arm - sign * sway * 5 - reach * 2,
    };
    if (target && (gesture.both || sign === side)) {
      const dx = target.x + (gesture.both ? sign * 7 : 0) - shoulder.x;
      const dy = target.y - shoulder.y;
      const extent = Math.min(1, (arm + 6) / Math.max(1, Math.hypot(dx, dy)));
      const catchWeight = Math.min(1, gesture.reach * 1.24);
      hand.x += (shoulder.x + dx * extent - hand.x) * catchWeight;
      hand.y += (shoulder.y + dy * extent - hand.y) * catchWeight;
    } else if (action === "book" || action === "photo" || (action === "portrait" && id === 3)) {
      const hold = Math.min(1, reach * 1.65);
      hand.x += (neck.x + face * 5 + sign * 13 - hand.x) * hold;
      hand.y += (neck.y + 9 - hold * 15 - hand.y) * hold;
    }
    const elbow = raccoonJoint(shoulder, hand, arm * .56, sign * .78);
    arms.push({ sign, shoulder, elbow, hand, reach });
  }
  return { id, age, time, face, head, neck, hip, legs, arms, gesture, air, step, bend, speaking, aimY, action };
}
