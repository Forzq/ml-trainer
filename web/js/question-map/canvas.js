"use strict";

class QuestionMapCanvas {
  constructor(canvas, graph, onSelect, onZoom) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.graph = graph;
    this.onSelect = onSelect;
    this.onZoom = onZoom;
    this.controller = new AbortController();
    this.pointers = new Map();
    this.labels = [];
    this.selected = null;
    this.hovered = null;
    this.frame = null;
    this.view = { x: 0, y: 0, scale: 1 };
    const xs = graph.nodes.map((node) => node.x), ys = graph.nodes.map((node) => node.y);
    this.bounds = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.bindInput();
    this.resize();
  }

  destroy() {
    this.controller.abort();
    this.resizeObserver.disconnect();
    if (this.frame !== null) cancelAnimationFrame(this.frame);
  }

  resize() {
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    if (!width || !height) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    const { left, right, top, bottom } = this.bounds;
    this.fitScale = Math.min((width - 20) / Math.max(100, right - left + 92),
      (height - 52) / Math.max(100, bottom - top + 92));
    if (this.width && !this.fitted) {
      this.view.x += (width - this.width) / 2;
      this.view.y += (height - this.height) / 2;
    }
    this.width = width;
    this.height = height;
    if (this.fitted !== false) this.fit();
    else this.invalidate();
  }

  fit() {
    const { left, right, top, bottom } = this.bounds;
    const scale = this.fitScale;
    this.view = { x: this.width / 2 - (left + right) * scale / 2,
      y: this.height / 2 - (top + bottom) * scale / 2, scale };
    this.fitted = true;
    this.onZoom(scale);
    this.invalidate();
  }

  zoom(factor, x = this.width / 2, y = this.height / 2) {
    const previous = this.view.scale;
    const scale = Math.max(this.fitScale * .65, Math.min(7, previous * factor));
    this.view = { x: x - (x - this.view.x) * scale / previous,
      y: y - (y - this.view.y) * scale / previous, scale };
    this.fitted = false;
    this.onZoom(scale);
    this.invalidate();
  }

  move(dx, dy) {
    this.view.x += dx;
    this.view.y += dy;
    this.fitted = false;
    this.invalidate();
  }

  select(node, reveal = false) {
    this.selected = node;
    this.hovered = null;
    if (node && reveal) {
      const scale = Math.max(this.view.scale, 1.85);
      this.view = { x: this.width * .42 - node.x * scale, y: this.height * .36 - node.y * scale, scale };
      this.fitted = false;
      this.onZoom(scale);
    }
    this.invalidate();
  }

  point(event) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  hit({ x, y }) {
    const { scale, x: offsetX, y: offsetY } = this.view;
    const label = this.labels.find((item) => x >= item.x && x <= item.x + item.width &&
      y >= item.y && y <= item.y + item.height);
    if (label) return label.node;
    let best = null, closest = 11;
    for (const node of this.graph.nodes) {
      const distance = Math.hypot(node.x * scale + offsetX - x, node.y * scale + offsetY - y);
      if (distance < closest) {
        closest = distance;
        best = node;
      }
    }
    return best;
  }

  bindInput() {
    const signal = this.controller.signal;
    this.canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      const { x, y } = this.point(event);
      const delta = event.deltaY * (event.deltaMode === 1 ? 17 : event.deltaMode === 2 ? 80 : 1);
      this.zoom(Math.exp(-Math.max(-180, Math.min(180, delta)) * .002), x, y);
    }, { signal, passive: false });
    this.canvas.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || this.pointers.size >= 2) return;
      const point = this.point(event);
      if (!this.pointers.size) {
        this.dragOrigin = point;
        this.dragged = false;
      } else {
        this.dragged = true;
      }
      this.pointers.set(event.pointerId, point);
      this.canvas.setPointerCapture(event.pointerId);
    }, { signal });
    this.canvas.addEventListener("pointermove", (event) => {
      const point = this.point(event), previous = this.pointers.get(event.pointerId);
      if (previous) {
        const other = [...this.pointers].find(([id]) => id !== event.pointerId)?.[1];
        this.pointers.set(event.pointerId, point);
        const dx = point.x - previous.x, dy = point.y - previous.y;
        if (other) {
          const before = Math.hypot(other.x - previous.x, other.y - previous.y);
          const after = Math.hypot(other.x - point.x, other.y - point.y);
          this.move(dx / 2, dy / 2);
          if (before > 5 && after > 5) this.zoom(after / before, (point.x + other.x) / 2, (point.y + other.y) / 2);
        } else if (this.dragged || Math.hypot(point.x - this.dragOrigin.x, point.y - this.dragOrigin.y) > 4) {
          const origin = this.dragged ? previous : this.dragOrigin;
          this.dragged = true;
          this.move(point.x - origin.x, point.y - origin.y);
        }
        this.canvas.classList.toggle("is-dragging", this.dragged);
      } else if (!this.pointers.size) {
        this.hovered = this.hit(point);
        this.canvas.classList.toggle("over-question", Boolean(this.hovered));
        this.invalidate();
      }
    }, { signal });
    const release = (event) => {
      if (!this.pointers.delete(event.pointerId) || this.pointers.size) return;
      this.canvas.classList.remove("is-dragging");
      if (event.type === "pointerup" && !this.dragged) {
        const node = this.hit(this.point(event));
        if (node) this.onSelect(node);
      }
    };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      this.canvas.addEventListener(type, release, { signal });
    }
    this.canvas.addEventListener("pointerleave", () => {
      this.hovered = null;
      this.canvas.classList.remove("over-question");
      this.invalidate();
    }, { signal });
    this.canvas.addEventListener("keydown", (event) => {
      const moves = { ArrowLeft: [55, 0], ArrowRight: [-55, 0], ArrowUp: [0, 55], ArrowDown: [0, -55] };
      if (moves[event.key]) this.move(...moves[event.key]);
      else if (["+", "="].includes(event.key)) this.zoom(1.25);
      else if (event.key === "-") this.zoom(.8);
      else if (event.key === "Home") this.fit();
      else return;
      event.preventDefault();
    }, { signal });
    window.addEventListener("ml-theme-change", () => this.invalidate(), { signal });
  }

  invalidate() {
    if (this.frame !== null) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.draw();
    });
  }

  draw() {
    const ctx = this.context, { width, height, dpr } = this;
    if (!ctx || !width || !height) return;
    const { x, y, scale } = this.view;
    const dark = document.documentElement.dataset.theme === "dark";
    const palette = (topic) => dark ? topic.color : topic.light;
    const project = (point) => ({ x: point.x * scale + x, y: point.y * scale + y });
    const focus = this.selected ?? this.hovered;
    const neighbors = new Set(focus?.neighbors.map(({ node }) => node));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const { a, b } of this.graph.links) {
      const start = project(a), end = project(b);
      if (Math.max(start.x, end.x) < 0 || Math.min(start.x, end.x) > width ||
          Math.max(start.y, end.y) < 0 || Math.min(start.y, end.y) > height) continue;
      const active = a === focus || b === focus;
      ctx.globalAlpha = active ? .8 : a.topic === b.topic ? .24 : .18;
      ctx.lineWidth = active ? 1.5 : .75;
      ctx.strokeStyle = a.topic === b.topic ? palette(a.topic) : dark ? "#af9bc6" : "#7d7299";
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
    }
    this.labels = [];
    const visible = [];
    const radius = Math.max(1.5, Math.min(4.5, 1.15 + scale * 1.15));
    for (const node of this.graph.nodes) {
      const point = project(node);
      if (point.x < -5 || point.x > width + 5 || point.y < -5 || point.y > height + 5) continue;
      visible.push({ node, ...point });
      ctx.fillStyle = palette(node.topic);
      ctx.globalAlpha = focus && node !== focus && !neighbors.has(node) ? .56 : .96;
      ctx.beginPath();
      ctx.arc(point.x, point.y, node === focus ? radius + 3 : radius, 0, Math.PI * 2);
      ctx.fill();
      if (node === focus) {
        ctx.strokeStyle = dark ? "#f8f2ff" : "#fff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    if (scale < 1.2) {
      for (const topic of this.graph.topics) {
        const point = project(topic);
        ctx.font = `600 ${width < 560 ? 11 : 14}px "Segoe UI", sans-serif`;
        ctx.textAlign = "center";
        ctx.lineWidth = 6;
        ctx.strokeStyle = dark ? "#13131c" : "#f9f8fd";
        ctx.strokeText(topic.name, point.x, point.y);
        ctx.fillStyle = palette(topic);
        ctx.fillText(topic.name, point.x, point.y);
      }
    }
    ctx.textAlign = "left";
    const priority = (node) => node === focus ? 0 : node === this.hovered ? 1 : neighbors.has(node) ? 2 : 3;
    visible.sort((a, b) => priority(a.node) - priority(b.node));
    for (const point of visible) {
      if (priority(point.node) < 2 || (scale > 1.15 && priority(point.node) === 2) || scale > 1.65) {
        this.drawLabel(point, palette(point.node.topic), dark, focus);
      }
    }
  }

  drawLabel({ node, x, y }, color, dark, focus) {
    const ctx = this.context, active = node === focus;
    ctx.font = `${active ? 650 : 500} 12px "Segoe UI", sans-serif`;
    const maxWidth = Math.min(196, this.width - 30);
    let title = node.card.title;
    if (ctx.measureText(title).width > maxWidth - 14) {
      title = title.slice(0, 40);
      while (ctx.measureText(title + "…").width > maxWidth - 14 && title.length) title = title.slice(0, -1);
      title = title.trimEnd() + "…";
    }
    const length = ctx.measureText(title).width + 14;
    const start = x + length + 12 > this.width ? x - length - 10 : x + 10;
    const label = { node, x: start, y: y - 11, width: length, height: 22 };
    if (this.labels.some((other) => label.x < other.x + other.width + 3 && other.x < label.x + label.width + 3 &&
        label.y < other.y + other.height + 3 && other.y < label.y + label.height + 3)) return;
    this.labels.push(label);
    ctx.fillStyle = active ? color : dark ? "#1b1927" : "#faf8ff";
    ctx.beginPath();
    ctx.roundRect(label.x, label.y, label.width, label.height, 5);
    ctx.fill();
    ctx.fillStyle = active ? (dark ? "#15101d" : "#fff") : dark ? "#efe9fa" : "#342749";
    ctx.fillText(title, label.x + 7, y + 4);
  }
}
