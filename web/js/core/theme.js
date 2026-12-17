/* Apply the saved theme before styles load, so the desktop window never flashes white. */
(() => {
  let saved, direction = "ml";
  try {
    saved = localStorage.getItem("ml-theme");
    if (localStorage.getItem("mockroom-direction") === "devops") direction = "devops";
  } catch {}
  document.documentElement.dataset.direction = direction;

  function set(theme) {
    const preference = theme === "light" ? "light" : "dark";
    const value = direction === "devops" ? "dark" : preference;
    document.documentElement.dataset.theme = value;
    document.documentElement.style.colorScheme = value;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content", direction === "devops" ? "#0b0b0b" : value === "dark" ? "#121218" : "#f7f8fa");
    if (direction === "ml") {
      try { localStorage.setItem("ml-theme", preference); } catch {}
    }
    window.dispatchEvent(new CustomEvent("ml-theme-change", { detail: value }));
    return value;
  }

  window.MLTheme = { set, get current() { return document.documentElement.dataset.theme; } };
  set(saved);
})();
