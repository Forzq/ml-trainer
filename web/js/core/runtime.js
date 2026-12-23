"use strict";

const betaFetch = createSessionFetch("/api/beta");

async function api(path, { onText, ...options } = {}) {
  const headers = { "X-Mockroom-Client": "web", "X-App-Token": state.config?.token || "", ...options.headers };
  if (onText) headers.Accept = "text/event-stream";
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(options.body);
  }
  const canRenew = path === "/config" || (state.config?.beta && !["/beta/login", "/beta/register"].includes(path));
  const scoped = isDevOps && /^\/(?:config|stats|history|progress|cards|village)(?:[/?]|$)/.test(path);
  const url = scoped ? path + (path.includes("?") ? "&" : "?") + "direction=devops" : path;
  const response = await betaFetch(`/api${url}`, { ...options, headers }, { renew: canRenew });
  if (response.status === 401 && (path === "/config" || state.config?.beta)) showBetaLogin();
  const refreshQuota = state.config?.beta && (path === "/transcribe" || /\/sessions\/[^/]+\/(answer|discuss)$/.test(path)
      || (state.config.semantic && path.startsWith("/cards?") && new URLSearchParams(path.split("?")[1]).get("q")));
  try {
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      const error = new Error(typeof result.detail === "string" ? result.detail : "Не удалось выполнить запрос. Попробуй ещё раз.");
      error.status = response.status;
      throw error;
    }
    if (onText && response.headers.get("content-type")?.startsWith("text/event-stream")) {
      return await readTrainerStream(response, onText);
    }
    return await response.json();
  } finally {
    if (refreshQuota) void refreshBetaQuota();
  }
}

async function readTrainerStream(response, onText) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error("Ответ прервался. Попробуй отправить его ещё раз.");
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const event = JSON.parse(line.slice(5));
        if (event.type === "text") onText(event.text);
        if (event.type === "result") return event.data;
        if (event.type === "error") {
          const error = new Error(event.detail);
          error.status = event.status;
          throw error;
        }
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function toast(message) {
  const element = $("#toast");
  clearTimeout(state.toastTimer);
  element.textContent = message;
  element.hidden = false;
  state.toastTimer = setTimeout(() => { element.hidden = true; }, 7000);
}

function topicName(id) {
  return state.config.topics.find((topic) => topic.id === id)?.name || "Все темы";
}

function formatDate(value) {
  return new Date(value.replace(" ", "T") + "Z").toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

let disposeVillage;

function setPage(html, label) {
  disposeVillage?.();
  disposeVillage = null;
  activeQuestionMap?.destroy();
  activeQuestionMap = null;
  const content = $("#app-content");
  if (typeof html === "string") content.innerHTML = html;
  else content.replaceChildren(html);
  renderMathWithin(content);
  $("#page-label").textContent = label;
  document.querySelectorAll(".nav-link[data-page]").forEach((link) => {
    const active = link.dataset.page === state.page;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  syncVoiceControls();
}

