/* 3 Pedals Auto KE — Account Workspace Shell & Action UI (Parity with Admin Console) */
(() => {
  "use strict";
  const mount = document.getElementById("accountPanelMount");
  if (!mount) return;
  if (mount.parentElement !== document.body) document.body.appendChild(mount);

  const currentTheme = () =>
    document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";

  mount.innerHTML = `
    <dialog id="accDlg" class="account-dashboard-dialog" aria-label="3 Pedals Auto KE Account Workspace">
      <div id="accountMenuBackdrop" class="account-menu-backdrop" aria-hidden="true"></div>
      <aside id="accountMenu" class="account-sidebar" role="navigation" aria-label="Account navigation">
        <a class="account-sidebar-brand" href="/" aria-label="3 Pedals Auto KE home">
          <img src="favicon.svg" alt="" width="28" height="28" decoding="async">
          <span><strong>3 PEDALS</strong><small>Account Workspace</small></span>
        </a>
        <div class="seller-nav-identity">
          <small>Signed in member</small>
          <strong>Account workspace</strong>
          <span>Loading profile…</span>
        </div>
        <div class="seller-mode-switch" aria-label="Marketplace mode">
          <button type="button" data-buying><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span>Buying</span></button>
          <button type="button" class="selected" aria-current="page"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2H2v10l9.29 9.29a1 1 0 0 0 1.41 0l7.3-7.3a1 1 0 0 0 0-1.41Z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg><span>Selling</span></button>
        </div>
        <div class="seller-nav-label">Workspace</div>
        <button type="button" class="account-nav-btn active" data-page="overview" aria-current="page"><span class="account-nav-main"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg><span>Overview</span></span></button>
        <button type="button" class="account-nav-btn" data-page="buying"><span class="account-nav-main"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg><span>Buying workspace</span></span><span class="account-nav-count"></span></button>
        <button type="button" class="account-nav-btn" data-page="dashboard"><span class="account-nav-main"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/></svg><span>Insights</span></span></button>
        <div class="seller-nav-label">Selling &amp; Services</div>
        <button type="button" class="account-nav-btn" data-page="listings"><span class="account-nav-main"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11l2-5h10l2 5"/><path d="M3 11h18v6H3z"/><circle cx="7.5" cy="17" r="1.5"/><circle cx="16.5" cy="17" r="1.5"/></svg><span>My listings</span></span><span class="account-nav-count"></span></button>
        <button type="button" class="account-nav-btn" data-page="promotions"><span class="account-nav-main"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg><span>Promotions</span></span><span class="account-nav-count"></span></button>
        <button type="button" class="account-nav-btn" data-page="bookings"><span class="account-nav-main"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/></svg><span>Garage bookings</span></span><span class="account-nav-count"></span></button>
        <button type="button" class="account-nav-btn" data-page="chauffeur"><span class="account-nav-main"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M12 14v7"/><path d="m10.3 11-6-3.5"/><path d="m13.7 11 6-3.5"/></svg><span>Chauffeur bookings</span></span><span class="account-nav-count"></span></button>
        <button type="button" class="account-nav-btn" data-page="activity"><span class="account-nav-main"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><span>Activity centre</span></span><span class="account-nav-count"></span></button>
        <div class="seller-nav-label">Account</div>
        <button type="button" class="account-nav-btn" data-page="settings" data-account-tab="business"><span class="account-nav-main"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg><span>Profile</span></span></button>
        <button type="button" class="account-nav-btn" data-page="settings" data-account-tab="account"><span class="account-nav-main"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/></svg><span>Settings</span></span></button>
        <button type="button" class="account-nav-btn" data-seller-signup><span class="account-nav-main"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/></svg><span>Seller store URL</span></span></button>
        <div class="account-sidebar-footer">
          <button type="button" class="ap-btn ap-btn-ghost" id="accThemeToggle"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/></svg><span data-acc-theme-label>${currentTheme() === "light" ? "Dark theme" : "Light theme"}</span></button>
          <button type="button" class="ap-btn ap-btn-ghost" id="accHomeSide"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg><span>Back to site</span></button>
          <button type="button" class="ap-btn ap-btn-ghost" data-signout><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg><span>Sign out</span></button>
        </div>
      </aside>
      <section class="account-dashboard-main">
        <header class="account-dialog-head">
          <div class="account-topbar-left">
            <button id="accMenuToggle" type="button" aria-label="Open account menu" aria-expanded="false" aria-controls="accountMenu">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
            </button>
            <div class="account-breadcrumb">
              <span class="account-breadcrumb-root">Account</span>
              <span class="account-breadcrumb-sep" aria-hidden="true">/</span>
              <span id="accActiveSectionTitle" class="account-breadcrumb-current">Overview</span>
            </div>
          </div>
          <div class="account-global-search">
            <input id="accGlobalSearch" type="search" placeholder="Search listings, bookings, saved vehicles, settings…" aria-label="Search account workspace" autocomplete="off">
            <span class="account-search-kbd" aria-hidden="true">Ctrl K</span>
            <div id="accGlobalResults" class="account-global-results" hidden></div>
          </div>
          <div class="account-head-actions">
            <span id="accLastSync" class="account-sync-label"></span>
            <button id="accRefreshTop" type="button" class="ap-btn ap-btn-ghost"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><polyline points="21 3 21 8 16 8"/></svg><span>Refresh</span></button>
            <button id="accHomeTop" type="button" class="ap-btn ap-btn-ghost" aria-label="Return to homepage" title="Return to homepage">Back to site</button>
            <button id="accCloseTop" type="button" class="ap-icon-close" aria-label="Close account" title="Close account">×</button>
          </div>
        </header>
        <div id="accToastHost" class="acc-toast-host" aria-live="polite"></div>
        <div id="accBody" aria-live="polite"></div>
      </section>
    </dialog>
    <dialog id="accActionDlg" class="acc-action-dialog" aria-labelledby="accActionTitle"></dialog>`;

  const dlg = document.getElementById("accDlg");
  const actionDlg = document.getElementById("accActionDlg");
  const toastHost = document.getElementById("accToastHost");
  let fallbackToastHost = null;

  const escHtml = (value) =>
    String(value ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));

  function applyTheme(next) {
    const theme = next === "light" ? "light" : "dark";
    if (window.ThreePedalsUX && typeof window.ThreePedalsUX.setTheme === "function") {
      window.ThreePedalsUX.setTheme(theme);
    } else {
      document.documentElement.setAttribute("data-theme", theme);
      try {
        localStorage.setItem("3pedals:theme", theme);
      } catch (_) {}
    }
    const toggle = document.getElementById("accThemeToggle");
    if (toggle) {
      const lbl = toggle.querySelector("[data-acc-theme-label]");
      const nextText = theme === "light" ? "Dark theme" : "Light theme";
      if (lbl) lbl.textContent = nextText;
      else toggle.textContent = nextText;
    }
  }

  function syncThemeButton() {
    const toggle = document.getElementById("accThemeToggle");
    if (toggle) {
      const lbl = toggle.querySelector("[data-acc-theme-label]");
      const nextText = currentTheme() === "light" ? "Dark theme" : "Light theme";
      if (lbl) lbl.textContent = nextText;
      else toggle.textContent = nextText;
    }
  }

  function getToastHost() {
    if (dlg?.open && toastHost) return toastHost;
    if (!fallbackToastHost) {
      fallbackToastHost = document.createElement("div");
      fallbackToastHost.id = "siteToastHost";
      fallbackToastHost.className = "acc-toast-host acc-toast-host--floating";
      fallbackToastHost.setAttribute("aria-live", "polite");
      document.body.appendChild(fallbackToastHost);
    }
    return fallbackToastHost;
  }

  function toast(message, kind = "info", durationMs = 4400) {
    const text = String(message || "").trim();
    if (!text) return;
    const host = getToastHost();
    const item = document.createElement("div");
    item.className = `acc-toast acc-toast--${kind}`;
    item.setAttribute("role", kind === "err" ? "alert" : "status");
    item.innerHTML = `<span class="acc-toast-text">${escHtml(text)}</span><button type="button" class="acc-toast-close" aria-label="Dismiss message">×</button>`;
    const remove = () => {
      if (!item.isConnected) return;
      item.classList.add("is-leaving");
      window.setTimeout(() => item.remove(), 180);
    };
    item.querySelector(".acc-toast-close")?.addEventListener("click", remove);
    host.appendChild(item);
    while (host.children.length > 3) host.firstElementChild?.remove();
    window.setTimeout(remove, durationMs);
  }

  function openActionDialog(config) {
    return new Promise((resolve) => {
      if (!actionDlg) {
        resolve(null);
        return;
      }
      if (actionDlg.open) actionDlg.close();
      const {
        mode = "confirm",
        eyebrow = "Confirm Action",
        title = "Please confirm",
        message = "",
        helperNote = "",
        confirmText = "Confirm",
        cancelText = "Cancel",
        danger = false,
        label = "",
        placeholder = "",
        inputType = "text",
        min = "",
        step = "",
        defaultValue = "",
        required = false,
        matchExact = "",
        multiline = false,
      } = config || {};

      const fieldId = "accActionInput";
      const fieldMarkup =
        mode === "prompt"
          ? `<div class="acc-action-field">
              ${label ? `<label for="${fieldId}">${escHtml(label)}</label>` : ""}
              ${
                multiline
                  ? `<textarea id="${fieldId}" rows="3" placeholder="${escHtml(placeholder)}">${escHtml(defaultValue)}</textarea>`
                  : `<input id="${fieldId}" type="${escHtml(inputType)}" ${min !== "" ? `min="${escHtml(min)}"` : ""} ${step !== "" ? `step="${escHtml(step)}"` : ""} value="${escHtml(defaultValue)}" placeholder="${escHtml(placeholder)}" autocomplete="off">`
              }
            </div>`
          : "";

      actionDlg.innerHTML = `
        <form class="acc-action-form" novalidate>
          <div class="acc-action-head">
            <div>
              <span class="ap-eyebrow">${escHtml(eyebrow)}</span>
              <h3 id="accActionTitle">${escHtml(title)}</h3>
            </div>
            <button type="button" class="acc-action-x" data-action-cancel aria-label="Close">×</button>
          </div>
          ${message ? `<p class="acc-action-msg">${escHtml(message)}</p>` : ""}
          ${fieldMarkup}
          ${helperNote ? `<p class="acc-action-note">${escHtml(helperNote)}</p>` : ""}
          <p id="accActionError" class="acc-action-err" role="alert"></p>
          <div class="acc-action-btns">
            <button type="button" class="ap-btn ap-btn-ghost" data-action-cancel>${escHtml(cancelText)}</button>
            <button type="submit" class="ap-btn ${danger ? "ap-btn-danger" : "ap-btn-primary"}">${escHtml(confirmText)}</button>
          </div>
        </form>`;

      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        if (actionDlg.open) actionDlg.close();
        resolve(value);
      };

      const form = actionDlg.querySelector("form");
      const input = actionDlg.querySelector(`#${fieldId}`);
      const errEl = actionDlg.querySelector("#accActionError");

      actionDlg.querySelectorAll("[data-action-cancel]").forEach((btn) =>
        btn.addEventListener("click", () => finish(mode === "confirm" ? false : null))
      );

      actionDlg.addEventListener(
        "cancel",
        (ev) => {
          ev.preventDefault();
          finish(mode === "confirm" ? false : null);
        },
        { once: true }
      );

      actionDlg.addEventListener(
        "click",
        (ev) => {
          if (ev.target === actionDlg) finish(mode === "confirm" ? false : null);
        },
        { once: true }
      );

      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        if (mode === "confirm") {
          finish(true);
          return;
        }
        const raw = input ? String(input.value || "") : "";
        const trimmed = raw.trim();
        if (required && !trimmed) {
          if (errEl) errEl.textContent = "Please complete this field before continuing.";
          input?.focus();
          return;
        }
        if (inputType === "number") {
          const num = Number(trimmed);
          const minNum = min !== "" ? Number(min) : -Infinity;
          if (!trimmed || !Number.isFinite(num) || num < minNum) {
            if (errEl) errEl.textContent = min !== "" ? `Enter a valid number (${min} or higher).` : "Enter a valid number.";
            input?.focus();
            return;
          }
        }
        if (matchExact && trimmed !== matchExact) {
          if (errEl) errEl.textContent = `Type ${matchExact} exactly to confirm.`;
          input?.focus();
          return;
        }
        finish(trimmed);
      });

      actionDlg.showModal();
      window.requestAnimationFrame(() => {
        if (input) input.focus();
        else actionDlg.querySelector('[type="submit"]')?.focus();
      });
    });
  }

  window.ThreePedalsAccountUI = {
    toast,
    confirm: (opts) => openActionDialog({ ...(opts || {}), mode: "confirm" }),
    prompt: (opts) => openActionDialog({ ...(opts || {}), mode: "prompt" }),
    toggleTheme: () => applyTheme(currentTheme() === "light" ? "dark" : "light"),
    syncThemeButton,
  };
})();