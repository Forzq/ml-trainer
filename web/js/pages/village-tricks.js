"use strict";

// In resident order, alternate each raccoon's favourite game with its age-specific move.
const villageGifts = ["star", "acorn", "book", "photo", "box", "house"];
const villageStickers = {
  fire: '<path d="M5 36 35 29M5 29l30 7" stroke-width="6"/><path d="M5 36 35 29M5 29l30 7" stroke="#bc7346" stroke-width="3"/><path fill="#ff8546" d="M20 33C4 33 3 19 10 12Q11 18 14 18Q12 11 22 2Q21 9 28 16L31 11C40 29 28 33 20 33Z"/><path fill="#ffe980" stroke="none" d="M20 32Q8 31 21 16Q32 31 20 32Z"/>',
  drop: '<path fill="#84dbff" d="M20 2Q4 21 8 29C13 42 32 38 32 25Q32 18 20 2Z"/><path d="M13 25q0 6 6 7" stroke="#fff" stroke-width="3"/>',
  sprout: '<path d="M20 38V21" stroke-width="4"/><path fill="#91d157" d="M20 26Q3 25 3 12Q18 10 20 26Z"/><path fill="#b9e36b" d="M20 23Q17 5 37 4Q38 20 20 23Z"/><ellipse cx="20" cy="36" rx="11" ry="3" fill="#99603a"/>',
  oak: '<path fill="#a86742" d="M16 20h8l1 13 5 5H10l5-5Z"/><path fill="#44835d" d="M9 29Q-4 26 5 14Q6 6 14 7Q20-3 29 7Q38 8 36 18Q44 32 27 30L20 27Z"/><path fill="#8dc659" stroke="none" d="M5 21Q3 15 9 12Q8 8 15 9Q22-1 28 10Q38 9 33 20Q27 15 24 22Q14 15 5 21Z"/><path stroke="#dbec80" stroke-width="3" d="M11 14l3-1m5-4 2-1"/><circle fill="#ffcf67" cx="12" cy="24" r="2"/><circle fill="#ffcf67" cx="28" cy="21" r="2"/>',
  ball: '<circle cx="20" cy="20" r="17" fill="#ffe38b"/><path fill="#f57b6b" d="M5 12q14 6 25-6Q11-4 5 12Zm-2 9q20 13 34-4a17 17 0 0 1-34 4Z"/><circle fill="#fff" stroke="none" cx="12" cy="11" r="3"/>',
  butterfly: '<path fill="#cfa7ff" d="M20 19C0-16-5 25 12 23C1 34 17 39 20 25C23 39 39 34 28 23C45 25 40-16 20 19Z"/><path d="M20 27V16l-5-7m5 7 5-7"/><path stroke="#fff1cd" stroke-width="4" d="M8 13l3 3m21-3-3 3"/>',
  bubble: '<circle cx="20" cy="20" r="17" fill="#b3edff55" stroke="#dcfaff"/><path stroke="#fff" stroke-width="3" d="M8 16q2-6 7-7"/><path stroke="#ffc3f4" stroke-width="3" d="M24 33q7-2 9-9"/>',
  note: '<path fill="#ffcc72" d="M13 8L35 2v25c0 8-14 9-14 2q0-6 10-6V11l-14 4v17c-2 7-15 7-14 0q1-6 10-5Z"/>',
  feather: '<path fill="#ffe4ae" d="M6 33Q2 4 36 3l-5 14-8 2 6 2Q21 32 6 33Z"/><path d="M2 38l24-25"/>',
  firefly: '<path fill="#cdf2ff" d="M20 18Q5-5 4 12q0 7 16 6Q36 19 36 12Q35-5 20 18Z"/><circle fill="#553b44" cx="20" cy="15" r="5"/><circle fill="#fff472" stroke="#fffbc5" cx="20" cy="25" r="7"/>',
  star: '<path fill="#ffda62" d="M20 2l5 11 12 2-9 9 2 12-10-6-10 6 2-12-9-9 12-2Z"/><path stroke="#fff9d6" stroke-width="3" d="M12 17l5-1 2-4"/>',
  acorn: '<path fill="#d78a44" d="M7 17Q6 31 20 38Q34 31 33 17Z"/><path stroke="#ffe0a0" stroke-width="3" d="M12 22l2 5"/><path d="M20 9Q18 3 26 2" stroke-width="3"/><path fill="#905534" d="M4 19C3 3 37 3 36 19Z"/><path fill="#93cc76" d="M20 9Q11 10 8 2Q18 1 20 9Z"/>',
  book: '<path fill="#f17471" d="M2 9h36v24H2Z"/><path fill="#fff2cf" d="M5 5Q15 4 20 10Q25 4 35 5v23Q25 27 20 32Q15 27 5 28Z"/><path d="M20 10v22M9 13l6 1m-6 5 6 1m10-6 6-1m-6 7 6-1"/>',
  photo: '<path fill="#fff7df" d="M5 2h30v36H5Z"/><path fill="#9071bc" d="M9 6h22v22H9Z"/><use href="#i-paw" x="11" y="8" width="18" height="18" fill="#ffe8b1" stroke="none"/>',
  box: '<path fill="#88bff7" d="M5 17h30v20H5Z"/><path fill="#ffe18b" d="M16 17h8v20h-8zM20 12C3 12 6-6 20 12C34-6 37 12 20 12Z"/><rect fill="#639cdc" x="2" y="12" width="36" height="8" rx="2"/>',
  house: '<path fill="#efb87a" d="M6 17h28v17H6z"/><path fill="#ed88b6" d="M2 18L20 2l18 16Z"/><path fill="#fff2bd" d="M15 22h10v12H15Z"/><path d="M3 35h34" stroke-width="3"/>',
  heart: '<path fill="#ff7899" d="M20 36C-16 13 12-6 20 10C28-6 56 13 20 36Z"/><path stroke="white" stroke-width="3" d="M8 15q0-4 4-5"/>',
  paw: '<use href="#i-paw" x="3" y="3" width="34" height="34" fill="#ffc599"/>',
  bite: '<path fill="#fff9e1" d="M4 10Q20 1 36 10l-6 12-4-10H14l-4 10ZM8 30l4-7 4 6h8l4-6 4 7Q20 37 8 30Z"/>',
  glint: '<path fill="#fff6b8" d="M20 1Q22 18 39 20Q22 22 20 39Q18 22 1 20Q18 18 20 1Z"/>',
};

function villageEffect(clearing, kind, x, y, frames, duration, message) {
  const bounds = clearing.getBoundingClientRect();
  const effect = document.createElement("span");
  effect.className = "village-effect";
  effect.dataset.effect = kind;
  effect.setAttribute("aria-hidden", "true");
  const inset = message ? 68 : 24;
  effect.style.left = Math.max(inset, Math.min(bounds.width - inset, x - bounds.left)) + "px";
  effect.style.top = Math.max(42, Math.min(bounds.height - 24, y - bounds.top)) + "px";
  if (message) effect.textContent = message;
  else effect.innerHTML = `<svg viewBox="0 0 40 40">${villageStickers[kind]}</svg>`;
  clearing.append(effect);
  const animation = effect.animate(frames, duration);
  animation.onfinish = () => effect.remove();
  return animation;
}

function showVillageGift(clearing, kind, { x, y, dx, dy, width, height }) {
  const side = Math.sign(dx) || 1;
  const start = `translate(${-dx}px, ${-dy + height * .16}px) scale(.4)`;
  const arc = `translate(${-dx / 2}px, ${-dy / 2 - width * .32}px) rotate(15deg)`;
  const paths = {
    star: [start, arc, "rotate(145deg)", "rotate(144deg) scale(1.1)"],
    acorn: [`translate(${-dx - side * width * .25}px, ${-dy + height * .34}px) rotate(${-side * 300}deg)`,
      `translate(${-dx / 2}px, ${-dy / 2}px) rotate(${-side * 120}deg)`, "rotate(16deg)", "rotate(-8deg)"],
    book: [start, "scaleX(.12) rotate(-12deg)", "scaleX(1.1)", "rotate(4deg)"],
    photo: ["scale(.12)", "scale(1.2) rotate(-8deg)", "rotate(8deg)", "rotate(8deg)"],
    box: [start, arc, "scale(1.1, .8)", "translateY(-16px)", "scale(1, 1)"],
    house: [start, "scale(.9) rotate(-12deg)", "rotate(8deg)", "rotate(0deg)"],
  };
  const frames = paths[kind].map(transform => ({ transform, opacity: 1 }));
  frames.push({ transform: "translateY(-14px) scale(.8)", opacity: 0 });
  villageEffect(clearing, kind, x + dx, y + dy, frames, 1100);
  if (kind === "star" || kind === "photo") {
    for (const dir of [-1, 1]) {
      villageEffect(clearing, "glint", x + dx + 25 * dir, y + dy - 14 * dir, [
        { transform: "scale(0)" }, { transform: "scale(.55)" }, { transform: "scale(0)" },
      ], kind === "photo" ? 350 : 950);
    }
  } else if (kind === "house") {
    villageEffect(clearing, "paw", x + dx, y + dy - 22, [
      { transform: "scale(0)" }, { transform: "scale(.65) rotate(-24deg)" },
      { transform: "scale(.65) rotate(24deg)" }, { transform: "scale(0)" },
    ], 1000);
  }
}

function performVillageTrick(clearing, actor, partner, trick, caught, done) {
  const { button, x, y, dx, dy, width, height, age } = actor;
  const sign = Math.sign(dx) || 1;
  const motion = button.querySelector(".resident-motion");
  const targetX = x + dx, targetY = y + dy;
  const pose = (left, top, angle = 0) => `translate(${left}px, ${top}px) rotate(${angle}deg)`;
  const idle = pose(0, 0);
  const lean = pose(dx * .1, 0);
  const crouch = pose(-sign * width * .04, 0);
  const gift = villageGifts.includes(trick);
  const jump = trick === "pounce" || (partner && age === 0);
  let duration = 420;
  let windup;
  if (trick === "pet") {
    windup = [idle, idle, idle];
  } else if (trick === "book") {
    windup = [crouch, idle, lean];
  } else if (trick === "photo") {
    windup = [lean, lean, pose(0, -height * .05)];
  } else if (gift) {
    windup = [crouch, pose(0, -height * .08), lean];
  } else if (jump) {
    // Sample a ballistic arc after the short crouch. Only the root travels here.
    const rise = height * .4 + Math.max(0, -dy) * .24;
    const endY = Math.min(dy * .64, 0) - height * .09;
    windup = [crouch, crouch, crouch];
    for (let i = 1; i <= 7; i++) {
      const t = i / 7;
      windup.push(pose(-sign * width * .04 * (1 - t) + dx * .78 * t, endY * t - 4 * rise * t * (1 - t)));
    }
  } else if (trick === "bite") {
    duration = 490;
    windup = [crouch, crouch, pose(dx * .72, Math.min(0, dy * .6))];
  } else {
    windup = [lean, pose(dx * .42, Math.min(0, dy * .32))];
  }

  const start = getComputedStyle(motion).transform;
  button.dataset.trick = trick;
  if (partner) {
    const other = partner.button;
    other.dataset.trick = trick;
    other.querySelector(".resident-motion").animate([
      idle, idle, pose(partner.dx * .5, -partner.height * .12), idle,
    ].map(transform => ({ transform })), { id: "partner", duration: 920, easing: "ease-in-out" });
  }
  motion.animate([start, ...windup].map(transform => ({ transform })), {
    duration, easing: jump ? "linear" : "ease-in", fill: "forwards",
  }).onfinish = event => {
    const hit = caught();
    const float = (kind, left, top, message) => villageEffect(clearing, kind, left, top, [
      { transform: "scale(.4)", opacity: 0 },
      { transform: "translateY(-8px) scale(1.05)", opacity: 1, offset: .24 },
      { transform: "translateY(-16px)", opacity: 1, offset: .7 },
      { transform: "translateY(-30px)", opacity: 0 },
    ], 920, message);
    if (trick === "pet") {
      float("heart", x + width * .19, y - height * .42);
    } else if (gift) {
      showVillageGift(clearing, trick, actor);
    } else if (!hit) {
      float("miss", x, y - height * .42, ["Плюх!", "Я просто мимо…", "Улизнул!"][age]);
    } else if (jump && !partner) {
      for (const side of [-1, 1]) {
        villageEffect(clearing, "paw", targetX, targetY, [
          { transform: pose(side * 40, 8, side * 35), opacity: 0 },
          { transform: pose(side * 14, 0, side * 20), opacity: 1, offset: .3 },
          { transform: pose(side * 20, -14, side * 12), opacity: 0 },
        ], 620);
      }
    } else {
      float(trick === "bite" ? "bite" : "paw", targetX, targetY + 8);
      if (partner) float("star", partner.x, partner.y - partner.height * .38);
    }
    const landingX = dx * (jump ? .55 : trick === "bite" ? .43 : .1);
    const landing = pose(landingX, 0);
    const stepBack = Math.abs(landingX) > width * .12;
    event.target.cancel();
    const recovery = motion.animate([
      { transform: windup.at(-1), easing: "ease-in" },
      { transform: landing, offset: .24 },
      { transform: landing, offset: .32 },
      { transform: idle },
    ], { id: "land", duration: stepBack ? 800 : 540 });
    recovery.onfinish = () => {
      button.removeAttribute("data-trick");
      partner?.button.removeAttribute("data-trick");
      done();
    };
  };
}
