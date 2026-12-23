"use strict";

function villageDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// A visibility graph is small here. Only the corners of the footprints can
// change the shortest walk. Passing along the outside edge is allowed.
function villageRoute(from, to, obstacles) {
  const inside = (p, r) => p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom;
  const blocks = obstacles.filter(r => !inside(from, r) && !inside(to, r));
  function visible(a, b) {
    return !blocks.some(r => {
      let enter = 0, exit = 1;
      for (const [key, low, high] of [["x", r.left, r.right], ["y", r.top, r.bottom]]) {
        const d = b[key] - a[key];
        if (!d) {
          if (a[key] <= low || a[key] >= high) return false;
          continue;
        }
        const start = (low - a[key]) / d, end = (high - a[key]) / d;
        enter = Math.max(enter, Math.min(start, end));
        exit = Math.min(exit, Math.max(start, end));
      }
      return exit - enter > 1e-7;
    });
  }
  if (visible(from, to)) return [from, to];
  const points = [from, to];
  for (const rect of blocks) {
    for (const x of [rect.left, rect.right]) for (const y of [rect.top, rect.bottom]) {
      if (!blocks.some(r => inside({ x, y }, r))) points.push({ x, y });
    }
  }
  const open = new Set(points);
  const cost = new Map([[from, 0]]), previous = new Map();
  while (open.size) {
    let best, lowest = Infinity;
    for (const point of open) {
      const estimate = (cost.get(point) ?? Infinity) + villageDistance(point, to);
      if (estimate < lowest) { best = point; lowest = estimate; }
    }
    if (!best) return [];
    if (best === to) {
      const path = [];
      for (let node = to; node; node = previous.get(node)) path.unshift(node);
      return path;
    }
    open.delete(best);
    for (const next of open) {
      const length = cost.get(best) + villageDistance(best, next);
      if (length < (cost.get(next) ?? Infinity) && visible(best, next)) {
        cost.set(next, length);
        previous.set(next, best);
      }
    }
  }
  return [];
}

function villageFootprints(world) {
  const height = world.clientHeight;
  return [...world.querySelectorAll("[data-solid], .village-oak:not([hidden])")].map(node => {
    const rect = node.getBoundingClientRect();
    return { left: rect.left - height * .055, right: rect.right + height * .055,
      top: rect.bottom - height * .075, bottom: rect.bottom + height * .04 };
  });
}

// Walk to a landmark, stay there for the conversation and retrace the path.
// Distances determine the beat offsets so short segments don't take a full step.
function villageWalk(button, path, travel, duration, face, rest) {
  const start = path[0];
  const lengths = [0];
  for (let j = 1; j < path.length; j++)
    lengths.push(lengths[j - 1] + villageDistance(path[j - 1], path[j]));
  const frames = [];
  const poses = [];
  function frame(point, offset, next) {
    frames.push({ offset, translate: `${point.x - start.x}px ${point.y - start.y}px` });
    poses.push({ offset, face: next ? Math.sign(next.x - point.x) || face : face, rest: next ? null : rest });
  }
  const offset = i => travel / duration * lengths[i] / (lengths.at(-1) || 1);
  path.forEach((point, i) => frame(point, offset(i), path[i + 1]));
  for (let i = path.length - 1; i >= 0; i--) frame(path[i], 1 - offset(i), path[i - 1]);
  const animation = button.animate(frames, { duration, id: "outing" });
  villageMotionTracks.set(animation, poses);
  return animation;
}
