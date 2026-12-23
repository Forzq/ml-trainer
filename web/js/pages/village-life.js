"use strict";

function villageToys() {
  const toys = { acorn: "Жёлудь", ball: "Мяч", fire: "Костёр" };
  return `<div class="village-toys" role="group" aria-label="Играть с енотами">
    <span role="status"></span>
    ${Object.entries(toys).map(([id, name]) => `<button type="button" data-toy="${id}" aria-pressed="false">
      <svg viewBox="0 0 40 40" aria-hidden="true">${villageStickers[id]}</svg><span>${name}</span>
    </button>`).join("")}
  </div>`;
}

function enableVillageDrag(scene, select, drop) {
  const bar = scene.querySelector(".village-toys");
  let drag, skipClick;
  bar.addEventListener("pointerdown", event => {
    const button = event.target.closest("[data-toy]");
    if (!button || button.disabled || !event.isPrimary || event.button !== 0 || drag) return;
    skipClick = false;
    button.setPointerCapture(event.pointerId);
    drag = { button, id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  bar.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    if (!drag.icon) {
      if (Math.hypot(x - drag.x, y - drag.y) < 7) return;
      select(drag.button.dataset.toy);
      drag.icon = drag.button.querySelector("svg").cloneNode(true);
      drag.icon.classList.add("held-toy");
      bar.append(drag.icon);
    }
    drag.icon.style.left = x + "px";
    drag.icon.style.top = y + "px";
  });
  function finish(event) {
    if (drag?.id !== event.pointerId) return;
    if (drag.icon) {
      drag.icon.remove();
      skipClick = true;
      if (event.type === "pointerup") {
        drop(document.elementFromPoint(event.clientX, event.clientY), event.clientX, event.clientY);
      } else select(null);
    }
    drag = null;
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) bar.addEventListener(type, finish);
  // Pointer capture sends the release click back to the original toy.
  scene.closest(".village").addEventListener("click", event => {
    if (skipClick && event.detail && bar.contains(event.target)) event.stopImmediatePropagation();
    skipClick = false;
  }, true);
}

// Each meeting has two speakers. Times 0–26 and 74–100 are reserved for travel.
// While the residents meet, prop heights are measured above the grass.
const villageVisits = {
  plant: {
    line: "А если закопать этот жёлудь здесь? Утром будет тень!",
    reply: "Пока тени хватит только одному муравью. Принесу воды!",
    play(move, prop) {
      move(0, [33, .09, 0, "sit"], [48, .09, 0, "sit"], [56, 0, .13], [62, 0, 0]);
      move(1, [38, 0, 0], [48, -.08, 0, "sit"], [59, -.08, 0, "sit"], [67, 0, 0]);
      prop("acorn", [9, .5, 1.4], [23, .5, .15, 160], [29, .5, .33, 180], [37, .5, .14, 220], [48, .5, 0, 240, .1]);
      prop("glint", [48, .5, .1, 0, .3], [55, .5, .38, 90], [62, .5, .52, 135, .1]);
    },
  },
  water: {
    line: "Я за водой! Присмотри за ростком, пока меня нет.",
    reply: "Ого, уже два новых листика! Один мне щекочет нос.",
    play(move, prop) {
      move(0, [31, .06, 0, "sit"], [49, .06, 0, "sit"], [61, 0, 0]);
      move(1, [44, -.09, 0, "sit"], [51, -.09, 0, "sit"], [57, 0, .18], [63, 0, 0]);
      for (const t of [28, 35, 42]) prop("drop", [t, .17, .46, -22, .45], [t + 4, .36, .65, 0, .6], [t + 9, .5, .18, 0, .25]);
      prop("heart", [52, .5, .3, 0, .2], [63, .5, .89, 8, .8], [72, .5, 1.15, 0, .45]);
    },
  },
  harvest: {
    line: "Спорим, если подпрыгну, с ветки упадёт жёлудь?",
    reply: "Сразу три! Пойду угощу остальных.",
    play(move, prop) {
      move(0, [30, 0, 0, "sit"], [36, .13, .32], [42, 0, 0, "sit"], [54, 0, 0]);
      move(1, [42, 0, 0], [49, -.09, .18], [55, 0, 0, "sit"], [68, 0, 0, "sit"]);
      for (const i of [.22, .52, .8]) {
        prop("acorn", [37, .5, .49, 0, .45], [46, i, 1 - i * .35, 140, .67],
          [55, i, .12, 340, .67], [64, i, .17, 360, .67], [71, .9, .38, 380, .25]);
      }
    },
  },
  pass: {
    line: "Лови! Только аккуратно, у него сегодня очень прыгучее настроение.",
    reply: "Я тоже умею так скакать. Раз, два… гол!",
    play(move, prop) {
      move(0, [29, 0, 0, "sit"], [35, .1, .14], [41, 0, 0], [61, 0, 0], [67, .1, .23], [73, 0, 0]);
      move(1, [42, 0, 0, "sit"], [49, -.08, .28], [55, 0, 0, "sit"], [62, 0, 0]);
      prop("ball", [18, .5, .13], [34, .12, .43, -120], [41, .5, 1.25, 45], [49, .9, .85, 180],
        [54, .7, .14, 270], [62, .4, 1.17, 370], [67, .11, .75, 460], [78, .5, 1.85, 640, .4]);
    },
  },
  fireside: {
    line: "У меня есть песня для костра. Подхватишь припев?",
    reply: "Конечно! Только тихо, вон там уже спят ежата.",
    play(move, prop) {
      for (const i of [0, 1]) {
        move(i, [32, 0, 0, "sit"], [68, 0, 0, "sit"]);
        for (const t of [31, 44]) {
          const start = t + i * 11;
          prop("note", [start, i, .62, -10, .45], [start + 8, i, 1, 14, .8], [start + 16, .5, 1.35, -8, .28]);
        }
      }
      prop("fire", [23, .5, .08, 0, .2], [32, .5, .23, -4, 1.32], [55, .5, .23, 3, 1.45], [71, .5, .21, -2, 1.2], [80, .5, .05, 0, .2]);
    },
  },
  wish: {
    line: "Видишь звезду над ёлками? Быстрее, загадай желание!",
    reply: "Чтобы мы всегда жили рядом. Ой, вслух же нельзя…",
    play(move, prop) {
      move(0, [36, 0, 0], [44, .06, .23], [51, 0, 0, "sit"], [65, 0, 0, "sit"]);
      move(1, [39, 0, 0, "sit"], [63, 0, 0, "sit"]);
      prop("star", [18, 0, 1.94, 0, .45], [42, .5, 1.4, 180, 1.17], [58, 1, .8, 320, .32]);
      for (const i of [0, .5, 1]) prop("glint", [52, 1, .8, 0, .25], [61, i, 1.35, 75, .7], [69, i, 1.65, 100, .1]);
    },
  },
};

function villageLife(scene, memory) {
  const clearing = scene.querySelector(".village-clearing");
  const sky = scene.querySelector(".village-sky");
  const residents = [...clearing.querySelectorAll(".village-resident")];
  const oak = document.createElement("span");
  oak.className = "village-oak";
  oak.setAttribute("role", "img");
  clearing.append(oak);
  let lastPair = [], turn = 0;

  function draw({ stage }) {
    oak.hidden = !stage;
    oak.dataset.growth = stage;
    oak.setAttribute("aria-label", ["", "Росток", "Молодой дубок", "Дуб с желудями"][stage]);
    oak.innerHTML = stage ? `<svg viewBox="0 0 40 40">${villageStickers[stage === 1 ? "sprout" : "oak"]}</svg>` : "";
    const tool = scene.querySelector('[data-toy="acorn"]');
    tool.querySelector("span").textContent = ["Жёлудь", "Полить", "Полить", "Собрать"][stage];
    tool.querySelector("svg").innerHTML = stage === 1 || stage === 2 ? villageStickers.drop : villageStickers.acorn;
  }
  memory.subscribe(draw);

  function choose() {
    const { light, weather } = sky.dataset;
    const night = light ? light === "night" : new Date().getHours() >= 20 || new Date().getHours() < 6;
    if (memory.data.stage < 3 || turn++ % 3 === 2) return "acorn";
    if (weather === "snow") return turn % 2 ? "fire" : "ball";
    if (night) return turn % 2 ? "star" : "fire";
    return turn % 2 ? "ball" : "fire";
  }

  return function visit(toy = choose(), actor) {
    const { stage, gardener } = memory.data;
    const tending = toy === "acorn";
    const id = tending ? ["plant", "water", "water", "harvest"][stage] :
      { ball: "pass", fire: "fireside", star: "wish" }[toy];
    const game = { ...villageVisits[id], id };
    const recent = lastPair;
    const pick = ids => ids[Math.floor(Math.random() * ids.length)];
    const free = residents.map((_, i) => i).filter(i => !recent.includes(i));
    const first = actor ?? (tending ? gardener : toy === "star" ? 0 : pick(free));
    const second = memory.partner(first, recent);
    lastPair = [first, second];
    game.cast = lastPair;
    if (id === "water" && stage === 2) game.reply = "Смотри, на ветке первый жёлудь! Теперь это настоящий дуб.";
    if (id === "water" && ["rain", "storm"].includes(sky.dataset.weather))
      game.line = "Дождик сам поливает наш дубок! Подставим листочек под капли.";
    if (id === "fireside" && sky.dataset.weather === "snow")
      game.line = "Лапы совсем замёрзли. Давай погреемся и споём что-нибудь?";
    const field = clearing.getBoundingClientRect();
    const tree = oak.getBoundingClientRect();
    const narrow = field.height > field.width;
    game.meeting = tending && stage ? { x: tree.left + tree.width / 2, y: tree.bottom } : {
      x: field.left + field.width * (narrow ? .333 : .5),
      y: field.top + field.height * (tending ? .91 : narrow ? .83 : .67),
    };
    game.commit = () => memory.remember(game);
    return game;
  };
}
