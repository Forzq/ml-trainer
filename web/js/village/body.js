"use strict";

function drawRaccoonTail(b, pose) {
  const { hip, face, time, step, air, id } = pose;
  const side = id % 2 ? 1 : -1;
  const wag = -.15 + .14 * Math.sin(time * 2.6 + id) + step * .14 - air * .22;
  b.local(hip.x, hip.y + 3, wag * side, () => {
    const path = "M0 5C14 14 23 5 28 -12C37 -42 62 -37 65 -15Q69 11 44 15Q23 20 0 11Z";
    b.shape(path, b.shade(b.cream, -25, 45), "#583b3e", 1.1);
    b.ctx.save();
    b.ctx.clip(new Path2D(path));
    b.shape("M40 -39Q63 -23 64 -5L74 -4 73 -42ZM31 -25Q51 -20 56 13L46 17Q45 -10 26 -13ZM21 -5Q33 -1 33 21L23 22Q25 6 15 3Z",
      b.shade(b.dark, -25, 43));
    b.shape("M29 -12Q45 -47 63 -21", null, "#fff1c773", 3);
    b.ctx.restore();
  }, side * (.93 + side * face * .08), .95);
}

function drawRaccoonLeg(b, { root, knee, ankle, sign, pitch }, age) {
  const pants = age === 2 ? ["#956d57", "#69473f", "#3b2b33"] : b.fur;
  b.segment(root, knee, 8.6, pants);
  b.segment(knee, ankle, 6.7, pants);
  b.local(ankle.x, ankle.y, pitch, () => {
    b.oval(1, -.4, 9.4, 5.3, b.dark, "#291e27", .9);
    for (let i = 0; i < 3; i++) b.oval(-2 + i * 4.1, 1, 3.2, 3.6, b.dark);
  }, sign, 1);
}

function drawRaccoonCoat(b, pose) {
  const { age, id, hip, neck, bend, face } = pose;
  const clothed = id === 3 || age > 0;
  b.local(hip.x, hip.y, bend, () => {
    const height = hip.y - neck.y;
    const fabric = clothed ? (id === 4 ? b.cream : b.coat) : b.fur;
    b.local(0, 0, 0, () => {
      b.shape("M-12 -34Q-21 -23 -21 -7Q-21 7 0 8Q22 7 21 -7Q20 -25 12 -34Z",
        b.shade(fabric, -32, 45), "#613941", 1);
      const shirt = id === 3 ? b.coat : b.cream;
      b.oval(face * 2.6, -9, 12, 14, shirt);
      if (clothed) {
        b.shape("M-15 -32Q-21 -22 -21 2L-10 4 -4 -28ZM15 -32Q21 -22 21 2L10 4 4 -28Z",
          b.shade(fabric, -35, 40), "#4b20354d");
        for (const y of [-12, -5]) b.oval(11, y, 1.7, 1.7, b.gold);
        if (id === 4 || id === 5) {
          b.shape("M-14 -31L15 -4", null, "#774338", 4);
          b.shape("M4 -9L21 -11 22 2 6 4Z", b.shade(["#efae64", "#91492a"], -10, 14), "#653831");
          b.oval(13, -4, 2, 2, b.gold);
        }
      }
    }, 1, height / 30);
  });
  b.local(neck.x + face * 2, neck.y + 8, bend, () => {
    if (id === 2) {
      b.shape("M0 0L-12 -6Q-15 0 -12 7L0 3 12 7Q15 0 12 -6Z", b.shade(b.coat, -6, 12), "#85152d");
      b.oval(0, 1, 4, 4, b.coat);
    } else {
      b.shape("M-18 -9Q0 -4 18 -9L16 0 4 9 -15 1Z", b.shade(b.coat, -9, 17), b.coat[2], .8);
      b.shape("M-15 -4Q0 3 16 -4", null, b.coat[0], 1.7);
      if (id === 0) b.star(4, 5, 7);
      if (id === 3 && age > 0) b.shape("M-11 0L-5 10 5 10 11 0", null, "#392c37", 1.6);
    }
  });
}

function drawRaccoonProp(b, pose) {
  const { action, age, id, neck, face, gesture } = pose;
  const camera = id === 3 && (action === "photo" || action === "portrait");
  if (!camera && action !== "book") {
    if (id !== 3 || !age) return;
  }
  const hold = camera || action === "book" ? Math.min(1, gesture.reach * 1.65) : 0;
  const size = age > 0 && id === 3 ? 1 : hold;
  if (size < .02) return;
  b.local(neck.x + face * 4, neck.y + 18 - 24 * hold, pose.bend, () => {
    if (action === "book") {
      b.shape("M-14 -7Q-5 -9 0 -4Q6 -8 14 -7V8Q5 6 0 11Q-6 7 -14 8Z", b.shade(b.coat, -8, 16), "#6b2323");
      b.shape("M-13 -6L-2 -4 0 -2 2 -4 13 -6M0 -2V9", null, "#ffe8a6", 1.6);
    } else {
      b.shape("M-11 -7H-4L-3 -10H3L5 -7H11V7H-11Z", b.shade(["#d5ccc8", "#403447"], -7, 12), "#2c1e30");
      b.oval(0, 0, 6, 6, "#201d32", "#e4c4ae", 1.4);
      b.oval(-1, -2, 2, 2, "#7caedd");
    }
  }, size, size);
}

function drawRaccoonArm(b, arm, pose) {
  const { age, id } = pose;
  const { sign, shoulder, elbow, hand, reach } = arm;
  const sleeve = age || id === 3 ? (id === 4 ? b.cream : b.coat) : b.fur;
  b.segment(shoulder, elbow, 7.3, sleeve);
  b.segment(elbow, hand, 5.9, sleeve);
  const angle = Math.atan2(hand.y - elbow.y, hand.x - elbow.x) - Math.PI / 2;
  b.local(hand.x, hand.y, angle, () => {
    b.oval(0, 0, 7.4, 7.6, b.dark, "#332331", .7);
    b.oval(-sign * 6, -.8, 3.2, 4, b.dark);
    for (let i = -1; i < 2; i++) b.oval(i * 4, 5.7 - Math.abs(i), 2.9, 3.6, b.dark);
    if (reach > .35) {
      b.oval(0, -.2, 3.8, 3.3, "#e29c91");
      for (let i = -1; i < 2; i++) b.oval(i * 3.8, 5.7 - Math.abs(i), 1.35, 1.6, "#f5b2a1");
    }
  });
}

// Draw in depth order. A reaching paw can pass in front of the muzzle.
function drawRaccoon(brush, pose) {
  const c = brush.ctx;
  c.resetTransform();
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  const scale = c.canvas.width / 168;
  c.setTransform(scale, 0, 0, scale, c.canvas.width / 2, c.canvas.height - 14 * scale);
  c.lineCap = c.lineJoin = "round";
  drawRaccoonTail(brush, pose);
  for (const leg of pose.legs) drawRaccoonLeg(brush, leg, pose.age);
  drawRaccoonCoat(brush, pose);
  const front = arm => arm.reach > .42;
  for (const arm of pose.arms) if (!front(arm)) drawRaccoonArm(brush, arm, pose);
  drawRaccoonHead(brush, pose);
  drawRaccoonProp(brush, pose);
  for (const arm of pose.arms) if (front(arm)) drawRaccoonArm(brush, arm, pose);
}
