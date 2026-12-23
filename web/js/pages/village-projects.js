"use strict";

const projectThresholds = [0, 5, 15, 30];
const projectSheet = { file: "projects", width: 1536, height: 1024 };

// Partners alternate lines. The first scene is available before either has trained.
const villageStories = [
  {
    title: "Светящийся сад", partners: [0, 1],
    frames: [[72, 143, 375, 169], [534, 94, 402, 220], [1040, 0, 430, 317]],
    steps: ["Первые ростки", "Цветник", "Арка с фонариками"],
    scenes: [
      ["Кедр, что ты там закапываешь?", "Звёздочку. Хочу вырастить целое небо.", "Это же семечко подсолнуха!", "Ну, с одного солнца и начнём."],
      ["Ты всю ночь сидел у грядки?", "А вдруг он вылезет и никого не увидит?", "Давай я подежурю. Иди спать.", "Разбудишь, когда раскроет второй листик?"],
      ["Смотри, на цветах зажглись огоньки!", "Тише, это светлячки. Они тут ночуют.", "А если им понравится и они останутся?", "Завтра посажу ещё ромашек."],
      ["Днём цветы, ночью звёзды. Как ты и хотел.", "Только одну звезду я повесил пониже.", "А почему?", "Чтобы малыши тоже могли загадать желание."],
    ],
    aside: ["Что у тебя за ухом?", "Где? Это мой жёлудь! А я весь лес обыскал."],
  },
  {
    title: "Семейный альбом", partners: [2, 3],
    frames: [[77, 415, 358, 237], [527, 349, 407, 302], [1016, 322, 466, 329]],
    steps: ["Камера и альбом", "Первые снимки", "Лесная выставка"],
    scenes: [
      ["Ириска, а как мы запомним, какими были маленькими?", "Я буду нас фотографировать.", "А я подпишу, кто есть кто.", "Особенно сзади. Хвосты у нас одинаковые!"],
      ["Чего ты ждёшь с камерой?", "Пока Кедр чихнёт. У него так смешно встают уши!", "Апчхи!", "Бук, ну вот, теперь у меня есть твои уши."],
      ["Как подписать этот снимок?", "«Тихое утро у ручья».", "А почему я весь мокрый?", "Потому что тихим оно было ровно до этого кадра."],
      ["На выставке все есть, кроме тебя.", "Я же за камерой, Бук.", "Поставь её на пенёк. Я знаю, где таймер.", "Тогда скорее обнимайтесь! Три, два…"],
    ],
    aside: ["Можно мне снимок на закладку?", "Держи. Тут ты уснул ровно на этой странице."],
  },
  {
    title: "Домик на дереве", partners: [4, 5],
    frames: [[48, 804, 390, 208], [496, 655, 447, 359], [1015, 651, 476, 364]],
    steps: ["Доски и чертёж", "Площадка с лестницей", "Новоселье"],
    scenes: [
      ["Рута, ты зачем измеряешь наши хвосты?", "Рисую план домика на дереве.", "А хвосты тут при чём?", "Хочешь, чтобы твой торчал за дверью?"],
      ["Я принёс доски. А это что за кружок на плане?", "Окно в полу.", "Зачем нам смотреть вниз?", "Чтобы видеть, кто пришёл в гости!"],
      ["Попробуй подняться. Я укоротил ступеньки.", "Теперь и малыши залезут!", "А спускаться как будем?", "Я уже дорисовала горку. Даже две."],
      ["В домике уже горит свет!", "Да, осталось достроить две горки. Угадай, зачем вторая?", "На случай, если первая сломается?", "Чтобы съезжать вместе!"],
    ],
    aside: ["Почему на твоей линейке следы зубов?", "Проверяла, годится ли она на перила."],
  },
];

function villageProjects(residents) {
  return villageStories.map((story, index) => {
    const pair = story.partners.map(id => residents[id]);
    const percent = Math.min(...pair.map(member => member.percent));
    const stage = projectThresholds.findLastIndex(threshold => percent >= threshold);
    return { ...story, index, pair, stage, next: projectThresholds[stage + 1] };
  });
}

function projectSprite(project, stage) {
  return villageSprite("project-sprite", projectSheet, project.frames[stage - 1]);
}

function projectClearing(project) {
  const { stage, pair } = project;
  return `<div class="village-pair" data-build="${stage}">
    ${pair.map(residentButton).join("")}
  </div>`;
}

function projectButton(project) {
  const { index, title, pair, stage, next } = project;
  return `<button class="project-button" type="button" aria-haspopup="dialog" data-project="${index}">
    <span class="project-preview">${projectSprite(project, stage || 1)}</span>
    <span class="project-caption">
      <strong>${title}</strong>
      <span class="project-partners">${pair[0].name} и ${pair[1].name}</span>
      <small>${next ? `${stage ? "Этап " + stage + " из 3" : "Замысел"} · цель ${next}%` : "Завершено"}</small>
    </span>
    ${icon("arrow")}
  </button>`;
}

function projectPractice(member, next) {
  const { topic, percent, name } = member;
  const left = villageQuestionsLeft(topic, next);
  const hint = !topic.total ? "Нет вопросов" : left > 0 ? `Осталось вопросов — ${left}` : "Цель достигнута";
  return `<button type="button" class="button full" data-practice="${escapeHTML(topic.id)}" ${topic.total ? "" : "disabled"}>
    <span><strong>${name} · ${percent}%</strong> ${escapeHTML(topic.name)}<small>${hint}</small></span>${icon("arrow")}
  </button>`;
}

function showVillageProject(project, masteryScore) {
  const { title, pair, steps, stage, next, scenes } = project;
  const dialog = $("#project-dialog");
  dialog.innerHTML = `<div class="modal-heading">
      <h2 id="project-title">${title}</h2>
      <form method="dialog"><button class="icon-button" aria-label="Закрыть" autofocus>${icon("close")}</button></form>
    </div>
    <ol class="project-steps">${steps.map((label, i) => `
      <li class="${i < stage ? "built" : ""}" ${stage === i + 1 ? 'aria-current="step"' : ""}>
        ${projectSprite(project, i + 1)}
        <strong>${projectThresholds[i + 1]}% ${i < stage ? icon("check") : ""}</strong>${label}
      </li>`).join("")}</ol>
    <div class="project-lines">${scenes[stage].map((line, i) =>
      `<p><strong>${pair[i % 2].name}</strong> ${line}</p>`).join("")}</div>
    ${next ? `<p>Для следующего этапа освой ${next}% вопросов в каждой из двух тем. Вопрос засчитывается при оценке от ${masteryScore} баллов.</p>
      ${pair.map(member => projectPractice(member, next)).join("")}`
      : `<p>${pair[0].name} и ${pair[1].name} закончили проект. Его можно увидеть на поляне.</p>`}`;
  dialog.showModal();
}

function villageConversation() {
  return `<div class="village-conversation" role="group" aria-label="Разговор на поляне">
    <div class="village-line"><strong></strong><span></span></div>
    <button class="icon-button" type="button" data-roll aria-label="Новая игра енотов" title="Новая игра енотов">
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/>
        <path stroke-width="3" d="M8 8h.1M16 8h.1M12 12h.1M8 16h.1M16 16h.1"/></svg>
    </button>
    <button class="icon-button" type="button" data-play></button>
    <button class="icon-button" type="button" data-next aria-label="Следующая реплика" title="Следующая реплика">${icon("arrow")}</button>
  </div>`;
}

function playVillageScene(scene, projects, memory, map) {
  const toggle = scene.querySelector("[data-play]");
  const caption = scene.querySelector(".village-line");
  const residents = scene.querySelectorAll(".village-resident");
  const clearing = scene.querySelector(".village-clearing");
  const roll = scene.querySelector("[data-roll]");
  const visit = villageLife(scene, memory);
  const toys = scene.querySelectorAll("[data-toy]");
  const hint = scene.querySelector(".village-toys [role=status]");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const duration = 4700;
  const remaining = [];
  let paused = reducedMotion.matches;
  let stopGame, lastGame, linesUntilGame = 1;
  let index = 0, line = 0, aside = false, timer;
  let selected, meeting, awaitingReply = false, visitNext = false;
  let exploreNext = false, playing;

  function dialogue() {
    const project = projects[index];
    return aside ? project.aside : project.scenes[project.stage];
  }

  function schedule() {
    clearTimeout(timer);
    if (paused || selected) return;
    timer = setTimeout(() => {
      if (!scene.isConnected) return;
      if (document.hidden || document.querySelector("dialog[open]")) schedule();
      else if (awaitingReply) reply();
      else if (playing) {
        memory.remember(playing);
        advance();
      }
      else if (stopGame || linesUntilGame || !startGame(true)) advance();
    }, meeting ? (meeting.duration || 7000) / 2 : duration);
  }

  function explore(place, actor, automatic = false) {
    if (paused || reducedMotion.matches) {
      display(villagers[actor ?? 0], paused ? "Сними паузу, и мы пойдём гулять!" : "Для прогулки включи анимации устройства.", actor ?? 0);
      return false;
    }
    const trip = map.outing(place, actor, automatic);
    if (!trip) return false;
    exploreNext = false;
    visitNext = false;
    startVisit(trip);
    return true;
  }

  function startGame(automatic = false) {
    if (paused || reducedMotion.matches || clearing.querySelector("[data-curious], [data-trick], :focus-visible")) return false;
    if (automatic && map.outside) return explore(map.zonePlace(), undefined, true);
    if (automatic && exploreNext) return explore(null, undefined, true);
    if (automatic && visitNext) {
      exploreNext = true;
      startVisit(visit());
      return true;
    }
    if (!remaining.length) remaining.push(...villageGames);
    const choices = remaining.filter(game => game !== lastGame);
    const game = choices[Math.floor(Math.random() * choices.length)];
    remaining.splice(remaining.indexOf(game), 1);
    lastGame = game;
    visitNext = true;
    linesUntilGame = 1;
    playing = game;
    stopGame = animateVillageGame(clearing, game, duration);
    display(villagers[game.cast[0]], game.line, game.cast[0]);
    return true;
  }

  function startVisit(game) {
    visitNext = false;
    linesUntilGame = 1;
    meeting = game;
    awaitingReply = true;
    stopGame = game.stop || animateVillageGame(clearing, game, 7000);
    display(villagers[game.cast[0]], game.line, game.cast[0]);
  }

  function reply() {
    awaitingReply = false;
    meeting.commit();
    display(villagers[meeting.cast[1]], meeting.reply, meeting.cast[1]);
  }

  function selectToy(toy) {
    selected = toy;
    clearing.classList.toggle("choosing", !!toy);
    toys.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.toy === toy)));
    hint.textContent = toy ? "Выбери енота на поляне" : paused ? "Сними паузу, чтобы поиграть" : "Перетащи предмет или выбери его и нажми на енота";
    schedule();
  }

  function give(event) {
    const toy = event.target.closest("[data-toy]")?.dataset.toy;
    if (toy) {
      selectToy(selected === toy ? null : toy);
      return true;
    }
    return drop(event.target, event.clientX, event.clientY);
  }

  function drop(target, x, y) {
    if (!selected) return false;
    const choice = selected;
    selectToy(null);
    if (!target?.closest(".village-world") || paused || reducedMotion.matches) return false;
    const resident = target.closest(".village-resident");
    const distance = button => {
      const rect = button.getBoundingClientRect();
      return Math.hypot(rect.left + rect.width / 2 - x, rect.top + rect.height / 2 - y);
    };
    const closest = resident || [...residents].sort((a, b) => distance(a) - distance(b))[0];
    startVisit(visit(choice, Number(closest.dataset.resident)));
    return true;
  }

  function interrupt() {
    if (!stopGame) return;
    stopGame();
    stopGame = null;
    playing = null;
    meeting = null;
    awaitingReply = false;
    display();
  }

  function display(speaker = projects[index].pair[line % 2], text = dialogue()[line], speakerId = speaker.index) {
    residents.forEach(el => el.classList.toggle("speaking", Number(el.dataset.resident) === speakerId));
    caption.style.setProperty("--coat", speaker.color);
    caption.querySelector("strong").textContent = speaker.name;
    caption.querySelector("span").textContent = text;
    schedule();
  }

  function advance() {
    interrupt();
    if (linesUntilGame) linesUntilGame--;
    if (++line === dialogue().length) {
      line = 0;
      index = (index + 1) % projects.length;
      if (!index) aside = !aside;
    }
    display();
  }

  function updatePlayback() {
    scene.classList.toggle("paused", paused);
    roll.disabled = paused;
    toys.forEach(button => { button.disabled = paused; });
    selectToy(null);
    caption.setAttribute("aria-live", paused ? "polite" : "off");
    toggle.title = paused ? "Продолжить разговор и прогулку" : "Приостановить разговор и прогулку";
    toggle.setAttribute("aria-label", toggle.title);
    toggle.innerHTML = paused
      ? '<svg viewBox="0 0 24 24"><path d="M7 4v16l12-8z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>';
    schedule();
  }

  roll.onclick = () => { interrupt(); exploreNext = false; map.overview(); startGame(); };
  toggle.onclick = () => { interrupt(); paused = !paused; updatePlayback(); };
  scene.querySelector("[data-next]").onclick = advance;
  function cancelChoice(event) {
    if (event.key === "Escape" && selected) selectToy(null);
  }
  document.addEventListener("keydown", cancelChoice);
  function motionChanged() {
    interrupt();
    paused = reducedMotion.matches;
    updatePlayback();
  }
  reducedMotion.addEventListener("change", motionChanged);
  enableVillageDrag(scene, selectToy, drop);
  scene.addEventListener("village-resize", interrupt);
  scene.querySelectorAll("[data-toy]").forEach(button => button.addEventListener("click", map.overview));
  updatePlayback();
  display();
  return {
    interrupt,
    give,
    explore,
    activity: schedule,
    occupied: () => !!(selected || meeting),
    destroy() {
      document.removeEventListener("keydown", cancelChoice);
      reducedMotion.removeEventListener("change", motionChanged);
      clearTimeout(timer);
      stopGame?.();
    },
    select(projectIndex) {
      interrupt();
      index = projectIndex;
      aside = false;
      line = 0;
      display();
    },
  };
}
