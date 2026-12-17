"use strict";

const profileAnimals = [
  "Енот", "Капибара", "Рыжий кот", "Красная панда", "Корги",
  "Альпака", "Сова", "Пингвин", "Хомяк", "Квокка",
  "Лягушка", "Лиса", "Гусь", "Аксолотль", "Ёж",
  "Выдра", "Коала", "Тупик", "Бегемот", "Крокодил",
];
const sidebarProfile = $("#sidebar-profile");
const profileCard = settingsPage.querySelector("#participant-account");
const profileAvatarDialog = $("#profile-avatar-dialog");
const profileAvatarForm = $("#profile-avatar-form");
const profileAvatarFile = $("#profile-avatar-file");
const profileAvatarPreview = $("#profile-avatar-preview");
const profileAvatarError = $("#profile-avatar-error");
const profileAvatarSave = profileAvatarForm.querySelector("button[type=submit]");
const profileAvatarImagePath = "/beta/profile/avatar/image";
const profilePasswordDialog = $("#profile-password-dialog");
const profilePasswordForm = $("#profile-password-form");
let profileAvatarRevision = 0;
let profilePreviewUrl = "";
let profilePreviewReady = false;

function paintProfileAvatar(element, index) {
  element.style.setProperty("--portrait-x", `${(index % 5) * 25}%`);
  element.style.setProperty("--portrait-y", `${Math.floor(index / 5) * (100 / 3)}%`);
}

function currentProfileImage() {
  return `/api${profileAvatarImagePath}?version=${profileAvatarRevision}`;
}

function paintAccountAvatar(element, config) {
  paintProfileAvatar(element, config.participant_avatar);
  element.classList.toggle("profile-avatar-custom", Boolean(config.participant_avatar_custom));
  if (config.participant_avatar_custom) element.style.setProperty("--profile-image", `url("${currentProfileImage()}")`);
  else element.style.removeProperty("--profile-image");
}

function syncParticipantProfile(config) {
  const active = Boolean(config?.beta && config.participant_login && Number.isInteger(config.participant_avatar));
  sidebarProfile.hidden = profileCard.hidden = !active;
  if (!active) {
    profileAvatarDialog.close();
    profilePasswordDialog.close();
    profilePasswordForm.reset();
    return;
  }
  const { participant_login: login } = config;
  $("#sidebar-profile-login").textContent = login;
  sidebarProfile.setAttribute("aria-label", `Настройки аккаунта ${login}`);
  profileCard.querySelector("#settings-profile-login").textContent = login;
  paintAccountAvatar($("#sidebar-profile-avatar"), config);
  paintAccountAvatar(profileCard.querySelector("#settings-profile-avatar"), config);
}

function setProfileFormError(element, text) {
  element.hidden = !text;
  element.textContent = text;
}

async function saveProfileForm(form, path, body, error, onSaved) {
  const config = state.config;
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  setProfileFormError(error, "");
  try {
    const result = await api(path, { method: "PUT", body });
    if (state.config !== config) return;
    onSaved(result);
    form.closest("dialog").close();
  } catch (failure) {
    setProfileFormError(error, failure.message);
  } finally {
    button.disabled = false;
  }
}

const avatarOptions = document.createDocumentFragment();
profileAnimals.forEach((animal, index) => {
  const choice = document.createElement("label");
  choice.className = "profile-avatar-choice";
  choice.title = animal;
  const input = document.createElement("input");
  input.type = "radio";
  input.name = "avatar";
  input.value = index;
  input.className = "sr-only";
  input.setAttribute("aria-label", animal);
  const portrait = document.createElement("span");
  portrait.className = "profile-avatar";
  portrait.setAttribute("aria-hidden", "true");
  paintProfileAvatar(portrait, index);
  choice.append(input, portrait);
  avatarOptions.append(choice);
});
$("#profile-avatar-grid").append(avatarOptions);

function discardProfilePreview() {
  if (profilePreviewUrl) URL.revokeObjectURL(profilePreviewUrl);
  profilePreviewUrl = "";
  profilePreviewReady = false;
}

function syncAvatarPicker() {
  const preset = profileAvatarForm.elements.avatar.value !== "";
  const source = profilePreviewUrl || (!preset && state.config?.participant_avatar_custom ? currentProfileImage() : "");
  profileAvatarPreview.hidden = !source;
  if (!source) profileAvatarPreview.removeAttribute("src");
  else if (profileAvatarPreview.getAttribute("src") !== source) profileAvatarPreview.src = source;
  profileAvatarSave.disabled = profilePreviewUrl ? !profilePreviewReady : !preset;
}

profileAvatarFile.addEventListener("change", async () => {
  discardProfilePreview();
  setProfileFormError(profileAvatarError, "");
  const file = profileAvatarFile.files[0];
  if (!file) { syncAvatarPicker(); return; }
  if (file.size > 8 * 1024 * 1024 || (file.type && !["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
    profileAvatarFile.value = "";
    syncAvatarPicker();
    setProfileFormError(profileAvatarError, "Выбери JPG, PNG или WebP до 8 МБ.");
    return;
  }
  const url = URL.createObjectURL(file);
  profilePreviewUrl = url;
  syncAvatarPicker();
  try {
    await profileAvatarPreview.decode();
    if (profilePreviewUrl !== url) return;
    profilePreviewReady = true;
    const selected = profileAvatarForm.querySelector("input[type=radio]:checked");
    if (selected) selected.checked = false;
  } catch {
    if (profilePreviewUrl !== url) return;
    discardProfilePreview();
    profileAvatarFile.value = "";
    setProfileFormError(profileAvatarError, "Не удалось открыть изображение.");
  }
  syncAvatarPicker();
});

profileAvatarForm.addEventListener("change", (event) => {
  if (event.target.name !== "avatar") return;
  discardProfilePreview();
  profileAvatarFile.value = "";
  setProfileFormError(profileAvatarError, "");
  syncAvatarPicker();
});

profileCard.querySelector("#choose-profile-avatar").addEventListener("click", () => {
  discardProfilePreview();
  profileAvatarForm.reset();
  setProfileFormError(profileAvatarError, "");
  if (!state.config.participant_avatar_custom) {
    profileAvatarForm.elements.avatar.value = String(state.config.participant_avatar);
  }
  syncAvatarPicker();
  profileAvatarDialog.showModal();
  (profileAvatarForm.querySelector("input:checked") || profileAvatarFile).focus();
});
profileAvatarDialog.addEventListener("close", () => {
  discardProfilePreview();
  profileAvatarForm.reset();
  profileAvatarPreview.removeAttribute("src");
});
profileAvatarForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (profileAvatarSave.disabled) return;
  if (profilePreviewReady && profileAvatarFile.files.length) {
    const body = new FormData();
    body.append("image", profileAvatarFile.files[0]);
    void saveProfileForm(profileAvatarForm, profileAvatarImagePath, body, profileAvatarError, () => {
      state.config.participant_avatar_custom = true;
      profileAvatarRevision += 1;
      syncParticipantProfile(state.config);
      toast("Аватарка сохранена.");
    });
    return;
  }
  void saveProfileForm(profileAvatarForm, "/beta/profile/avatar",
    { avatar: Number(profileAvatarForm.elements.avatar.value) }, profileAvatarError, ({ avatar }) => {
      state.config.participant_avatar = avatar;
      state.config.participant_avatar_custom = false;
      syncParticipantProfile(state.config);
      toast("Аватарка сохранена.");
    });
});

profileCard.querySelector("#change-profile-password").addEventListener("click", () => {
  profilePasswordForm.reset();
  setProfileFormError($("#profile-password-error"), "");
  profilePasswordDialog.showModal();
  profilePasswordForm.elements.current_password.focus();
});
profilePasswordDialog.addEventListener("close", () => profilePasswordForm.reset());
profilePasswordForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const error = $("#profile-password-error");
  const { current_password, new_password } = Object.fromEntries(new FormData(profilePasswordForm));
  if (new_password !== $("#repeat-profile-password").value) {
    setProfileFormError(error, "Новые пароли не совпадают.");
    return;
  }
  void saveProfileForm(profilePasswordForm, "/beta/profile/password", { current_password, new_password }, error,
    () => toast("Пароль изменён."));
});

document.querySelectorAll("[data-close-account-dialog]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});
