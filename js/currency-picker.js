import { CURRENCIES, currencyCode, currencyMeta, rateNote, setCurrency } from "./currency.js?v=fx1";

const zh = () => document.body?.dataset.lang === "zh";
const t = (en, tw) => (zh() ? tw : en);

const FLAGS = {
  TWD: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#fe0000"/><rect width="14" height="10" fill="#000095"/><circle cx="7" cy="5" r="2.3" fill="#fff"/><circle cx="7" cy="5" r="1.15" fill="#000095"/></svg>`,
  USD: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#fff"/><path fill="#b22234" d="M0 0h28v1.54H0zm0 3.08h28v1.54H0zm0 3.08h28v1.54H0zm0 3.08h28v1.54H0zm0 3.07h28V20H0z"/><rect width="12" height="10.8" fill="#3c3b6e"/></svg>`,
  EUR: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#003399"/><circle cx="14" cy="10" r="4.2" fill="none" stroke="#ffcc00" stroke-width="1.3" stroke-dasharray="1.1 1.5"/></svg>`,
  JPY: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#fff"/><circle cx="14" cy="10" r="5" fill="#bc002d"/></svg>`,
  CNY: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#de2910"/><path fill="#ffde00" d="m6.2 3.4 1.1 3.2h3.4L8 8.6l1.1 3.2-2.9-2-2.9 2L4.4 8.6 1.7 6.6h3.4z"/></svg>`,
  HKD: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#de2910"/><g fill="#fff"><ellipse cx="14" cy="6.4" rx="1.5" ry="2.3"/><ellipse cx="17.6" cy="9.2" rx="1.5" ry="2.3" transform="rotate(72 17.6 9.2)"/><ellipse cx="16.2" cy="13.4" rx="1.5" ry="2.3" transform="rotate(144 16.2 13.4)"/><ellipse cx="11.8" cy="13.4" rx="1.5" ry="2.3" transform="rotate(216 11.8 13.4)"/><ellipse cx="10.4" cy="9.2" rx="1.5" ry="2.3" transform="rotate(288 10.4 9.2)"/></g></svg>`,
  KRW: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#fff"/><circle cx="14" cy="10" r="5.4" fill="#cd2e3a"/><path fill="#0047a0" d="M8.6 10a5.4 5.4 0 0 0 10.8 0 2.7 2.7 0 0 1-5.4 0 2.7 2.7 0 0 0-5.4 0z"/></svg>`,
  GBP: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#012169"/><path stroke="#fff" stroke-width="3.2" d="M0 0 28 20M28 0 0 20"/><path stroke="#c8102e" stroke-width="1.4" d="M0 0 28 20M28 0 0 20"/><path stroke="#fff" stroke-width="5" d="M14 0v20M0 10h28"/><path stroke="#c8102e" stroke-width="2.6" d="M14 0v20M0 10h28"/></svg>`,
  AUD: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#012169"/><path stroke="#fff" stroke-width="1.6" d="M0 0 12 9M12 0 0 9"/><path stroke="#fff" stroke-width="2.4" d="M6 0v9M0 4.5h12"/><path stroke="#e4002b" stroke-width="1.1" d="M6 0v9M0 4.5h12"/><circle cx="20" cy="14" r="1.6" fill="#fff"/><circle cx="23.2" cy="7.2" r="1.3" fill="#fff"/><circle cx="17.2" cy="8.4" r="1" fill="#fff"/></svg>`,
  CAD: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#fff"/><rect width="7" height="20" fill="#d80621"/><rect x="21" width="7" height="20" fill="#d80621"/><path fill="#d80621" d="M14 4.2 15.1 7h2.2l-1.7 1.4.7 2.3L14 9.4l-2.3 1.3.7-2.3L10.7 7h2.2z"/></svg>`,
  SGD: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#fff"/><rect width="28" height="10" fill="#ef3340"/><circle cx="8" cy="5" r="2.6" fill="#fff"/><circle cx="9.1" cy="5" r="2.1" fill="#ef3340"/></svg>`,
  MYR: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#fff"/><path fill="#cc0001" d="M0 0h28v1.43H0zm0 2.86h28v1.43H0zm0 2.85h28V10H0z"/><rect width="13" height="10" fill="#010066"/><circle cx="6.2" cy="5" r="2.5" fill="#fc0"/><circle cx="7.1" cy="5" r="2" fill="#010066"/></svg>`,
  THB: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#a51931"/><rect y="3.3" width="28" height="13.4" fill="#f4f5f8"/><rect y="6.6" width="28" height="6.8" fill="#2d2a4a"/></svg>`,
  PHP: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="10" fill="#0038a8"/><rect y="10" width="28" height="10" fill="#ce1126"/><path fill="#fff" d="M0 0 12 10 0 20z"/><circle cx="4.2" cy="10" r="1.5" fill="#fcd116"/></svg>`,
  VND: `<svg viewBox="0 0 28 20" aria-hidden="true"><rect width="28" height="20" fill="#da251d"/><path fill="#ff0" d="m14 4.2 1.5 4.5h4.7l-3.8 2.8 1.5 4.5L14 13.2 10.1 16l1.5-4.5-3.8-2.8h4.7z"/></svg>`,
};

const flagMarkup = (code) => `<span class="fx-flag">${FLAGS[code] || ""}</span>`;

const rateDay = () => {
  try {
    const row = JSON.parse(localStorage.getItem("immba-fx") || "null");
    const ms = Number(row?.updatedAt || row?.fetchedAt || 0);
    if (!ms) return "";
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(ms));
  } catch {
    return "";
  }
};

const footerText = () => {
  const day = rateDay();
  const live = day
    ? t(`Live rate · ${day}`, `即時匯率 · ${day}`)
    : t("Live rate", "即時匯率");
  return `${live} · ${t("indicative", "僅供參考")}`;
};

let open = false;
let activeIndex = 0;

const host = () => document.querySelector("[data-fx-picker]");
const trigger = () => document.querySelector("[data-fx-trigger]");
const popover = () => document.querySelector("[data-fx-pop]");
const options = () => [...document.querySelectorAll("[data-fx-option]")];

const placeHighlight = (item) => {
  const list = popover()?.querySelector("[data-fx-list]");
  const highlight = list?.querySelector(".fx-pop-highlight");
  if (!highlight) return;
  if (!item) {
    highlight.hidden = true;
    return;
  }
  highlight.hidden = false;
  highlight.style.height = `${item.offsetHeight}px`;
  highlight.style.transform = `translateY(${item.offsetTop}px)`;
};

const selectedOption = () => options().find((item) => item.getAttribute("aria-selected") === "true") || options()[0];

const place = () => {
  const btn = trigger();
  const panel = popover();
  if (!btn || !panel || panel.hidden) return;
  const rect = btn.getBoundingClientRect();
  const pad = 8;
  const gap = 10;
  const width = panel.offsetWidth;
  const height = panel.offsetHeight;
  let left = rect.right - width;
  let top = rect.bottom + gap;
  if (left < pad) left = pad;
  if (left + width > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - pad - width);
  if (top + height > window.innerHeight - pad) top = Math.max(pad, rect.top - gap - height);
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
};

const paintTrigger = () => {
  const btn = trigger();
  if (!btn) return;
  const meta = currencyMeta();
  btn.innerHTML = `${flagMarkup(meta.code)}<span class="fx-code">${meta.label}</span><span class="fx-chevron" aria-hidden="true"></span>`;
  btn.setAttribute("aria-expanded", String(open));
  btn.setAttribute("aria-label", t(`Currency, ${meta.label}`, `貨幣，${meta.label}`));
};

const paintOptions = () => {
  const panel = popover();
  if (!panel) return;
  const list = panel.querySelector("[data-fx-list]");
  const foot = panel.querySelector("[data-fx-foot]");
  const code = currencyCode();
  if (list) {
    list.innerHTML = `<span class="fx-pop-highlight" hidden></span>${CURRENCIES.map((row, index) => {
      const on = row.code === code;
      return `<button type="button" class="fx-option${on ? " is-on" : ""}" role="option" id="fx-opt-${row.code}" data-fx-option="${row.code}" aria-selected="${on}" tabindex="${index === activeIndex ? "0" : "-1"}">
        ${flagMarkup(row.code)}
        <span class="fx-code">${row.label}</span>
        <span class="fx-name">${zh() ? row.nameZh : row.name}</span>
      </button>`;
    }).join("")}`;
  }
  if (foot) {
    foot.innerHTML = `<span>${footerText()}</span><span>${rateNote()}</span>`;
  }
  panel.setAttribute("aria-label", t("Currency", "貨幣"));
};

const focusActive = () => {
  const item = options()[activeIndex];
  item?.focus();
  item?.scrollIntoView({ block: "nearest" });
  placeHighlight(item);
};

const setOpen = (next, { focus = false } = {}) => {
  const panel = popover();
  const btn = trigger();
  if (!panel || !btn) return;
  open = next;
  panel.hidden = !open;
  btn.setAttribute("aria-expanded", String(open));
  if (!open) return;
  activeIndex = Math.max(0, CURRENCIES.findIndex((row) => row.code === currencyCode()));
  paintOptions();
  place();
  requestAnimationFrame(() => {
    place();
    if (focus) focusActive();
    else placeHighlight(selectedOption());
  });
};

const choose = (code) => {
  setCurrency(code);
  setOpen(false);
  trigger()?.focus();
};

const move = (next) => {
  const count = CURRENCIES.length;
  activeIndex = (next + count) % count;
  options().forEach((item, index) => {
    item.tabIndex = index === activeIndex ? 0 : -1;
  });
  focusActive();
};

export const paintCurrencyPicker = () => {
  if (!host()) return;
  paintTrigger();
  if (open) {
    paintOptions();
    place();
    placeHighlight(options()[activeIndex] || selectedOption());
  }
};

export const mountCurrencyPicker = (slot) => {
  if (!slot || slot.querySelector("[data-fx-picker]")) return;
  slot.innerHTML = `<div class="fx-picker" data-fx-picker>
      <button type="button" class="fx-trigger" data-fx-trigger aria-haspopup="listbox" aria-expanded="false" aria-controls="fx-currency-pop"></button>
    </div>`;
  const panel = document.createElement("div");
  panel.className = "fx-pop";
  panel.id = "fx-currency-pop";
  panel.hidden = true;
  panel.setAttribute("data-fx-pop", "");
  panel.innerHTML = `<div class="fx-pop-list" role="listbox" data-fx-list tabindex="-1"></div>
    <div class="fx-pop-foot" data-fx-foot></div>`;
  document.body.append(panel);
  paintCurrencyPicker();

  slot.querySelector("[data-fx-trigger]")?.addEventListener("click", (event) => {
    event.preventDefault();
    setOpen(!open);
  });
  slot.querySelector("[data-fx-trigger]")?.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true, { focus: true });
    }
  });

  panel.addEventListener("mouseover", (event) => {
    const item = event.target.closest("[data-fx-option]");
    if (item) placeHighlight(item);
  });
  panel.addEventListener("focusin", (event) => {
    const item = event.target.closest("[data-fx-option]");
    if (item) placeHighlight(item);
  });
  panel.addEventListener("click", (event) => {
    const item = event.target.closest("[data-fx-option]");
    if (item) choose(item.getAttribute("data-fx-option"));
  });

  panel.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(activeIndex + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(activeIndex - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      move(0);
    } else if (event.key === "End") {
      event.preventDefault();
      move(CURRENCIES.length - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const item = options()[activeIndex];
      if (item) choose(item.getAttribute("data-fx-option"));
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      trigger()?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  });

  document.addEventListener("click", (event) => {
    if (!open) return;
    if (event.target.closest("[data-fx-picker], [data-fx-pop]")) return;
    setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && open) {
      setOpen(false);
      trigger()?.focus();
    }
  });
  window.addEventListener("resize", place);
  window.addEventListener("scroll", place, true);
};
