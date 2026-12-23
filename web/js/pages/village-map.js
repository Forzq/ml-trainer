"use strict";

const villageFurniture = {
  planks: [12, 118, 456, 286], frame: [510, 75, 452, 332], bench: [1017, 54, 499, 354],
  lamp: [111, 427, 264, 560], swing: [427, 488, 531, 490], gazebo: [985, 419, 540, 569],
};

function villageSites(projects, { mastered, total }) {
  const milestones = [
    ["frame", 5, "каркас скамейки"], ["bench", 15, "скамейка"],
    ["lamp", 30, "фонарь"], ["swing", 50, "качели"], ["gazebo", 75, "беседка"],
  ].map(([id, percent, name]) => ({ id, name, count: Math.ceil(total * percent / 100) }));
  const built = new Set(milestones.filter(m => total && mastered >= m.count).map(m => m.id));
  const seat = built.has("bench") ? "bench" : built.has("frame") ? "frame" : "planks";
  const sites = [
    { id: "lake", name: "Озеро", x: 16, y: 51, symbol: "drop" },
    { id: "hill", name: "У домиков", x: 84, y: 49, symbol: "house" },
    { id: seat === "bench" ? "bench" : "workshop", x: 32, y: 64, width: 7.5, art: seat,
      name: { bench: "Скамейка", frame: "Каркас скамейки", planks: "Доски для скамейки" }[seat] },
  ];
  if (built.has("lamp")) sites.push({ id: "lamp", name: "Фонарь", art: "lamp", x: 69, y: 61, width: 3.5 });
  if (built.has("swing")) sites.push({ id: "swing", name: "Качели", art: "swing", x: 9, y: 72, width: 8.5 });
  if (built.has("gazebo")) sites.push({ id: "gazebo", name: "Беседка", art: "gazebo", x: 93, y: 72, width: 10 });
  projects.forEach((project, i) => {
    if (project.stage) sites.push({ id: ["garden", "album", "treehouse"][i], name: project.title,
      project, x: [24, 50, 76][i], y: i === 1 ? 46 : 52, width: 5 + project.stage * 1.65 });
  });
  const next = milestones.find(m => !built.has(m.id));
  if (!total) return { sites, goal: "В этом направлении пока нет вопросов" };
  return { sites, goal: next ? `Следующая постройка — ${next.name} · освоено ${mastered} из ${next.count}` : "Все постройки на месте" };
}

function villagePanorama({ sites, goal }, projects) {
  const furniture = { file: "furniture", width: 1536, height: 1024 };
  const buildings = sites.map(({ id, name, x, y, width, art, project, symbol }) => {
    const sprite = project ? projectSprite(project, project.stage) : art ?
      villageSprite("place-art", furniture, villageFurniture[art]) :
      `<svg viewBox="0 0 40 40" aria-hidden="true">${villageStickers[symbol]}</svg>`;
    return `<button type="button" class="village-place" data-site="${id}" ${symbol ? "data-pin" : "data-solid"}
      aria-label="Прогулка · ${name}" title="${name} · позвать енотов"
      style="left:${x}%;bottom:${100 - y}%;width:${width ? width + "%" : "36px"}">${sprite}</button>`;
  }).join("");
  return `<div class="village-atlas">
    <div class="village-window" tabindex="0" role="region" aria-label="Панорама деревни, листай влево и вправо">
      <div class="village-world">
        ${buildings}
        <div class="village-sky" aria-hidden="true"></div>
        <div class="village-clearing" role="group" aria-label="Поляна">${projects.map(projectClearing).join("")}</div>
      </div>
    </div>
    <div class="village-view" role="group" aria-label="Места деревни">
      ${["Озеро", "Поляна", "Домики"].map((name, i) => `<button type="button" data-zone="${i}">${name}</button>`).join("")}
    </div>
    <button class="village-tracking village-view" type="button" hidden></button>
  </div>
  <div class="village-goal"><span>${goal}</span><button type="button" data-diary>Воспоминания</button></div>`;
}

const villageOutings = {
  lake: ["Давай посчитаем круги на воде!", "Вижу семь. А восьмой оказался носом лягушки."],
  hill: ["Заглянем за домики? Там кто-то наследил.", "Это наши вчерашние следы. Узнаю отпечаток хвоста!"],
  workshop: ["Поможешь подобрать доску для скамейки?", "Вот эта пахнет сосной. Оставим её для спинки!"],
  bench: ["Прочтём ещё главу на нашей скамейке?", "Подвинься чуть-чуть, я тоже хочу видеть картинки."],
  lamp: ["Посмотрим, зажёгся ли фонарь?", "Под ним уже целый хоровод мотыльков!"],
  swing: ["Кто первый на качели?", "Давай по очереди! Я пока подержу верёвку."],
  gazebo: ["Пойдём в беседку, я принесу чай.", "А у меня есть варенье. Осторожно, липкие лапы!"],
  garden: ["Поищем самый яркий огонёк в саду?", "Нашёлся! Он сел прямо мне на нос."],
  album: ["Посмотрим наши первые фотографии?", "Мы тут такие маленькие, а хвосты уже огромные!"],
  treehouse: ["Успеем к закату в домик на дереве?", "Смотри, отсюда видно все крыши деревни!"],
};

function enableVillageMap(scene, memory, { sites }) {
  const viewport = scene.querySelector(".village-window");
  const world = scene.querySelector(".village-world");
  const tracking = scene.querySelector(".village-tracking");
  const zones = scene.querySelectorAll("[data-zone]");
  const residents = [...world.querySelectorAll(".village-resident")];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let camera, drag, manual = false, focus, suppress = false;
  const span = () => viewport.scrollWidth - viewport.clientWidth;
  const zone = () => Math.round(viewport.scrollLeft / (span() || 1) * 2);
  function pan(x, smooth = true) {
    viewport.scrollTo({ left: Math.max(0, Math.min(span(), x)), behavior: smooth && !reduced.matches ? "smooth" : "instant" });
  }
  function mark() {
    zones.forEach((button, i) => button.setAttribute("aria-pressed", String(i === zone())));
  }
  function detach() {
    cancelAnimationFrame(camera);
    tracking.hidden = true;
    focus = null;
  }
  function manualView() {
    detach();
    manual = true;
  }
  function follow(button) {
    detach();
    manual = false;
    focus = button;
    tracking.hidden = false;
    tracking.textContent = `${villagers[button.dataset.resident].name}  ×`;
    tracking.title = "Открепить камеру";
    function tick() {
      if (!focus || !scene.isConnected) return;
      const rect = focus.getBoundingClientRect();
      const dx = rect.left + rect.width / 2 - viewport.getBoundingClientRect().left - viewport.clientWidth / 2;
      if (Math.abs(dx) > 1) pan(viewport.scrollLeft + dx * .18, false);
      camera = requestAnimationFrame(tick);
    }
    tick();
  }
  tracking.onclick = manualView;
  zones.forEach((button, i) => button.onclick = () => {
    manualView();
    if (i === 1) manual = false;
    pan(i / 2 * span());
  });
  viewport.onscroll = mark;
  viewport.addEventListener("wheel", event => { if (event.deltaX) manualView(); }, { passive: true });
  viewport.addEventListener("keydown", event => {
    if (["ArrowLeft", "ArrowRight"].includes(event.key)) manualView();
  });
  viewport.addEventListener("pointerdown", event => {
    suppress = false;
    if (event.isPrimary && !event.button) drag = { id: event.pointerId, x: event.clientX, start: viewport.scrollLeft };
  });
  viewport.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId || !event.buttons) return;
    const dx = event.clientX - drag.x;
    if (!suppress && Math.abs(dx) < 7) return;
    manualView();
    suppress = true;
    viewport.setPointerCapture(event.pointerId);
    pan(drag.start - dx, false);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture", "pointerleave"]) {
    viewport.addEventListener(type, event => {
      // Touch transfers implicit capture from the pressed sprite to the viewport.
      if (event.type === "lostpointercapture" && event.target !== viewport) return;
      if (event.pointerId === drag?.id) drag = null;
    });
  }
  scene.closest(".village").addEventListener("click", event => {
    if (suppress && event.detail && viewport.contains(event.target)) event.stopImmediatePropagation();
    suppress = false;
  }, true);
  let width = viewport.clientWidth;
  const resize = new ResizeObserver(() => {
    if (width === viewport.clientWidth) return;
    width = viewport.clientWidth;
    scene.dispatchEvent(new Event("village-resize"));
    detach();
    manual = false;
    pan(span() / 2, false);
  });
  resize.observe(viewport);
  pan(span() / 2, false);
  mark();

  function desire(actor) {
    const sky = world.querySelector(".village-sky");
    const wishes = [...villageTraits[actor].places];
    if (["rain", "storm"].includes(sky.dataset.weather)) wishes.unshift("gazebo");
    if (sky.dataset.light === "night" && actor === 0) wishes.unshift("lamp");
    const available = wishes.map(id => sites.find(site => site.id === id)).filter(Boolean);
    const recent = memory.data.memories[actor].find(event => villageOutings[event.kind]);
    return available.find(site => site.id !== recent?.kind) || available[0];
  }

  function choose(id, actor) {
    const { events, memories } = memory.data;
    const active = events.slice(0, 2).map(event => event.actor);
    const candidates = residents.map((_, i) => i).filter(i => !active.includes(i));
    const enjoys = i => villageTraits[i].places.includes(id);
    const keen = candidates.filter(enjoys);
    const pool = keen.length ? keen : candidates;
    actor ??= pool[Math.floor(Math.random() * pool.length)];
    id ??= desire(actor).id;
    const partner = memory.partner(actor);
    const [line, reply] = villageOutings[id];
    const shared = memories[actor].find(m => m.kind === id && [m.actor, m.partner].includes(partner));
    const recalled = shared ? "Помнишь, как мы здесь были? " : "";
    return { id, cast: [actor, partner], line: recalled + line, reply };
  }

  function outing(id, actor, automatic) {
    const game = choose(id, actor);
    const place = world.querySelector(`[data-site="${game.id}"]`);
    const rect = place.getBoundingClientRect();
    const pair = game.cast.map(i => residents[i]);
    const height = world.clientHeight;
    const size = pair[0].offsetWidth;
    const x = rect.left + rect.width / 2;
    const seated = ["bench", "gazebo"].includes(game.id);
    const swinging = game.id === "swing";
    const side = pair[0].getBoundingClientRect().left < pair[1].getBoundingClientRect().left ? -1 : 1;
    const blocks = villageFootprints(world);
    const paths = pair.map((button, i) => {
      const box = button.getBoundingClientRect();
      const start = { x: box.left + box.width / 2, y: box.bottom };
      const target = { x: x + side * (i ? -1 : 1) * (seated ? rect.width * .24 : size * .54),
        y: rect.bottom + height * (seated || swinging ? .055 : .13) };
      if (swinging) target.x = i ? x + rect.width * .77 : x;
      const path = villageRoute(start, target, blocks);
      if ((seated || (swinging && !i)) && path.length)
        path.push({ x: target.x, y: rect.bottom - rect.height * (game.id === "gazebo" ? .105 : .235) });
      return path;
    });
    if (paths.some(path => !path.length)) return null;
    const distance = Math.max(...paths.map(path => path.slice(1).reduce((sum, p, j) => sum + villageDistance(p, path[j]), 0)));
    const travel = Math.min(5600, Math.max(1700, distance / size * 520));
    const duration = travel * 2 + 4200;
    const animations = pair.map((button, i) => {
      button.setAttribute("data-playing", "");
      button.dataset.exploring = game.id;
      const sit = seated || (swinging && !i);
      return villageWalk(button, paths[i], travel, duration, (swinging ? -1 : side) * (i ? 1 : -1), sit ? "crouch" : "residents");
    });
    if (swinging) {
      animations.push(pair[0].querySelector(".resident-motion").animate([
        { translate: "0 0" }, { translate: "0 -12%", scale: "1.1" }, { translate: "0 0" },
      ], { delay: travel, duration: 1400, iterations: 3, easing: "ease-in-out" }));
    }
    // Other villagers can leave on errands of their own while the pair is away.
    const roamers = residents.filter(button => !pair.includes(button));
    const walkers = [roamers[0], roamers.at(-1)];
    walkers.forEach((button, i) => {
      const box = button.getBoundingClientRect();
      const ground = world.getBoundingClientRect();
      const goalX = i ? .72 + Math.random() * .08 : .2 + Math.random() * .08;
      const finish = { x: ground.left + ground.width * goalX, y: ground.top + height * (.76 + Math.random() * .11) };
      if (Math.abs(finish.x - x) < size * 1.6) return;
      const path = villageRoute({ x: box.left + box.width / 2, y: box.bottom }, finish, blocks);
      if (!path.length) return;
      button.setAttribute("data-playing", "");
      animations.push(villageWalk(button, path, duration * (.3 + Math.random() * .12), duration, i ? -1 : 1, "residents"));
    });
    const clearing = scene.querySelector(".village-clearing");
    clearing.dataset.game = game.id;
    place.classList.add("visited");
    if (!automatic || !manual) follow(pair[0]);
    const icon = document.createElement("span");
    icon.className = "village-souvenir";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = `<svg viewBox="0 0 40 40">${villageStickers[villageTraits[game.cast[0]].gift]}</svg>`;
    pair[0].append(icon);
    icon.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, offset: .18 },
      { opacity: 1, offset: .8 }, { opacity: 0, transform: "translateY(-8px)" }], { delay: travel, duration: 4200 });
    return { ...game, duration, commit: () => memory.remember(game), stop() {
      icon.remove();
      animations.forEach(a => a.cancel());
      [...pair, ...walkers].forEach(button => {
        button.removeAttribute("data-playing");
        delete button.dataset.exploring;
      });
      place.classList.remove("visited");
      delete clearing.dataset.game;
      if (focus) { detach(); pan(span() / 2); }
    } };
  }
  return {
    outing,
    desire,
    overview() { detach(); manual = false; pan(span() / 2); },
    get outside() { return manual && zone() !== 1; },
    zonePlace() { return zone() === 0 ? "lake" : "hill"; },
    destroy() { resize.disconnect(); detach(); },
  };
}
