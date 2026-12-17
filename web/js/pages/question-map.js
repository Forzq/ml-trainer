"use strict";

let activeQuestionMap = null;
let questionMapCache = null;

async function renderQuestionMap(id) {
  const config = state.config;
  setPage(`<div class="question-map-page">
    <header class="question-map-header"><h1>Банк вопросов</h1>${libraryViews("map")}</header>
    <section class="question-map" aria-label="Карта вопросов">
      <canvas class="question-map-canvas" tabindex="0" aria-label="Граф вопросов" aria-describedby="question-map-help">
        Используй поиск, чтобы открыть вопрос.
      </canvas>
      <p class="sr-only" id="question-map-help">Колесо или клавиши плюс и минус меняют масштаб. Перетаскивание и стрелки двигают карту. Home показывает всю карту.</p>
      <form class="question-map-search" role="search">
        <label class="sr-only" for="question-map-query">Поиск на карте</label>
        <div class="question-map-search-field">${icon("search")}<input id="question-map-query" placeholder="Поиск вопросов" maxlength="160" autocomplete="off"></div>
        <div class="question-map-results" hidden></div>
      </form>
      <p class="question-map-loading" role="status">Загружаем карту…</p>
      <div class="question-map-controls" role="group" aria-label="Масштаб карты" hidden>
        <button type="button" class="icon-button" data-map-control="out" aria-label="Отдалить">−</button>
        <span class="question-map-scale" aria-label="Текущий масштаб">100%</span>
        <button type="button" class="icon-button" data-map-control="in" aria-label="Приблизить">+</button>
        <button type="button" class="icon-button question-map-fit" data-map-control="fit" title="Вся карта" aria-label="Вся карта">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/></svg>
        </button>
      </div>
      <aside class="question-map-detail" aria-label="Выбранный вопрос" hidden></aside>
    </section>
  </div>`, "Банк вопросов");
  const root = $(".question-map");
  let graph = questionMapCache?.version === config.catalog_version ? questionMapCache.graph : null;
  if (!graph) {
    try {
      const cards = await loadLibraryCatalog(config.catalog_version);
      if (!root.isConnected) return;
      if (!cards.length) throw new Error("В банке пока нет вопросов.");
      graph = buildQuestionMap(cards);
      questionMapCache = { version: config.catalog_version, graph };
    } catch (error) {
      if (root.isConnected) root.querySelector(".question-map-loading").textContent = error.message;
      return;
    }
  }
  root.querySelector(".question-map-loading").hidden = true;
  root.querySelector(".question-map-controls").hidden = false;
  activeQuestionMap = new QuestionMapPage(root, graph);
  const initialNode = graph.byId.get(Number(id));
  if (initialNode) void activeQuestionMap.open(initialNode, true);
}

class QuestionMapPage {
  constructor(root, graph) {
    this.root = root;
    this.graph = graph;
    this.controller = new AbortController();
    this.panel = root.querySelector(".question-map-detail");
    this.query = root.querySelector("#question-map-query");
    this.results = root.querySelector(".question-map-results");
    this.detailCache = new Map();
    this.matches = [];
    const scaleLabel = root.querySelector(".question-map-scale");
    this.canvas = new QuestionMapCanvas(root.querySelector("canvas"), graph,
      (node) => void this.open(node), (scale) => { scaleLabel.textContent = Math.round(scale * 100) + "%"; });
    this.bindInput();
  }

  destroy() {
    this.controller.abort();
    this.request?.abort();
    this.canvas.destroy();
  }

  bindInput() {
    const signal = this.controller.signal;
    const form = this.query.form;
    this.query.addEventListener("input", () => this.search(), { signal });
    this.query.addEventListener("focus", () => this.search(), { signal });
    form.addEventListener("focusout", (event) => {
      if (event.relatedTarget && !form.contains(event.relatedTarget)) this.results.hidden = true;
    }, { signal });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (this.matches.length) void this.open(this.matches[0], true, true);
    }, { signal });
    this.root.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (!this.results.hidden) this.results.hidden = true;
        else if (!this.panel.hidden) this.close();
      } else if (event.key === "ArrowDown" && event.target === this.query && !this.results.hidden) {
        event.preventDefault();
        this.results.querySelector("button")?.focus();
      }
    }, { signal });
    this.root.addEventListener("click", (event) => {
      if (!form.contains(event.target)) this.results.hidden = true;
      const button = event.target.closest("button");
      if (!button) return;
      const { mapControl, mapQuestion } = button.dataset;
      if (mapControl === "in") this.canvas.zoom(1.25);
      else if (mapControl === "out") this.canvas.zoom(.8);
      else if (mapControl === "fit") {
        if (this.selected) this.close();
        this.canvas.fit();
      }
      else if (mapControl === "close") this.close();
      else if (mapControl === "retry") void this.open(this.selected, false, true);
      else if (mapControl === "practice") {
        const card = this.selected.card;
        showStart(card.topic_id, null, card);
      } else if (mapQuestion) {
        const node = this.graph.byId.get(Number(mapQuestion));
        if (node) void this.open(node, true, true);
      }
    }, { signal });
  }

  search() {
    const query = this.query.value.trim();
    this.matches = searchQuestionMap(this.graph.nodes, query);
    this.results.hidden = !query;
    this.results.innerHTML = this.matches.slice(0, 8).map(({ card }) =>
      `<button type="button" data-map-question="${card.id}"><strong>${escapeHTML(card.title)}</strong><small>${escapeHTML(card.topic)} · ${card.level}</small></button>`
    ).join("") || '<p role="status">Вопросы не найдены.</p>';
  }

  close() {
    const restoreFocus = this.panel.contains(document.activeElement);
    this.request?.abort();
    this.selected = null;
    this.canvas.select(null);
    this.panel.hidden = true;
    history.replaceState(null, "", "#library/map");
    if (restoreFocus) this.canvas.canvas.focus({ preventScroll: true });
  }

  async open(node, reveal = false, focus = false) {
    this.results.hidden = true;
    this.request?.abort();
    this.selected = node;
    this.canvas.select(node, reveal);
    history.replaceState(null, "", `#library/map/${node.card.id}`);
    this.panel.hidden = false;
    this.panel.innerHTML = questionMapHeading(node.card) + '<div class="question-map-detail-content"></div>';
    this.panel.scrollTop = 0;
    const content = this.panel.lastElementChild;
    if (focus) this.panel.querySelector("h2").focus({ preventScroll: true });
    try {
      let details = this.detailCache.get(node.card.id);
      if (!details) {
        content.innerHTML = '<p role="status">Загружаем детали…</p>';
        const request = new AbortController();
        this.request = request;
        details = await api(`/cards/${node.card.id}`, { signal: request.signal });
        if (request.signal.aborted || this.controller.signal.aborted) return;
        this.detailCache.set(node.card.id, details);
      }
      content.innerHTML = questionMapDetails(details, node.neighbors);
      renderMathWithin(this.panel);
    } catch (error) {
      if (error.name === "AbortError" || !content.isConnected) return;
      content.innerHTML = `<p role="alert">${escapeHTML(error.message)}</p>
        <button type="button" class="button small" data-map-control="retry">Повторить</button>`;
    }
  }
}

function questionMapHeading(card) {
  return `<div class="question-map-detail-heading">
    <div><p>${escapeHTML(card.topic)} · ${card.level}${card.difficulty ? ` · ${difficultyLabels[card.difficulty]}` : ""}</p><h2 tabindex="-1">${escapeHTML(card.title)}</h2></div>
    <button class="icon-button" type="button" data-map-control="close" aria-label="Закрыть вопрос">${icon("close")}</button>
  </div><p class="question-map-question" data-math>${escapeHTML(card.question)}</p>`;
}

function questionMapDetails(card, neighbors) {
  return `<div class="question-study-actions"><button type="button" class="button primary small" data-map-control="practice">Тренировать вопрос ${icon("arrow")}</button>
    ${card.study ? `<a class="button small" href="#library/question/${card.id}/map">Читать разбор ${icon("arrow")}</a>` : ""}
    </div>
    ${questionReviewDetails(card)}
    ${questionDetailSection("Связанные вопросы", questionDetailList(neighbors.slice(0, 6).map(({ node }) =>
      `<button class="text-button" type="button" data-map-question="${node.card.id}">${escapeHTML(node.card.title)} ${icon("arrow")}</button>`)))}
  `;
}
