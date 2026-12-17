"use strict";

function updateLiveUI() {
  syncTrainerAvatar();
  const panel = $("#live-panel");
  if (!panel) return;
  const key = `${live.enabled}:${live.paused}`;
  if (panel.dataset.mode !== key) {
    panel.dataset.mode = key;
    panel.innerHTML = live.enabled
      ? `<div class="live-heading"><span class="live-badge">Голосовой диалог</span><div class="live-actions"><button class="button small" data-action="${live.paused ? "live-resume" : "live-pause"}">${live.paused ? "Продолжить" : "Пауза"}</button><button class="text-button" data-action="live-manual">Обычный режим</button><button class="text-button" data-action="live-finish">Завершить</button></div></div><p class="live-status" role="status" aria-live="polite"></p><div class="live-meter" aria-hidden="true"><i></i></div><details class="live-help" ${matchMedia("(min-width: 611px)").matches ? "open" : ""}><summary>Голосовые команды</summary><p>«Повтори вопрос», «следующий вопрос», «пауза», «заверши тренировку». После разбора есть 6 секунд на уточнение.</p></details>`
      : `<div class="live-heading"><div><strong>Голосовой диалог</strong><p>Ответы без нажатия кнопок</p></div><button class="button small" data-action="live-start">Включить</button></div>`;
  }
  if (live.enabled) {
    const status = panel.querySelector(".live-status");
    if (status.textContent !== live.message) status.textContent = live.message;
    panel.querySelector(".live-meter i").style.width = `${Math.round(live.level * 100)}%`;
    panel.dataset.phase = live.phase;
  }
  const resume = panel.querySelector('[data-action="live-resume"]');
  if (resume) resume.disabled = state.busy;
  const start = panel.querySelector('[data-action="live-start"]');
  if (start) start.disabled = state.busy;
  const locked = live.running || state.busy;
  const study = panel.closest(".chat-panel")?.querySelector('[data-action="review-study"]');
  if (study) study.disabled = state.busy;
  for (const selector of ["#record-button", "#submit-answer", "#next-question", '[data-action="skip"]']) {
    if ($(selector)) $(selector).disabled = locked;
  }
  if ($("#answer-input")) $("#answer-input").readOnly = live.running;
}

