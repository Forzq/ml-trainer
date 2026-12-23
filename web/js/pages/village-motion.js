"use strict";

// Whole drawings share the still frame's grid and foot anchor. The root animation
// owns the clock, so a pause, seek or interruption never desynchronises the feet.
const villageMotionTracks = new WeakMap();

function villageStep(ms) {
  return ["step-a", "residents", "step-b", "residents"][Math.floor(ms / 145) % 4];
}

function villagePose(button, motion, stroll) {
  const action = button.getAnimations().find(a => a.id === "watch" || a.id === "outing") || motion.getAnimations()[0];
  const idle = ["residents"];
  if (!action) {
    if (stroll?.playState !== "running") return idle;
    const time = stroll.effect.getComputedTiming().progress * 100;
    // The three walking intervals in village-stroll, each 750 ms.
    for (const start of [12, 47, 72]) {
      if (time >= start && time < start + 5) {
        const direction = Number(button.dataset.resident) % 2 ? -1 : 1;
        return [villageStep((time - start) * 150), start === 47 ? -direction : direction];
      }
    }
    return idle;
  }

  const t = action.effect.getComputedTiming().progress * 100;
  if (action.id === "watch") {
    const side = Number(action.effect.target.dataset.watch);
    if (t <= 24 || t >= 76) return [villageStep(action.currentTime), t <= 24 ? side : -side];
    return idle;
  }
  const path = villageMotionTracks.get(action);
  if (action.id === "outing") {
    const pose = path.findLast(point => point.offset <= t / 100) || path[0];
    return [pose.rest || villageStep(action.currentTime), pose.face];
  }
  if (path) {
    const next = path.findIndex(beat => beat[0] > t);
    if (next < 1) return idle;
    const [start, x, lift, facing, compression] = path[next - 1];
    const [end, dest, rise, , landing] = path[next];
    const fraction = (t - start) / (end - start);
    const dt = (t - start) * action.effect.getTiming().duration / 100;
    const face = button.hasAttribute("data-visiting") ? facing : undefined;
    if (lift + (rise - lift) * fraction > .035) return ["jump", face];
    if ((compression < 1 && (landing < 1 || dt < 210)) || (landing < 1 && end - t < 3))
      return ["crouch", face];
    if ((Math.abs(dest - x) > .09 || path[next - 1][5] !== path[next][5]) && !lift && !rise)
      return [villageStep(dt), face];
    return ["residents", face];
  }

  const trick = button.dataset.trick;
  if (trick === "pet") return [action.id === "land" && t > 76 ? "residents" : "crouch"];
  if (action.id === "partner") return [t > 38 && t < 91 ? "jump" : "residents"];
  const leap = trick === "pounce" || (trick === "intercept" && button.dataset.stage === "0");
  if (action.id === "land") {
    if (leap && t < 20) return ["jump"];
    if (t < 47) return ["crouch"];
    return t < 83 && (leap || trick === "bite") ? ["step-a"] : idle;
  }
  if (leap) return [t < 30 ? "crouch" : "jump"];
  if (trick === "bite" || villageGifts.includes(trick)) return [t < 53 ? "crouch" : "jump"];
  return ["step-a"];
}

function enableVillageMotion(scene) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const actors = [...scene.querySelectorAll(".village-resident")].map((button, index) => {
    const sprite = button.querySelector(".raccoon-sprite");
    return { button, sprite, motion: sprite.parentElement, sheet: index < 3 ? 1 : 2,
      still: sprite.style.backgroundImage, stroll: button.getAnimations().find(a => a.animationName === "village-stroll") };
  });
  const sheets = {};
  function preload() {
    if (reduced.matches || sheets[1]) return;
    for (const id of [1, 2]) {
      const poses = sheets[id] = {};
      for (const pose of ["step-a", "step-b", "crouch", "jump"]) {
        const image = new Image();
        image.src = `/static/village/${pose}-${id}.webp`;
        image.decode().then(() => { poses[pose] = image; }).catch(() => {});
      }
    }
  }
  preload();
  const timer = setInterval(() => {
    if (document.hidden) return;
    const paused = reduced.matches || scene.classList.contains("paused") || document.querySelector("dialog[open]");
    if (!paused) preload();
    for (const actor of actors) {
      const { button, sprite, motion, still, sheet, stroll } = actor;
      const [pose, facing] = paused ? ["residents"] : villagePose(button, motion, stroll);
      const image = sheets[sheet]?.[pose];
      if (image !== actor.image) {
        sprite.style.backgroundImage = image ? `url("${image.src}")` : still;
        actor.image = image;
      }
      if (actor.facing !== facing) {
        sprite.style.scale = facing ? `${facing} 1` : "";
        actor.facing = facing;
      }
    }
  }, 65);
  return () => clearInterval(timer);
}
