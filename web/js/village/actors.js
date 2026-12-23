"use strict";

const villageGamePoses = new WeakMap();
const villageTrickTargets = new WeakMap();
const villageReturnSteps = new WeakMap();

function gamePosture(animation, beat) {
  const keys = villageGamePoses.get(animation);
  const next = keys.findIndex(key => key[0] > beat);
  if (next < 1) return { angle: 0, dip: 0 };
  const [a, x1, y1, turnA = 0, heightA = 1] = keys[next - 1];
  const [b, x2, y2, turnB = 0, heightB = 1] = keys[next];
  const fraction = (beat - a) / (b - a);
  return {
    stride: !y1 && !y2 && Math.abs(x2 - x1) > .09
      ? raccoonStride(fraction, (x2 - x1) * 120, 0, 2) : null,
    angle: (turnA + (turnB - turnA) * fraction) * Math.PI / 180,
    dip: (1 - heightA - (heightB - heightA) * fraction) * 4.5,
  };
}

class VillageActor {
  constructor(button) {
    this.button = button;
    this.id = Number(button.dataset.resident);
    this.age = Number(button.dataset.stage);
    this.motion = button.querySelector(".resident-motion");
    this.brush = new RaccoonBrush(button.querySelector("canvas"), this.id);
    this.inward = this.id % 2 ? -1 : 1;
    this.face = this.inward * .42;
    this.aimY = 0;
    this.time = this.id * 1.37;
    this.walkWeight = 0;
  }

  measure() {
    const style = getComputedStyle(this.button);
    this.stride = parseFloat(style.getPropertyValue("--stride")) * 1.2;
    this.depth = parseFloat(style.getPropertyValue("--depth")) * this.button.offsetHeight * 1.2 /
      Math.max(1, this.button.offsetWidth);
    const canvas = this.brush.ctx.canvas;
    const size = Math.min(520, Math.max(210, Math.ceil(this.button.offsetWidth * 1.4 * (devicePixelRatio || 1.5))));
    if (canvas.width !== size) canvas.width = canvas.height = size;
    this.draw(0);
  }

  draw(dt) {
    const { button, motion, id, age, inward } = this;
    this.time += dt;
    const track = button.getAnimations().find(animation => animation.animationName === "village-stroll");
    const travel = track?.effect.getComputedTiming().progress ?? 0;
    const path = raccoonWalk(travel, this.stride, this.depth);
    const playing = button.hasAttribute("data-playing");
    const trick = button.dataset.trick;
    const curious = button.hasAttribute("data-curious");
    const speaking = button.classList.contains("speaking");
    const active = trick || playing;
    const walking = path && !active && !curious && track.playState === "running";
    const mix = dt ? 1 - Math.exp(-dt * 14) : 1;
    this.walkWeight += (Number(Boolean(walking)) - this.walkWeight) * mix;
    let walk = null;
    if (path && this.walkWeight > .01) {
      const w = this.walkWeight;
      walk = { lift: path.lift * w, sway: path.sway * w, swing: path.swing * w,
        foot(sign) {
          const foot = path.foot(sign);
          return { x: foot.x * w, y: foot.y * w, lift: foot.lift * w };
        } };
    }

    const game = playing ? button.closest(".village-clearing").dataset.game : "";
    const action = game || (trick === "acorn" ? "gift-acorn" : trick);
    let targetPaw;
    let beat = 0, lift = 0, lean = 0, dip = 0, target = inward * .42, aimY = 0, offset = 0;
    if (walking) target = path.dx ? Math.sign(path.dx) : inward * .2;
    if (active) {
      const animation = motion.getAnimations()[0];
      if (animation) {
        const progress = animation.effect.getComputedTiming().progress || 0;
        beat = playing || animation.id === "partner" ? 100 * progress :
          animation.id === "land" ? 50 + 50 * progress : 50 * progress;
        const matrix = getComputedStyle(motion).transform;
        const transform = new DOMMatrixReadOnly(matrix === "none" ? undefined : matrix);
        const unit = 120 / Math.max(1, button.offsetWidth);
        lift = -transform.m42 * unit;
        offset = transform.m41;
        const returnDistance = villageReturnSteps.get(animation);
        if (returnDistance && progress > .32) {
          walk = raccoonStride((progress - .32) / .68, returnDistance, 0, 2);
        }
        if (["pounce", "tap", "intercept"].includes(trick)) {
          const point = villageTrickTargets.get(button);
          if (point) targetPaw = { x: (point.x - offset) * unit, y: point.y * unit + lift };
        }
        lean = Math.max(-.25, Math.min(.25, offset * unit / 110));
        if (playing) {
          const posture = gamePosture(animation, beat);
          walk = posture.stride;
          lean = posture.angle;
          dip = posture.dip;
          const gameData = villageGames.find(item => item.id === game);
          target = Math.sign(gameData.cast.find(other => other !== id) - id) * .85;
          aimY = ["butterfly", "bubbles", "firefly", "wave"].includes(game) ? -.8 : .2;
        }
      }
    }
    if (curious) {
      target = Number(button.style.getPropertyValue("--look-x"));
      aimY = Number(button.style.getPropertyValue("--look-y"));
      if (!active) lean = target * .15;
    }
    this.face += (target - this.face) * mix;
    this.aimY += (aimY - this.aimY) * mix;
    const pose = raccoonPose({ id, age, time: this.time, walk, face: this.face, aimY: this.aimY,
      action, beat, lift, lean, dip, speaking, target: targetPaw });
    drawRaccoon(this.brush, pose);
    if (active || this.shadowMoving) {
      button.style.setProperty("--shadow-x", offset + "px");
      button.style.setProperty("--shadow-scale", 1 - pose.air * .34);
      this.shadowMoving = active;
    }
  }
}

function animateVillageActors(scene) {
  const actors = [...scene.querySelectorAll(".village-resident")].map(button => new VillageActor(button));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let frame, last, visible = true;
  const resize = new ResizeObserver(() => actors.forEach(actor => actor.measure()));
  resize.observe(scene);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  });
  visibility.observe(scene);
  const village = scene.closest(".village");
  const pause = new MutationObserver(update);
  pause.observe(scene, { attributes: true, attributeFilter: ["class"] });
  pause.observe(village, { subtree: true, attributes: true, attributeFilter: ["open"] });

  function tick(now) {
    if (!scene.isConnected) return;
    if (now - last >= 1000 / 32) {
      const dt = Math.min((now - last) / 1000, .08);
      for (const actor of actors) actor.draw(dt);
      last = now;
    }
    frame = requestAnimationFrame(tick);
  }

  function update() {
    cancelAnimationFrame(frame);
    if (!visible || document.hidden || !scene.isConnected) return;
    if (reduced.matches || scene.classList.contains("paused") || village.querySelector("dialog[open]")) {
      actors.forEach(actor => actor.draw(0));
      return;
    }
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  actors.forEach(actor => actor.measure());
  document.addEventListener("visibilitychange", update);
  reduced.addEventListener("change", update);
  update();
  return () => {
    cancelAnimationFrame(frame);
    visibility.disconnect();
    resize.disconnect();
    pause.disconnect();
    document.removeEventListener("visibilitychange", update);
    reduced.removeEventListener("change", update);
  };
}
