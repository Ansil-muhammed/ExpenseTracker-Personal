const STORAGE_KEY = 'gap-data';
const THEME_KEY = 'gap-theme';

function nextMonthKey() {
  const d = new Date();
  const nm = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return `${nm.getFullYear()}-${String(nm.getMonth() + 1).padStart(2, '0')}`;
}

function defaultData() {
  return {
    salary: 0,
    salDay: 5,
    save: 0,
    aside: 0,
    openingBal: 0,
    salaryStatus: {},
    startMonth: nextMonthKey(),
    emis: [],
    bills: [],
    exps: [],
    loans: []
  };
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultData();
    const parsed = JSON.parse(raw);
    return {
      salary: Number(parsed.salary) || 0,
      salDay: Math.min(28, Math.max(1, Number(parsed.salDay) || 5)),
      save: Number(parsed.save) || 0,
      aside: Number(parsed.aside) || 0,
      openingBal: Number(parsed.openingBal) || 0,
      salaryStatus: parsed.salaryStatus && typeof parsed.salaryStatus === 'object' ? parsed.salaryStatus : {},
      startMonth: parsed.startMonth || nextMonthKey(),
      emis: Array.isArray(parsed.emis) ? parsed.emis : [],
      bills: Array.isArray(parsed.bills) ? parsed.bills : [],
      exps: Array.isArray(parsed.exps) ? parsed.exps : [],
      loans: Array.isArray(parsed.loans) ? parsed.loans : []
    };
  } catch (err) {
    console.error('Failed to load gap-data:', err);
    return defaultData();
  }
}

function saveData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function loadTheme() {
  return localStorage.getItem(THEME_KEY) || 'light';
}

function saveTheme(theme) {
  localStorage.setItem(THEME_KEY, theme);
}

window.GapStorage = {
  STORAGE_KEY,
  defaultData,
  loadData,
  saveData,
  uid,
  loadTheme,
  saveTheme
};
