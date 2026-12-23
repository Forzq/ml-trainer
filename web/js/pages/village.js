"use strict";

const growthStages = [
  { name: "Малыш", threshold: 0 },
  { name: "Подросток", threshold: 30 },
  { name: "Взрослый", threshold: 70 },
];

const villagers = [
  {
    name: "Астра", color: "#b69aff", ml: "classical_ml", devops: "devops_linux",
    lines: ["Моя первая звезда! Как думаешь, она исполнит желание?", "Каждый вечер ищу на небе новое созвездие.", "Теперь я освещаю тропинки звёздами. Никто не заблудится!"],
  },
  {
    name: "Кедр", color: "#6acdbc", ml: "data_science", devops: "devops_network",
    lines: ["Я спрятал жёлудь. Осталось вспомнить, где…", "Нашёл! Посажу его прямо у крыльца.", "Из того жёлудя вырос дубок. Скоро повесим на нём качели!"],
  },
  {
    name: "Бук", color: "#f18f89", ml: "nlp", devops: "devops_delivery",
    lines: ["Я уже знаю две буквы. Обе в слове «ам»!", "Тише, я как раз на самом интересном месте…", "Записываю истории нашей деревни. Первая глава про пропавший жёлудь."],
  },
  {
    name: "Ириска", color: "#f4bf55", ml: "cv", devops: "devops_containers",
    lines: ["Покажешь смешную мордочку? Вот так!", "На первом снимке получился только мой хвост.", "Улыбнись! Осталось одно место в нашем семейном альбоме."],
  },
  {
    name: "Шпунт", color: "#82b8fa", ml: "dl", devops: "devops_infrastructure",
    lines: ["Собираю веточки. Зачем? Пока секрет!", "В сумке уже целый набор инструментов. И печенье.", "Мостик через ручей готов. Лапы теперь будут сухими!"],
  },
  {
    name: "Рута", color: "#ed88b6", ml: "ml_system_design", devops: "devops_reliability",
    lines: ["А если построить дом прямо на дереве?", "Шпунт просил нарисовать лестницу. Я добавила ещё и горку!", "В домике на дереве шесть окошек. У каждого свой вид на лес!"],
  },
];

// One row per villager, with [left, top, width, height] for each age in source pixels.
const raccoonSheet = { file: "raccoons", width: 1620, height: 971 };
const raccoonSprites = [
  { sheet: raccoonSheet, frames: [[48, 0, 292, 273], [57, 274, 292, 301], [40, 576, 326, 395]] },
  { sheet: raccoonSheet, frames: [[370, 0, 292, 273], [364, 274, 292, 301], [353, 576, 326, 395]] },
  { sheet: raccoonSheet, frames: [[654, 0, 292, 273], [655, 274, 292, 301], [646, 576, 326, 395]] },
  { sheet: raccoonSheet, frames: [[950, 0, 292, 273], [958, 274, 292, 301], [933, 576, 326, 395]] },
  { sheet: raccoonSheet, frames: [[1264, 0, 292, 273], [1267, 274, 292, 301], [1252, 576, 326, 395]] },
  { sheet: { file: "ruta", width: 2172, height: 724 }, frames: [[70, 190, 580, 534], [710, 32, 660, 692], [1485, 0, 604, 724]] },
];

function raccoonSprite(index, stage) {
  const { sheet, frames } = raccoonSprites[index];
  return villageSprite("raccoon-sprite", sheet, frames[stage]);
}

function villageSprite(className, sheet, [left, top, width, height]) {
  const x = left / (sheet.width - width);
  const y = top ? top / (sheet.height - height) : 0;
  return `<span class="${className}" aria-hidden="true" style="aspect-ratio:${width}/${height};
    background-image:url('/static/village/${sheet.file}.webp');
    background-size:${100 * sheet.width / width}% ${100 * sheet.height / height}%;background-position:${x * 100}% ${y * 100}%"></span>`;
}

function villageQuestionsLeft(topic, threshold) {
  return Math.max(0, Math.ceil(topic.total * threshold / 100) - topic.mastered);
}

function villageResidents(topics) {
  return villagers.map((villager, index) => {
    const topic = topics.find(item => item.id === villager[direction]);
    const percent = topic.total ? Math.floor(100 * topic.mastered / topic.total) : 0;
    const stage = growthStages.findLastIndex(step => percent >= step.threshold);
    const next = growthStages[stage + 1];
    const remaining = next ? villageQuestionsLeft(topic, next.threshold) : 0;
    return { ...villager, index, topic, percent, stage, remaining };
  });
}

function residentButton(resident) {
  const { index, name, color, stage } = resident;
  return `<button type="button" class="village-resident" data-resident="${index}" data-stage="${stage}"
      style="--coat:${color};--delay:-${index * 1.37}s" aria-label="${name}, ${growthStages[stage].name}" aria-haspopup="dialog">
    <span class="resident-motion"><canvas class="resident-model" aria-hidden="true"></canvas></span>
    <span class="resident-label">${name}</span>
  </button>`;
}

function residentProgress(resident) {
  const { index, name, color, stage, topic, percent } = resident;
  return `<button type="button" class="resident-progress" data-resident="${index}" style="--coat:${color}" aria-haspopup="dialog">
    <span class="resident-title"><strong>${name}</strong>${icon("arrow")}</span>
    <span class="resident-topics">${escapeHTML(topic.name)}</span>
    <span class="resident-level">${growthStages[stage].name}
      <span>${percent}%</span>
    </span>
    <span class="resident-track" aria-hidden="true"><span style="width:${percent}%"></span></span>
  </button>`;
}

function showResident(resident, masteryScore) {
  const { index, name, stage, percent, remaining, lines, topic } = resident;
  const dialog = $("#resident-dialog");
  dialog.innerHTML = `<div class="modal-heading">
      <h2 id="resident-title">${name} <span>· ${growthStages[stage].name}</span></h2>
      <form method="dialog"><button class="icon-button" aria-label="Закрыть" autofocus>${icon("close")}</button></form>
    </div>
    <p class="resident-quote">«${lines[stage]}»</p>
    <ol class="resident-stages">${growthStages.map((step, age) => `
      <li ${stage === age ? 'aria-current="step"' : ""}>
        ${raccoonSprite(index, age)}
        <strong>${step.name}</strong><small>От ${step.threshold}%</small>
      </li>`).join("")}</ol>
    <p>Освоено <strong>${percent}%</strong> темы.${remaining ? ` Вопросов до взросления — <strong>${remaining}</strong>.` : ""}</p>
    <p class="resident-hint">Каждый вопрос засчитывается один раз, когда лучшая оценка ИИ достигает ${masteryScore} баллов. Демо-ответы и пропуски не учитываются.</p>
    <h3>Тренировка по теме</h3>
    <button class="button full" type="button" data-practice="${escapeHTML(topic.id)}" ${topic.total ? "" : "disabled"}>
      ${escapeHTML(topic.name)} <span>${topic.mastered} / ${topic.total}</span> ${icon("arrow")}
    </button>`;
  dialog.showModal();
}

async function renderVillage() {
  const config = state.config;
  setPage('<div class="loading-state"><span class="spinner"></span>Загружаем деревню…</div>', "Еноты");
  const loading = $("#app-content .loading-state");
  let progress;
  try {
    progress = await api("/progress");
  } catch (error) {
    if (loading.isConnected) throw error;
    return;
  }
  if (!loading.isConnected || state.page !== "village" || state.config !== config) return;
  const residents = villageResidents(progress.topics);
  const projects = villageProjects(residents);
  setPage(`<section class="village">
      <header class="page-title"><div>
        <div class="village-heading">
          <h1>Деревня енотов</h1>
          <button type="button" class="button small" data-weather-open aria-haspopup="dialog">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 19a5 5 0 0 1-1-10 7 7 0 0 1 13 3 3.5 3.5 0 0 1-1 7Z"/><path d="M4 8a4 4 0 0 1 7-3M3 3l1 1m3-3v1"/></svg>
            <span>Погода</span>
          </button>
        </div>
        <p>Для роста и строек засчитываются вопросы с оценкой от ${progress.mastery_score} баллов. Енот становится подростком на ${growthStages[1].threshold}% темы, взрослым — на ${growthStages[2].threshold}%.</p>
      </div></header>
      <div class="village-scene">
        <div class="village-clearing" role="group" aria-label="Поляна">
          <div class="village-sky" aria-hidden="true"></div>
          ${projects.map(projectClearing).join("")}
        </div>
        ${villageConversation()}
      </div>
      <div class="village-projects" role="group" aria-label="Совместные проекты">
        ${projects.map(projectButton).join("")}
      </div>
      <div class="village-roster">${residents.map(residentProgress).join("")}</div>
      <dialog class="modal resident-dialog" id="resident-dialog" aria-labelledby="resident-title"></dialog>
      <dialog class="modal project-dialog" id="project-dialog" aria-labelledby="project-title"></dialog>
      ${villageWeatherDialog()}
    </section>`, "Еноты");
  const scene = $(".village-scene");
  const conversation = playVillageScene(scene, projects);
  const stopActors = animateVillageActors(scene);
  enableVillagePlay(scene, conversation);
  const stopWeather = enableVillageWeather($(".village"), config);
  disposeVillage = () => {
    stopActors();
    stopWeather();
    conversation.destroy();
  };
  $(".village").addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.resident !== undefined) showResident(residents[button.dataset.resident], progress.mastery_score);
    if (button.dataset.project !== undefined) {
      const index = Number(button.dataset.project);
      conversation.select(index);
      showVillageProject(projects[index], progress.mastery_score);
    }
    if (button.dataset.practice) {
      button.closest("dialog").close();
      showStart(button.dataset.practice);
    }
  });
}
