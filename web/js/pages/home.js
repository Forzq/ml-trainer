"use strict";

function topicRow(topic) {
  const levels = ["Junior", "Middle", "Senior"].map(level =>
    `<span class="topic-level"><span class="sr-only">${level} </span>${topic.levels[level] ?? 0}</span>`
  ).join("");
  return `<button class="topic-card" data-action="topic" data-topic="${escapeHTML(topic.id)}" ${topic.count ? "" : "disabled"}>
    <span class="topic-title">${isDevOps ? icon("map") : icon("topic-" + topic.id)}${escapeHTML(topic.name)}</span>
    <span class="topic-description">${escapeHTML(topic.description)}</span>
    ${levels}
    <span class="topic-total">${topic.count ? `<span class="sr-only">Всего вопросов </span>${topic.count}` : "Скоро"}</span>
    ${icon("arrow")}
  </button>`;
}

async function renderHome() {
  const { answered, completed } = await api("/stats");
  if (state.page !== "home") return;
  const date = new Date().toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
  const resume = state.session && !state.session.completed;
  setPage(`
    ${resume ? `<div class="resume-banner"><span>Тренировка в процессе · ${escapeHTML(topicName(state.session.topic))}</span><button class="text-button" data-action="resume">Продолжить ${icon("arrow")}</button></div>` : ""}
    <section class="hero">
      <div class="hero-copy">
        <h1>Практика ${isDevOps ? "DevOps" : "ML"}-интервью</h1>
        <p>Отвечай голосом или текстом. После каждого вопроса можно обсудить разбор с тренером.</p>
        <button class="button primary" data-action="start">Начать тренировку ${icon("arrow")}</button>
      </div>
      ${lossSurface()}
    </section>
    <div class="metrics-strip">
      <div class="metric"><strong>${state.config.cards}</strong><small>Вопросов в банке</small></div>
      <div class="metric"><strong>${answered}</strong><small>Ответов в истории</small></div>
      <div class="metric"><strong>${completed}</strong><small>Завершено тренировок</small></div>
      <span class="date-note">${escapeHTML(date)}</span>
    </div>
    <section class="topics" aria-labelledby="topics-heading">
      <div class="section-heading"><h2 id="topics-heading">Тренировка по темам</h2><button class="text-button" data-action="library">Банк вопросов ${icon("arrow")}</button></div>
      <div class="topic-grid">
        <div class="topic-header" aria-hidden="true"><span>Направление</span><span class="topic-level">Junior</span><span class="topic-level">Middle</span><span class="topic-level">Senior</span><span>Всего</span></div>
        ${state.config.topics.map(topicRow).join("")}
      </div>
    </section>
    ${!state.config.ai ? `<div class="below-topics"><span>В деморежиме ответы проверяются по ключевым словам</span><button class="text-button" data-action="settings">Подключить AI ${icon("arrow")}</button></div>` : ""}
  `, "Обзор");
}
