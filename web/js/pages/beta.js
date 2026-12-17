"use strict";

function showBetaLogin(mode = "login") {
  if ($("#beta-auth")?.dataset.mode === mode) return;
  syncParticipantProfile(null);
  $("#beta-quota").hidden = true;
  if (state.config?.beta) {
    live.stop();
    discardRecording();
    cancelSpeech();
    storage.remove("ml-session");
    storage.remove("mockroom-devops-session");
    state.config = null;
    state.session = null;
  }
  $("#start-dialog").close();
  document.body.classList.add("beta-signed-out");
  showBetaAuthForm(mode);
}

function showBetaCredentials() {
  document.body.classList.add("beta-signed-out");
  showBetaAuthForm("upgrade");
}

function showBetaAuthForm(mode) {
  const registering = mode === "register";
  const entering = mode === "login";
  const title = { login: "Вход", register: "Регистрация по приглашению", upgrade: "Настрой вход в аккаунт" }[mode];
  const submitLabel = { login: "Войти", register: "Продолжить", upgrade: "Сохранить и войти" }[mode];
  setPage(`
    <section class="beta-sign-in">
      <div class="beta-brand"><img src="/static/mockroom-logo-purple.png" alt="" width="48" height="48"><h1>${title}</h1></div>
      ${entering ? lossSurface() : ""}
      ${mode === "upgrade" ? "<p>Создай логин и пароль, чтобы открывать свою историю и прогресс с любого устройства.</p>" : ""}
      <form id="beta-auth" method="post" data-mode="${mode}">
        ${registering ? `
          <label class="field-label" for="invite-code">Код приглашения или восстановления</label>
          <input id="invite-code" name="code" type="password" required maxlength="128" autocomplete="off"
                 autocapitalize="none" spellcheck="false">` : ""}
        <label class="field-label" for="beta-username">Логин</label>
        <input id="beta-username" name="login" required maxlength="32" autocomplete="username"
               autocapitalize="none" spellcheck="false">
        <label class="field-label" for="beta-password">${entering ? "Пароль" : "Новый пароль для Mockroom"}</label>
        <input id="beta-password" name="password" type="password" required maxlength="256"
               ${entering ? 'autocomplete="current-password"' : 'minlength="8" autocomplete="new-password" aria-describedby="beta-password-hint"'}>
        ${entering ? "" : '<p id="beta-password-hint" class="beta-password-hint">От 8 символов. Придумай отдельный пароль для Mockroom или сгенерируй его в менеджере паролей.</p>'}
        <button class="button primary full" type="submit">${submitLabel}</button>
        <p id="beta-auth-error" role="alert" hidden></p>
      </form>
      ${mode === "upgrade" ? '<button class="text-button beta-back" type="button" data-action="logout">Выйти</button>' :
        `<button class="text-button beta-back" type="button" id="beta-switch">${entering ? "У меня есть код" : "Войти с паролем"}</button>`}
    </section>`, title);
  const switchMode = $("#beta-switch");
  switchMode?.addEventListener("click", () => showBetaLogin(entering ? "register" : "login"));
  $(registering ? "#invite-code" : "#beta-username").focus();
  $("#beta-auth").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button");
    const errorMessage = $("#beta-auth-error");
    button.disabled = true;
    if (switchMode) switchMode.disabled = true;
    errorMessage.hidden = true;
    try {
      const path = { login: "/beta/login", register: "/beta/register", upgrade: "/beta/credentials" }[mode];
      await api(path, { method: mode === "upgrade" ? "PUT" : "POST", body: Object.fromEntries(new FormData(form)) });
      form.reset();
      location.reload();
    } catch (error) {
      if (mode === "upgrade" && error.status === 401) { showBetaLogin(); return; }
      errorMessage.textContent = error.message;
      errorMessage.hidden = false;
    } finally {
      button.disabled = false;
      if (switchMode) switchMode.disabled = false;
    }
  });
}

function syncBetaControls(config) {
  document.body.classList.remove("beta-signed-out");
  syncParticipantProfile(config);
  settingsPage.querySelector('[data-action="logout"]').hidden = !config.beta;
  settingsPage.querySelector('[data-action="shutdown"]').hidden = config.beta;
  if (config.beta) void refreshBetaQuota();
}

let quotaSequence = 0;

async function refreshBetaQuota() {
  if (!state.config?.beta) return;
  const config = state.config;
  const sequence = ++quotaSequence;
  try {
    const { remaining, limit, unlimited, reset_at: resetAt } = await api("/beta/quota");
    if (sequence !== quotaSequence || state.config !== config) return;
    const quota = $("#beta-quota");
    const bar = $("#beta-quota-bar");
    quota.hidden = false;
    bar.hidden = Boolean(unlimited);
    if (unlimited) {
      $("#beta-quota-text").textContent = "Без суточных лимитов";
      quota.removeAttribute("title");
      return;
    }
    bar.max = Math.max(1, limit);
    bar.value = remaining;
    const text = `Запросы на сегодня · ${remaining.toLocaleString("ru-RU")} / ${limit.toLocaleString("ru-RU")}`;
    $("#beta-quota-text").textContent = text;
    bar.setAttribute("aria-valuetext", `Осталось ${remaining} из ${limit}`);
    quota.title = "Обновление квоты " + new Date(resetAt * 1000).toLocaleString("ru-RU");
  } catch { /* Keep the last known quota during a temporary connection failure. */ }
}

window.addEventListener("focus", refreshBetaQuota);
setInterval(() => { if (!document.hidden) void refreshBetaQuota(); }, 30000);
