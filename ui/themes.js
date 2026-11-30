"use strict";
const STUDIO_THEMES = ["oscuro", "claro", "morado", "protools", "logic", "gold"];
const STUDIO_THEME_NAMES = { oscuro: "Oscuro", claro: "Claro", morado: "Morado", protools: "Pro Tools", logic: "Logic Pro", gold: "Gold" };

function applyStudioTheme(id, quiet, options) {
  const theme = STUDIO_THEMES.includes(id) ? id : "oscuro";
  if (theme === "oscuro") delete document.body.dataset.studioTheme;
  else document.body.dataset.studioTheme = theme;
  try { localStorage.setItem("capzule.studioTheme", theme); } catch {}
  document.querySelectorAll("[data-studio-theme-choice]").forEach((button) => {
    const on = button.dataset.studioThemeChoice === theme;
    button.classList.toggle("active", on);
    button.setAttribute("role", "radio");
    button.setAttribute("aria-checked", on ? "true" : "false");
  });
  try { if (typeof drawRuler === "function") drawRuler(); } catch {}
  try { if (typeof drawEq === "function") drawEq(); } catch {}
  try { if (typeof PeqUI !== "undefined" && PeqUI.isOpen?.()) PeqUI.refresh(); } catch {}
  try { window.dispatchEvent(new CustomEvent("capzule:themechange", { detail: { theme } })); } catch {}
  if (!quiet && typeof status === "function") status(`Tema ${STUDIO_THEME_NAMES[theme]}`);
  if (!quiet && !options?.keepOpen) document.getElementById("transportOptions")?.hidePopover?.();
}

function initStudioThemes() {
  let saved = "oscuro";
  try { saved = localStorage.getItem("capzule.studioTheme") || "oscuro"; } catch {}
  const choices = Array.from(document.querySelectorAll("[data-studio-theme-choice]"));
  choices.forEach((button, idx) => {
    button.setAttribute("role", "radio");
    button.addEventListener("click", () => applyStudioTheme(button.dataset.studioThemeChoice, false, { keepOpen: true }));
    button.addEventListener("keydown", (event) => {
      const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : (event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0);
      if (!step) return;
      event.preventDefault();
      const next = choices[(idx + step + choices.length) % choices.length];
      if (next) {
        next.focus();
        applyStudioTheme(next.dataset.studioThemeChoice, false, { keepOpen: true });
      }
    });
  });
  applyStudioTheme(saved, true);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initStudioThemes, { once: true });
else initStudioThemes();
