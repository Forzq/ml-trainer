"use strict";

function setupAdminAccounts() {
  const rows = byId("accounts");
  const search = byId("search");
  const menu = byId("account-menu");
  const editor = byId("account-editor");
  const limitForm = byId("account-limit-editor");
  const noteForm = byId("account-notes-editor");
  const noteInput = noteForm.elements.text;
  const noteDrafts = new Map();
  const triggers = new Map();
  let accounts = [];
  let menuTrigger = null;
  let editingAccount = null;

  const displayName = (account) => account.display_name || account.label || "Без имени";
  const menuItem = (name) => menu.querySelector(`[data-account-action="${name}"]`);
  const findAccount = (id) => accounts.find((account) => account.id === id);
  const closeMenu = () => { if (menu.matches(":popover-open")) menu.hidePopover(); };

  function renderRows() {
    closeMenu();
    triggers.clear();
    const query = search.value.trim().toLowerCase();
    const fragment = document.createDocumentFragment();
    for (const account of accounts) {
      if (![account.label, account.display_name, account.login, account.id]
        .some((value) => value?.toLowerCase().includes(query))) continue;
      const row = byId("account-row").content.cloneNode(true);
      const find = (selector) => row.querySelector(selector);
      const name = displayName(account);
      find(".account-name").textContent = name;
      const button = find(".account-menu-button");
      button.setAttribute("aria-label", "Действия · " + name);
      button.dataset.account = account.id;
      triggers.set(account.id, button);
      const login = find(".account-login");
      login.hidden = !account.login || account.login === name.toLowerCase();
      login.textContent = account.login ? "Логин " + account.login : "";
      const label = find(".account-label");
      label.hidden = !account.display_name || !account.label || account.label === name;
      label.textContent = account.label;
      const state = account.active ? (account.limit === 0 && !account.unlimited ? "На паузе" : "Активен") : "Отключён";
      const quota = account.custom ? "своя квота" : "по умолчанию";
      find(".account-state").textContent = account.unlimited ? state : state + " · " + quota;
      find(".account-registration").textContent = account.registered_at == null
        ? "Ожидает входа" : "Регистрация " + date.format(account.registered_at * 1000);
      find(".account-id").textContent = account.id;
      find(".account-used").textContent = number.format(account.used);
      const outsideQuota = find(".account-outside-quota");
      outsideQuota.hidden = !account.outside_quota;
      outsideQuota.textContent = "Вне квоты · " + number.format(account.outside_quota || 0);
      find(".account-remaining").textContent = account.remaining === null ? "∞" : number.format(account.remaining);
      find(".account-limit-value").textContent = account.unlimited ? "Без лимита" : number.format(account.limit);
      fragment.append(row);
    }
    rows.replaceChildren(fragment);
    byId("empty").hidden = triggers.size > 0;
  }

  function positionMenu() {
    if (!menuTrigger) return;
    const anchor = menuTrigger.getBoundingClientRect();
    const margin = 8;
    const { clientWidth, clientHeight } = document.documentElement;
    if (anchor.bottom < 0 || anchor.top > clientHeight) { closeMenu(); return; }
    const left = Math.max(margin, Math.min(anchor.left, clientWidth - menu.offsetWidth - margin));
    const below = anchor.bottom + margin;
    const above = anchor.top - menu.offsetHeight - margin;
    const top = below + menu.offsetHeight + margin <= clientHeight || above < margin ? below : above;
    menu.style.left = `${left}px`;
    menu.style.top = `${Math.max(margin, Math.min(top, clientHeight - menu.offsetHeight - margin))}px`;
  }

  function renderNotes(account) {
    const fragment = document.createDocumentFragment();
    for (const note of account.notes) {
      const entry = document.createElement("li");
      const stamp = document.createElement("time");
      stamp.textContent = date.format(new Date(note.created_at * 1000));
      const content = document.createElement("p");
      content.textContent = note.text;
      entry.append(stamp, content);
      fragment.append(entry);
    }
    byId("account-notes-list").replaceChildren(fragment);
  }

  function openEditor(account, notes) {
    closeMenu();
    editingAccount = account.id;
    byId("account-editor-title").textContent = notes ? "Заметки" : "Суточная квота";
    byId("account-editor-name").textContent = displayName(account);
    message("account-editor-error", "");
    noteForm.hidden = !notes;
    limitForm.hidden = notes;
    if (notes) {
      renderNotes(account);
      noteInput.value = noteDrafts.get(account.id) || "";
    } else {
      limitForm.elements.maximum.value = account.limit;
    }
    editor.showModal();
    (notes ? noteInput : limitForm.elements.maximum).focus();
  }

  rows.addEventListener("click", (event) => {
    const button = event.target.closest(".account-menu-button");
    if (!button) return;
    event.preventDefault();
    if (busy) return;
    const same = menuTrigger === button;
    closeMenu();
    if (same) return;
    const account = findAccount(button.dataset.account);
    menuItem("edit-limit").hidden = Boolean(account.unlimited);
    menuItem("reset-limit").hidden = !account.custom || account.unlimited;
    menuItem("unlimited").textContent = account.unlimited ? "Вернуть суточные лимиты" : "Отключить суточные лимиты";
    menuItem("reset-usage").disabled = !account.used && !account.outside_quota;
    menuItem("notes").textContent = account.notes.length ? `Заметки (${account.notes.length})` : "Заметки";
    message("account-menu-error", "");
    menuTrigger = button;
    button.setAttribute("aria-expanded", "true");
    menu.showPopover({ source: button });
    positionMenu();
    menu.querySelector("button:not([hidden]):not(:disabled)").focus({ preventScroll: true });
  });
  menu.addEventListener("beforetoggle", (event) => {
    if (event.newState === "closed") {
      menuTrigger?.setAttribute("aria-expanded", "false");
      menuTrigger = null;
    }
  });
  window.addEventListener("resize", positionMenu);
  window.addEventListener("scroll", positionMenu, { capture: true, passive: true });
  search.addEventListener("input", renderRows);

  menu.addEventListener("click", (event) => {
    const button = event.target.closest("[data-account-action]");
    if (!button || !menuTrigger || busy) return;
    const account = findAccount(menuTrigger.dataset.account);
    const name = button.dataset.accountAction;
    if (name === "edit-limit" || name === "notes") {
      openEditor(account, name === "notes");
      return;
    }
    void action(button, async () => {
      let updated, feedback;
      if (name === "reset-limit") {
        updated = await updateLimit("account", account.id, null);
        feedback = "Квота сброшена.";
      } else if (name === "unlimited") {
        const enabled = !account.unlimited;
        updated = await adminApi(`accounts/${account.id}/unlimited`, "PUT", { enabled });
        feedback = enabled ? "Суточные лимиты отключены." : "Суточные лимиты включены.";
      } else {
        updated = await adminApi(`accounts/${account.id}/reset-usage`, "POST");
        feedback = "Расход участника за сегодня обнулён.";
      }
      render(updated);
      triggers.get(account.id)?.focus();
      message("status", feedback);
    }, "account-menu-error");
  });

  byId("close-account-editor").addEventListener("click", () => editor.close());
  editor.addEventListener("close", () => triggers.get(editingAccount)?.focus());
  limitForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const account = editingAccount;
    void action(limitForm.querySelector("button"), async () => {
      const data = await updateLimit("account", account, limitForm.elements.maximum.value);
      editor.close();
      render(data);
      message("status", "Квота сохранена.");
    }, "account-editor-error");
  });
  noteInput.addEventListener("input", () => noteDrafts.set(editingAccount, noteInput.value));
  noteForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const account = editingAccount;
    const text = noteInput.value;
    void action(noteForm.querySelector("button"), async () => {
      const data = await adminApi(`accounts/${account}/notes`, "POST", { text });
      if (noteDrafts.get(account) === text) noteDrafts.delete(account);
      render(data);
      if (editor.open) {
        renderNotes(findAccount(account));
        noteInput.value = noteDrafts.get(account) || "";
        noteInput.focus();
      }
      message("status", "Заметка добавлена.");
    }, "account-editor-error");
  });

  return {
    render(entries) { accounts = entries; renderRows(); },
    clear() {
      closeMenu();
      editingAccount = null;
      if (editor.open) editor.close();
      accounts = [];
      noteDrafts.clear();
      triggers.clear();
      rows.replaceChildren();
    },
  };
}
