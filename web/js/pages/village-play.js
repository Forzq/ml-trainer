"use strict";

function enableVillagePlay(scene, conversation) {
  const clearing = scene.querySelector(".village-clearing");
  const world = scene.querySelector(".village-world");
  const residents = [...clearing.querySelectorAll(".village-resident")];
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const turns = new Map();
  let focus, pointer, stroke, timer, frame, lure, busy = false;

  function available() {
    return scene.isConnected && !document.hidden && !reducedMotion.matches &&
      !scene.classList.contains("paused") && !document.querySelector("dialog[open]");
  }

  function release() {
    clearTimeout(timer);
    stroke = null;
    lure = null;
    if (focus) {
      focus.removeAttribute("data-curious");
      focus = null;
    }
  }

  function reset() {
    conversation.interrupt();
    cancelAnimationFrame(frame);
    frame = null;
    pointer = null;
    busy = false;
    release();
    for (const button of clearing.querySelectorAll("[data-trick]")) {
      button.querySelector(".resident-motion").getAnimations().forEach(animation => animation.cancel());
      button.removeAttribute("data-trick");
    }
    clearing.querySelectorAll(".village-effect").forEach(effect => effect.remove());
  }

  // Measure the stable button, not the sprite leaning towards the pointer.
  function locate(button) {
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height * .45;
    const dx = pointer.x - x, dy = pointer.y - y;
    return { button, x, y, dx, dy, width: rect.width, height: rect.height,
      age: Number(button.dataset.stage), distance: Math.hypot(dx, dy) / rect.width };
  }

  // Require two changes of direction across the fur, ignoring small hand tremors.
  function stroked({ dx, dy, width, height }) {
    const now = performance.now();
    if (Math.abs(dx) > width * .46 || Math.abs(dy) > height * .44) {
      stroke = null;
      return false;
    }
    if (!stroke || now - stroke.time > 600) {
      stroke = { x: dx, direction: 0, turns: 0, time: now };
      return false;
    }
    const delta = dx - stroke.x;
    if (Math.abs(delta) < width * .12) return false;
    const direction = Math.sign(delta);
    if (stroke.direction && stroke.direction !== direction) stroke.turns++;
    Object.assign(stroke, { x: dx, direction, time: now });
    return stroke.turns >= 2;
  }

  function play(gesture) {
    if (!available() || !pointer || !focus) return reset();
    const actor = locate(focus);
    if (actor.distance > 1) return release();
    let trick = ["pounce", "bite", "tap"][actor.age];
    let partner;
    if (gesture === "stroke") {
      trick = "pet";
    } else if (gesture === "wait") {
      const turn = turns.get(focus) || 0;
      const other = locate(focus.parentElement.querySelector(".village-resident:not([data-curious])"));
      const mixedPair = (actor.age === 0 && other.age === 2) || (actor.age === 2 && other.age === 0);
      if (mixedPair && other.distance <= 1 &&
          actor.dx * other.dx < 0 && Math.abs(actor.dx) > actor.width * .35) {
        partner = other;
        trick = "intercept";
      } else {
        if (turn % 2) trick = villageGifts[focus.dataset.resident];
        turns.set(focus, turn + 1);
      }
    }
    busy = true;
    clearTimeout(timer);
    const target = pointer;
    const caught = () => available() && pointer &&
      Math.hypot(pointer.x - target.x, pointer.y - target.y) < actor.width * .24;
    performVillageTrick(clearing, actor, partner, trick, caught, () => {
      busy = false;
      release();
      conversation.activity();
      if (pointer && pointer !== target && !caught()) frame = requestAnimationFrame(track);
    });
  }

  function track() {
    frame = null;
    if (!pointer || busy) return;
    if (conversation.occupied()) return release();
    if (!available()) return reset();
    const nearby = residents.map(locate).sort((a, b) => a.distance - b.distance);
    // Keep the original playmate across the gap between two passing residents.
    const previous = nearby.find(item => item.button === focus);
    const nearest = lure && previous?.distance < .8 && nearby[0].distance > .35 ? previous : nearby[0];
    const { button, distance, age } = nearest;
    if (distance > 1) return release();
    conversation.interrupt();
    conversation.activity();
    if (focus !== button) {
      release();
      focus = button;
      focus.setAttribute("data-curious", "");
    }
    if (stroked(nearest)) return play("stroke");
    // Let the player lure a youngster out without triggering a chase on a fly-by.
    const now = performance.now();
    if (distance < .32 && !lure) lure = now;
    if (age < 2 && lure && distance > .57 && now - lure > 150) return play("chase");
    clearTimeout(timer);
    timer = setTimeout(() => play("wait"), [420, 520, 650][age]);
  }

  world.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" || event.buttons || conversation.occupied()) return;
    if (event.target.closest(".resident-label") || (!lure && event.target.closest(".village-place"))) {
      pointer = null;
      if (!busy) release();
      return;
    }
    pointer = { x: event.clientX, y: event.clientY };
    if (!busy && !frame) frame = requestAnimationFrame(track);
  });
  world.addEventListener("pointerleave", () => {
    pointer = null;
    if (!busy) release();
  });
  world.addEventListener("pointercancel", () => { if (!conversation.occupied()) reset(); });
  scene.addEventListener("pointerdown", event => {
    // Keep a jumping resident under the mouse until the click has been dispatched.
    if (!event.target.closest(".village-window, .village-view")) reset();
  });
  scene.closest(".village").addEventListener("click", event => {
    if (!event.target.closest(".village-view") && event.target.closest("button")) reset();
  }, true);
  return reset;
}
