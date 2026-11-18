"use strict";
const STUDIO_THEMES = ["oscuro", "claro", "morado", "protools", "logic", "gold"];
const STUDIO_THEME_NAMES = { oscuro: "Oscuro", claro: "Claro", morado: "Morado", protools: "Pro Tools", logic: "Logic Pro", gold: "Gold" };

function applyStudioTheme(id, quiet) {
  const theme = STUDIO_THEMES.includes(id) ? id : "oscuro";
  if (theme === "oscuro") delete document.body.dataset.studioTheme;
  else document.body.dataset.studioTheme = theme;
  try { localStorage.setItem("capzule.studioTheme", theme); } catch {}
  document.querySelectorAll("[data-studio-theme-choice]").forEach((button) => {
    const on = button.dataset.studioThemeChoice === theme;
    button.classList.toggle("active", on);
    button.setAttribute("aria-checked", on ? "true" : "false");
  });
  try { if (typeof drawRuler === "function") drawRuler(); } catch {}
  if (!quiet && typeof status === "function") status(`Tema ${STUDIO_THEME_NAMES[theme]}`);
  if (!quiet) document.getElementById("transportOptions")?.hidePopover?.();
}

function initStudioThemes() {
  let saved = "oscuro";
  try { saved = localStorage.getItem("capzule.studioTheme") || "oscuro"; } catch {}
  applyStudioTheme(saved, true);
  document.querySelectorAll("[data-studio-theme-choice]").forEach((button) => {
    button.addEventListener("click", () => applyStudioTheme(button.dataset.studioThemeChoice));
  });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initStudioThemes, { once: true });
else initStudioThemes();
