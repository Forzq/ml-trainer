"use strict";

const raccoonOutfits = [
  ["#ceabff", "#8554c7", "#482577"],
  ["#8cd5aa", "#378473", "#184c49"],
  ["#ff9379", "#c43a3d", "#762333"],
  ["#ffeb91", "#ffae25", "#b25216"],
  ["#94c9fc", "#4475bf", "#213671"],
  ["#ff9aaa", "#cc4b72", "#7d224c"],
];

class RaccoonBrush {
  constructor(canvas, id) {
    this.ctx = canvas.getContext("2d");
    this.id = id;
    this.coat = raccoonOutfits[id];
    this.fur = ["#d9bfb0", "#998382", "#574858"];
    this.cream = ["#fffaf0", "#ffead6", "#ca9884"];
    this.dark = ["#685057", "#422f39", "#221a27"];
    this.gold = ["#fff8a0", "#ffbe32", "#bd5610"];
    this.paths = new Map();
  }

  local(x, y, angle, draw, sx = 1, sy = 1) {
    const c = this.ctx;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(sx, sy);
    draw();
    c.restore();
  }

  shade(colors, y, height) {
    const gradient = this.ctx.createLinearGradient(0, y, -height * .14, y + height);
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
    return gradient;
  }

  shape(path, fill, outline, weight = 1) {
    const c = this.ctx;
    if (typeof path === "string") {
      if (!this.paths.has(path)) this.paths.set(path, new Path2D(path));
      path = this.paths.get(path);
    }
    if (fill) {
      c.fillStyle = fill;
      c.fill(path);
    }
    if (outline) {
      c.lineWidth = weight;
      c.strokeStyle = outline;
      c.stroke(path);
    }
  }

  oval(x, y, rx, ry, fill, edge, weight = 1, angle = 0) {
    const path = new Path2D();
    path.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    if (Array.isArray(fill)) {
      const g = this.ctx.createRadialGradient(x - rx * .25, y - ry * .45, .2, x, y, Math.max(rx, ry) * 1.08);
      fill.forEach((color, i) => g.addColorStop(i / (fill.length - 1), color));
      fill = g;
    }
    this.shape(path, fill, edge, weight);
  }

  segment(from, to, radius, colors) {
    const { x, y } = from;
    const dx = to.x - x, dy = to.y - y;
    const path = new Path2D();
    path.moveTo(x, y);
    path.lineTo(to.x, to.y);
    const length = Math.max(.01, Math.hypot(dx, dy));
    const a = dy * radius / length, b = -dx * radius / length;
    const gradient = this.ctx.createLinearGradient(x - a, y - b, x + a, y + b);
    gradient.addColorStop(0, colors[2]);
    gradient.addColorStop(.28, colors[0]);
    gradient.addColorStop(.67, colors[1]);
    gradient.addColorStop(1, colors[2]);
    this.shape(path, null, gradient, radius * 2);
  }

  star(x, y, r) {
    this.local(x, y, -.12, () => {
      this.shape("M0 -10 L3 -3.4 10 -3 5 2 6 9 0 5.5 -6 9 -5 2 -10 -3 -3 -3.4Z",
        this.shade(this.gold, -10, 20), "#a9491a", 1.3);
      this.shape("M-5 -2L-2 -2 0 -6", null, "#ffffbd", 1.5);
    }, r / 10, r / 10);
  }
}
