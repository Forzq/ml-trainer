"use strict";

async function renderQuestionStudy(id, from) {
  const identifier = /^[1-9]\d*$/.test(id ?? "") ? Number(id) : null;
  const fromTraining = from === "training" && state.session?.reviewing && state.session.question.id === identifier;
  const fromMap = from === "map" && identifier;
  const back = fromTraining ? "#training" : fromMap ? `#library/map/${identifier}` : "#library";
  const backLabel = fromTraining ? "Вернуться к тренировке" : fromMap ? "К карте вопросов" : "К списку вопросов";
  setPage(`<article class="question-study">
    <a class="question-study-back" href="${back}"><span aria-hidden="true">←</span> ${backLabel}</a>
    <div id="question-study-body"><p role="status">Загружаем разбор…</p></div>
  </article>`, "Банк вопросов");
  const body = $("#question-study-body");
  try {
    if (!Number.isSafeInteger(identifier)) throw new Error("Вопрос не найден.");
    const card = await api(`/cards/${identifier}`);
    if (!body.isConnected) return;
    const active = state.session;
    if (active?.reviewing && active.question.id === identifier &&
        canClarify(active.attempts.find((attempt) => attempt.question.id === identifier))) {
      const session = await api(`/sessions/${active.id}/reveal`, { method: "POST", body: { question_id: identifier } });
      if (state.session?.id === active.id) applySession(session);
      if (!body.isConnected) return;
    }
    const article = card.study?.sections ? card.study : null;
    const practice = fromTraining ? "" : `<button type="button" class="button primary small" id="question-study-practice">Тренировать вопрос ${icon("arrow")}</button>`;
    const prompt = `<p class="question-study-prompt" data-math>${escapeHTML(card.question)}</p>`;
    body.innerHTML = `
      <header class="question-study-heading">
        <div><p>${escapeHTML(card.topic)} · ${escapeHTML(card.level)}${card.difficulty ? ` · ${difficultyLabels[card.difficulty]}` : ""}</p>
        <h1 tabindex="-1">${escapeHTML(article?.title ?? card.title)}</h1></div>
        ${article ? "" : practice}
      </header>
      ${article ? questionStudyArticle(article) : prompt + questionStudyGuide(card.study)}
      <div class="question-study-review">
        ${article ? questionDetailSection("Вопрос для тренировки", prompt + practice) : ""}
        ${questionReviewDetails(card)}
      </div>
      ${fromTraining ? '<div class="question-study-return"><a class="button primary" href="#training">Вернуться к тренировке</a></div>' : ""}`;
    renderMathWithin(body);
    $("#question-study-practice")?.addEventListener("click", () => showStart(card.topic_id, null, card));
    body.querySelector(".question-study-contents")?.addEventListener("click", (event) => {
      const target = event.target.closest("button[data-study-target]")?.dataset.studyTarget;
      if (!target) return;
      const heading = document.getElementById(target);
      heading.scrollIntoView({ block: "start" });
      heading.focus({ preventScroll: true });
    });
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
      <h3>${title}</h3><p data-math>${escapeHTML(content)}</p>
    </section>`).join("")}</div>
  </section>`;
}

function questionStudyArticle(article) {
  const paragraph = (text) => `<p data-math>${escapeHTML(text)}</p>`;
  return `<div class="question-study-reading">
    <nav class="question-study-contents" aria-label="Содержание конспекта">
      <h2>Содержание</h2>
      <ul>${article.sections.map(({ title }, index) =>
        `<li><button type="button" class="text-button" data-study-target="study-section-${index}">${escapeHTML(title)}</button></li>`).join("")}</ul>
    </nav>
    <div class="question-study-article">
      <p class="question-study-lead" data-math>${escapeHTML(article.lead)}</p>
      ${article.sections.map(({ title, paragraphs, formula, table, flow }, index) => `<section>
        <h2 tabindex="-1" id="study-section-${index}">${escapeHTML(title)}</h2>
        ${paragraph(paragraphs[0])}
        ${flow ? `<ol class="question-study-flow">${flow.map(([label, detail]) =>
          `<li><strong data-math>${escapeHTML(label)}</strong><span data-math>${escapeHTML(detail)}</span></li>`).join("")}</ol>` : ""}
        ${formula ? `<p class="question-study-formula" data-math>${escapeHTML(formula)}</p>` : ""}
        ${paragraphs.slice(1).map(paragraph).join("")}
        ${table ? questionStudyTable(table) : ""}
      </section>`).join("")}
    </div>
  </div>`;
}

function questionStudyTable(table) {
  return `<div class="question-study-table" role="region" aria-label="${escapeHTML(table.caption)}" tabindex="0">
    <table>
      <caption>${escapeHTML(table.caption)}</caption>
      <thead><tr>${table.headers.map((value) => `<th scope="col">${escapeHTML(value)}</th>`).join("")}</tr></thead>
      <tbody>${table.rows.map(([heading, ...values]) => `<tr>
        <th scope="row" data-math>${escapeHTML(heading)}</th>
        ${values.map((value) => `<td data-math>${escapeHTML(value)}</td>`).join("")}
      </tr>`).join("")}</tbody>
    </table>
  </div>`;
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
  })), ...card.github_sources.map((source) => ({ url: source.url, title: source.collection })), ...(card.interview_evidence || [])];
  return `
    ${questionDetailSection("Эталонный ответ", `<p data-math>${escapeHTML(card.reference)}</p>`)}
    ${questionDetailSection("Критерии оценки", questionDetailList(card.criteria.map((item) =>
    `<span data-math>${escapeHTML(item.label)}</span> <span class="question-map-points">${item.max_points} б.</span>`)))}
    ${questionDetailSection("Уточняющие вопросы", questionDetailList(card.followups.map((item) => `<span data-math>${escapeHTML(item)}</span>`)))}
    ${isDevOps ? `<p class="question-frequency-note">${card.interview_frequency ?
      `Частота по опубликованным отчётам · ${interviewFrequencyHTML(card.interview_frequency)}` : "Частота на собеседованиях · мало данных"}</p>` : ""}
    ${questionDetailSection("Источники", questionDetailList(sources.map((source) =>
    `<a href="${escapeHTML(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(source.title)}</a>
     ${source.description ? `<small>${escapeHTML(source.description)}</small>` : ""}`)))}`;
}
