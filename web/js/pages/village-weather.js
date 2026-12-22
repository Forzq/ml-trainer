"use strict";

function villageWeatherDialog() {
  return `<dialog class="modal village-weather" aria-labelledby="weather-title">
    <div class="modal-heading">
      <h2 id="weather-title">Погода в деревне</h2>
      <form method="dialog"><button class="icon-button" aria-label="Закрыть">${icon("close")}</button></form>
    </div>
    <p>Выбери город, чтобы на поляне менялись осадки и освещение. Город сохранится в этом браузере. Определение по IP и GPS отключено.</p>
    <form data-search-city>
      <input type="search" aria-label="Город" placeholder="Название города" minlength="2" maxlength="70" required autofocus>
      <button class="button primary">Найти</button>
    </form>
    <div data-cities aria-live="polite"></div>
    <button class="button small" data-weather-off type="button" hidden>Отключить и забыть город</button>
    <small>Для поиска Mockroom передаст название города в <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>, для погоды — округлённые координаты города. Обновление раз в 30 минут. Города из <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a>.</small>
  </dialog>`;
}

function villageConditions(code) {
  if (code >= 95) return ["storm", "Гроза"];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ["snow", "Снег"];
  if (code >= 51) return ["rain", code <= 57 ? "Морось" : "Дождь"];
  if (code === 45 || code === 48) return ["fog", "Туман"];
  if (code >= 2) return ["clouds", "Облачно"];
  return ["clear", code ? "Преимущественно ясно" : "Ясно"];
}

function enableVillageWeather(village, config) {
  const button = village.querySelector("[data-weather-open]");
  const label = button.querySelector("span");
  const sky = village.querySelector(".village-sky");
  const dialog = village.querySelector(".village-weather");
  const form = dialog.querySelector("[data-search-city]");
  const results = dialog.querySelector("[data-cities]");
  const off = dialog.querySelector("[data-weather-off]");
  const key = "mockroom-weather:" + (config.participant_login || "local");
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let city, due = 0, visible = false, timer;
  try {
    const saved = JSON.parse(storage.get(key));
    if (typeof saved?.name === "string" && Number.isFinite(saved.lat) && Number.isFinite(saved.lon)) city = saved;
  } catch { storage.remove(key); }

  function showDefault() {
    label.textContent = city ? city.name : "Погода";
    button.title = "Настроить погоду";
    delete sky.dataset.weather;
    delete sky.dataset.light;
  }

  async function refresh() {
    clearTimeout(timer);
    if (!city || !visible || document.hidden || signal.aborted || state.config !== config) return;
    if (Date.now() < due) {
      timer = setTimeout(refresh, due - Date.now());
      return;
    }
    const selected = city;
    due = Date.now() + 1800000;
    try {
      const current = await api("/weather/current", {
        method: "POST", body: { lat: city.lat, lon: city.lon }, signal,
      });
      if (city !== selected || signal.aborted) return;
      const [kind, description] = villageConditions(current.code);
      sky.dataset.weather = kind;
      sky.dataset.light = current.day ? "day" : "night";
      label.textContent = `${city.name} · ${current.temperature}°C · ${description}`;
      button.title = "Погода по данным Open-Meteo · Изменить город";
    } catch {
      if (city !== selected || signal.aborted) return;
      showDefault();
      label.textContent = city.name + " · нет данных";
      due = Date.now() + 300000;
    }
    refresh();
  }

  function select(value) {
    city = value;
    if (value) storage.set(key, JSON.stringify(value));
    else storage.remove(key);
    due = 0;
    dialog.close();
    showDefault();
    refresh();
  }

  button.onclick = () => {
    results.replaceChildren();
    off.hidden = !city;
    form.querySelector("input").value = city?.name || "";
    dialog.showModal();
  };
  off.onclick = () => select(null);
  form.onsubmit = async event => {
    event.preventDefault();
    const name = form.querySelector("input").value.trim();
    const submit = form.querySelector("button");
    submit.disabled = true;
    results.textContent = "Ищем город…";
    try {
      const cities = await api("/weather/cities", { method: "POST", body: { name }, signal });
      if (signal.aborted || !dialog.open) return;
      results.textContent = cities.length ? "" : "Город не найден. Проверь название.";
      for (const item of cities) {
        const option = document.createElement("button");
        option.type = "button";
        option.className = "button";
        option.textContent = [...new Set([item.name, item.region, item.country].filter(Boolean))].join(", ");
        option.onclick = () => select({ name: item.name, lat: item.lat, lon: item.lon });
        results.append(option);
      }
    } catch {
      results.textContent = "Не удалось найти город. Проверь название или попробуй позже.";
    } finally {
      submit.disabled = false;
    }
  };

  showDefault();
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  });
  observer.observe(sky);
  document.addEventListener("visibilitychange", refresh, { signal });
  return () => {
    lifetime.abort();
    observer.disconnect();
    clearTimeout(timer);
  };
}
