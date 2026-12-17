"use strict";

const LIBRARY_SOURCE_TAGS = ["mock-interview", "github_ques"];
const libraryCacheKey = () => isDevOps ? "mockroom-devops-library" : "ml-library-cards-v2";
let libraryCatalog;

async function loadLibraryCatalog(version) {
  if (libraryCatalog?.version === version) return libraryCatalog.cards;

  const cacheKey = libraryCacheKey();
  let saved;
  try { saved = JSON.parse(storage.get(cacheKey)); } catch {}
  if (saved?.version === version && Array.isArray(saved.cards)) {
    libraryCatalog = saved;
    return saved.cards;
  }

  const pending = api("/cards").then(({ cards }) => {
    if (state.config?.catalog_version === version) {
      storage.set(cacheKey, JSON.stringify({ version, cards }));
    }
    return cards;
  });
  libraryCatalog = { version, cards: pending };
  try {
    return await pending;
  } catch (error) {
    if (libraryCatalog?.cards === pending) libraryCatalog = undefined;
    throw error;
  }
}

function libraryViews(active) {
  return `<nav class="library-views" aria-label="Вид банка вопросов">
    <a href="#library" ${active === "list" ? 'aria-current="page"' : ""}>Список</a>
    <a href="#library/map" ${active === "map" ? 'aria-current="page"' : ""}>Карта вопросов</a>
  </nav>`;
}

function libraryFilterHTML(id, label, value, options) {
  return `<label class="library-filter" for="${id}">${label}<select id="${id}">${Object.entries(options)
    .map(([key, title]) => `<option value="${key}" ${key === value ? "selected" : ""}>${title}</option>`).join("")}</select></label>`;
}

async function renderLibrary([view, id, from] = []) {
  if (view === "map") { await renderQuestionMap(id); return; }
  if (view === "question") { await renderQuestionStudy(id, from); return; }
  setPage(`<div class="page-title"><div><h1>Банк вопросов</h1></div><button class="button primary small" data-action="start">Тренироваться ${icon("arrow")}</button></div><form id="search-form"><label class="sr-only" for="card-search">Поиск вопросов</label><div class="search-box">${icon("search")}<input id="card-search" value="${escapeHTML(state.query)}" maxlength="500" placeholder="${isDevOps ? "Например: DNS, Docker, откат" : "Поиск по тексту или метке"}" autocomplete="off"></div></form><div class="filter-row">${[{ id: "all", name: "Все темы" }, ...state.config.topics].map((topic) => `<button class="chip ${state.libraryTopic === topic.id ? "active" : ""}" data-action="filter" data-topic="${topic.id}">${escapeHTML(topic.name)}</button>`).join("")}</div><p class="search-note" id="library-count" role="status"></p><div class="library-grid" id="library-results"><span class="spinner"></span></div>`, "Банк вопросов");
  $("#search-form").insertAdjacentHTML("beforebegin", libraryViews("list"));
  $("#search-form").addEventListener("submit", (event) => { event.preventDefault(); searchCards(); });
  const grade = libraryFilterHTML("library-level", isDevOps ? "Грейд" : "Сложность", state.libraryLevel,
    { all: "Все уровни", Junior: "Junior", Middle: "Middle", Senior: "Senior" });
  const extraFilters = isDevOps ? [
    libraryFilterHTML("library-difficulty", "Сложность", state.libraryDifficulty || "all", { all: "Любая", ...difficultyLabels }),
    libraryFilterHTML("library-frequency", "Частота на собеседованиях", state.libraryFrequency || "all",
      { all: "Любая", 1: "Редко", 2: "Периодически", 3: "Часто", unknown: "Мало данных" }),
  ].join("") : "";
  $("#search-form").insertAdjacentHTML("afterend", `<div class="level-filter">${grade}${extraFilters}</div>`);
  await searchCards();
}

async function searchCards() {
  const results = $("#library-results");
  if (!results) return;
  const version = ++state.searchVersion;
  state.query = $("#card-search")?.value ?? state.query;
  const query = state.query.trim().toLowerCase();
  const { libraryTopic: topic, libraryLevel: level } = state;
  const browse = !query || LIBRARY_SOURCE_TAGS.includes(query);
  let cards;
  if (browse && state.config.catalog_version) {
    const catalog = await loadLibraryCatalog(state.config.catalog_version);
    cards = catalog.filter((card) => (topic === "all" || card.topic_id === topic)
      && (level === "all" || card.level === level) && (!query || card.tags.includes(query)));
  } else {
    const result = await api(`/cards?q=${encodeURIComponent(state.query)}&topic=${encodeURIComponent(topic)}&level=${encodeURIComponent(level)}`);
    cards = result.cards;
  }
  if (version !== state.searchVersion || !results.isConnected) return;
  if (isDevOps) {
    cards = cards.filter((card) =>
      (!state.libraryDifficulty || state.libraryDifficulty === "all" || card.difficulty === state.libraryDifficulty)
      && (!state.libraryFrequency || state.libraryFrequency === "all"
        || String(card.interview_frequency ?? "unknown") === state.libraryFrequency));
  }
  if (browse) {
    cards.sort((left, right) => Number(right.from_interview) - Number(left.from_interview)
      || (right.interview_frequency ?? 0) - (left.interview_frequency ?? 0) || left.id - right.id);
  }
  $("#library-count").textContent = `Найдено вопросов: ${cards.length}`;
  results.innerHTML = cards.length
    ? cards.map(libraryCardHTML).join("")
    : `<div class="empty-state"><h3>Пока нет вопросов</h3><p>Измени запрос, тему или сложность.</p></div>`;
  renderMathWithin(results);
}

function libraryCardHTML(card) {
  const topicTag = card.tags.find((tag) => !LIBRARY_SOURCE_TAGS.includes(tag));
  const sourceTags = LIBRARY_SOURCE_TAGS.filter((tag) => card.tags.includes(tag));
  const tags = [card.level, difficultyLabels[card.difficulty], ...(isDevOps && !card.interview_frequency ? ["Мало данных"] : []),
    ...(topicTag ? [topicTag] : []), ...sourceTags].filter(Boolean);
  return `<article class="question-card">
    <div class="question-card-meta"><span class="eyebrow">${escapeHTML(card.topic)}</span>${interviewFrequencyHTML(card.interview_frequency)}</div>
    <h3><a href="#library/question/${card.id}">${escapeHTML(card.title)}</a></h3><p data-math>${escapeHTML(card.question)}</p>
    <div class="question-card-footer">${tags.map((tag) => `<span class="tag">${escapeHTML(tag)}</span>`).join("")}
      <a class="text-button" href="#library/question/${card.id}">Читать разбор ${icon("arrow")}</a>
      <button class="text-button" data-action="topic" data-topic="${escapeHTML(card.topic_id)}">Практиковать тему ${icon("arrow")}</button>
    </div>
  </article>`;
}
