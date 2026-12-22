const RATE_KEY = "immba-fx";
const PICK_KEY = "immba-currency";
const SIX_HOURS = 6 * 60 * 60 * 1000;
const ENDPOINT = "https://open.er-api.com/v6/latest/TWD";

export const CURRENCIES = [
  { code: "TWD", label: "NTD", name: "New Taiwan dollar", nameZh: "新台幣", symbol: "NT$", digits: 0 },
  { code: "USD", label: "USD", name: "US dollar", nameZh: "美元", symbol: "US$", digits: 2 },
  { code: "EUR", label: "EUR", name: "Euro", nameZh: "歐元", symbol: "€", digits: 2 },
  { code: "JPY", label: "JPY", name: "Japanese yen", nameZh: "日圓", symbol: "¥", digits: 0 },
  { code: "CNY", label: "CNY", name: "Chinese yuan", nameZh: "人民幣", symbol: "CN¥", digits: 2 },
  { code: "HKD", label: "HKD", name: "Hong Kong dollar", nameZh: "港幣", symbol: "HK$", digits: 2 },
  { code: "KRW", label: "KRW", name: "Korean won", nameZh: "韓元", symbol: "₩", digits: 0 },
  { code: "GBP", label: "GBP", name: "British pound", nameZh: "英鎊", symbol: "£", digits: 2 },
  { code: "AUD", label: "AUD", name: "Australian dollar", nameZh: "澳幣", symbol: "A$", digits: 2 },
  { code: "CAD", label: "CAD", name: "Canadian dollar", nameZh: "加幣", symbol: "C$", digits: 2 },
  { code: "SGD", label: "SGD", name: "Singapore dollar", nameZh: "新加坡幣", symbol: "S$", digits: 2 },
  { code: "MYR", label: "MYR", name: "Malaysian ringgit", nameZh: "令吉", symbol: "RM", digits: 2 },
  { code: "THB", label: "THB", name: "Thai baht", nameZh: "泰銖", symbol: "฿", digits: 2 },
  { code: "PHP", label: "PHP", name: "Philippine peso", nameZh: "披索", symbol: "₱", digits: 2 },
  { code: "VND", label: "VND", name: "Vietnamese dong", nameZh: "越南盾", symbol: "₫", digits: 0 },
];

const zh = () => document.body?.dataset.lang === "zh";

const readJson = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
};

export const currencyCode = () => {
  const saved = String(localStorage.getItem(PICK_KEY) || "TWD").toUpperCase();
  return CURRENCIES.some((row) => row.code === saved) ? saved : "TWD";
};

export const currencyMeta = (code = currencyCode()) => CURRENCIES.find((row) => row.code === code) || CURRENCIES[0];

export const displayMeta = () => {
  const code = currencyCode();
  if (code !== "TWD" && !rateFor(code)) return CURRENCIES[0];
  return currencyMeta(code);
};

const readRates = () => {
  const row = readJson(RATE_KEY);
  if (!row || typeof row !== "object" || !row.rates) return null;
  return row;
};

let memory = readRates();
let pending = null;

const fresh = (row) => row && Date.now() - Number(row.fetchedAt || 0) < SIX_HOURS;

export const rateFor = (code = currencyCode()) => {
  if (code === "TWD") return 1;
  const rate = Number(memory?.rates?.[code]);
  return Number.isFinite(rate) && rate > 0 ? rate : 0;
};

export const convertAmount = (twd, code = currencyCode()) => {
  const amount = Math.max(0, Number(twd) || 0);
  if (code === "TWD") return amount;
  const rate = rateFor(code);
  if (!rate) return amount;
  const digits = currencyMeta(code).digits;
  const factor = 10 ** digits;
  return Math.round(amount * rate * factor) / factor;
};

export const formatMoney = (twd) => {
  const code = currencyCode();
  const meta = currencyMeta(code);
  const rate = rateFor(code);
  const use = code !== "TWD" && rate ? code : "TWD";
  const shown = currencyMeta(use);
  const value = convertAmount(twd, use);
  const locale = zh() ? "zh-TW" : "en-US";
  const number = value.toLocaleString(locale, {
    minimumFractionDigits: shown.digits,
    maximumFractionDigits: shown.digits,
  });
  return `${shown.symbol}${number}`;
};

const stamp = (ms) => {
  if (!ms) return "";
  return new Intl.DateTimeFormat(zh() ? "zh-TW" : "en-GB", {
    timeZone: "Asia/Taipei",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
};

export const rateNote = () => {
  const code = currencyCode();
  const when = stamp(memory?.updatedAt || memory?.fetchedAt);
  if (code === "TWD") {
    return zh()
      ? `價格以新台幣計。匯率每 6 小時更新一次${when ? `。目前匯率時間 ${when}` : ""}。`
      : `Prices are in NTD. Rates refresh every 6 hours${when ? `. Rate time ${when}` : ""}.`;
  }
  const rate = rateFor(code);
  if (!rate) {
    return zh() ? "匯率暫時無法載入，價格仍以新台幣顯示。" : "The rate could not be loaded, so prices stay in NTD.";
  }
  const meta = currencyMeta(code);
  const unit = rate.toLocaleString(zh() ? "zh-TW" : "en-US", { maximumFractionDigits: 6 });
  const pay = zh() ? "付款仍以新台幣。" : "Payment stays in NTD.";
  return zh()
    ? `1 NTD = ${unit} ${meta.label} · ${when} · 每 6 小時更新。${pay}`
    : `1 NTD = ${unit} ${meta.label} · ${when} · refreshes every 6 hours. ${pay}`;
};

const publish = () => {
  window.dispatchEvent(new Event("immba:currency"));
};

export const setCurrency = (code) => {
  const next = CURRENCIES.some((row) => row.code === code) ? code : "TWD";
  localStorage.setItem(PICK_KEY, next);
  publish();
};

const saveRates = (row) => {
  memory = row;
  try {
    localStorage.setItem(RATE_KEY, JSON.stringify(row));
  } catch {
    /* The live rate still works for this visit if storage is full. */
  }
};

export const loadRates = async () => {
  if (fresh(memory)) return memory;
  if (pending) return pending;
  pending = (async () => {
    try {
      const response = await fetch(ENDPOINT);
      const data = await response.json();
      if (!response.ok || data?.result !== "success" || !data.rates) throw new Error("rates");
      const rates = { TWD: 1 };
      CURRENCIES.forEach((row) => {
        const value = Number(data.rates[row.code]);
        if (Number.isFinite(value) && value > 0) rates[row.code] = value;
      });
      saveRates({
        fetchedAt: Date.now(),
        updatedAt: Number(data.time_last_update_unix) * 1000 || Date.now(),
        rates,
      });
      publish();
      return memory;
    } catch {
      if (memory) publish();
      return memory;
    } finally {
      pending = null;
    }
  })();
  return pending;
};

export const watchRates = () => {
  void loadRates();
  window.setInterval(() => {
    if (!fresh(memory)) void loadRates();
  }, 60 * 1000);
};
