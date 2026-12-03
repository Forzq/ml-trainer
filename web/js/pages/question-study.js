"use strict";

async function renderQuestionStudy(id, fromMap) {
  const identifier = /^[1-9]\d*$/.test(id ?? "") ? Number(id) : null;
  const back = fromMap && identifier ? `#library/map/${identifier}` : "#library";
  const backLabel = fromMap && identifier ? "К карте вопросов" : "К списку вопросов";
  setPage(`<article class="question-study">
    <a class="question-study-back" href="${back}">← ${backLabel}</a>
    <div id="question-study-body"><p role="status">Загружаем разбор…</p></div>
  </article>`, "Банк вопросов");
  const body = $("#question-study-body");
  try {
    if (!Number.isSafeInteger(identifier)) throw new Error("Вопрос не найден.");
    const card = await api(`/cards/${identifier}`);
    if (!body.isConnected) return;
    body.innerHTML = `
      <header class="question-study-heading">
        <div><p>${escapeHTML(card.topic)} · ${escapeHTML(card.level)}</p>
        <h1 tabindex="-1">${escapeHTML(card.title)}</h1></div>
        <button type="button" class="button primary small" id="question-study-practice">Тренировать вопрос ${icon("arrow")}</button>
      </header>
      <p class="question-study-prompt">${escapeHTML(card.question)}</p>
      ${questionStudyGuide(card.study)}
      <div class="question-study-review">${questionReviewDetails(card)}</div>`;
    $("#question-study-practice").addEventListener("click", () => showStart(card.topic_id, null, card));
    body.querySelector("h1").focus({ preventScroll: true });
    document.documentElement.scrollTop = 0;
  } catch (error) {
    if (body.isConnected) {
      body.innerHTML = `<p class="error-state" role="alert">${escapeHTML(error.message)}</p>`;
    }
  }
}

function questionStudyGuide(study) {
  if (!study) return "";
  const sections = [
    ["Что это", study.concept],
    ["Когда и зачем применять", study.application],
    ["Практический пример", study.example],
    ["Ограничения и частые ошибки", study.pitfalls],
  ];
  return `<section class="question-study-guide" aria-labelledby="question-study-guide-title">
    <h2 id="question-study-guide-title">${escapeHTML(study.title)}</h2>
    <div class="question-study-grid">${sections.map(([title, content]) => `<section>
      <h3>${title}</h3><p>${escapeHTML(content)}</p>
    </section>`).join("")}</div>
  </section>`;
}

function questionDetailSection(label, content) {
  return content ? `<details><summary>${label}</summary>${content}</details>` : "";
}

function questionDetailList(items) {
  return items.length ? `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>` : "";
}

function questionReviewDetails(card) {
  const sources = [...card.mock_sources.map((source) => ({
    url: source.video_url, title: source.title,
    description: `${Math.floor(source.start_seconds / 60)}:${String(source.start_seconds % 60).padStart(2, "0")} · ${source.interviewer_summary}`,
  })), ...card.github_sources.map((source) => ({ url: source.url, title: source.collection }))];
  return `
    ${questionDetailSection("Эталонный ответ", `<p>${escapeHTML(card.reference)}</p>`)}
    ${questionDetailSection("Критерии оценки", questionDetailList(card.criteria.map((item) =>
    `${escapeHTML(item.label)} <span class="question-map-points">${item.max_points} б.</span>`)))}
    ${questionDetailSection("Уточняющие вопросы", questionDetailList(card.followups.map(escapeHTML)))}
    ${questionDetailSection("Источники", questionDetailList(sources.map((source) =>
    `<a href="${escapeHTML(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(source.title)}</a>
     ${source.description ? `<small>${escapeHTML(source.description)}</small>` : ""}`)))}`;
}
