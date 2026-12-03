'use strict';

const TZ = 'Asia/Taipei';
const STORAGE_KEY = 'jizhang.v2';
const DEFAULT_CATEGORIES = ['餐飲', '交通', '生活', '收入', '其他'];

const $ = (id) => document.getElementById(id);

const ui = {
  list: $('list'),
  sumIncome: $('sum-income'),
  sumExpense: $('sum-expense'),
  sumBalance: $('sum-balance'),
  sheetEntry: $('sheet-entry'),
  sheetSettings: $('sheet-settings'),
  sheetConfirm: $('sheet-confirm'),
  form: $('form-entry'),
  title: $('entry-title'),
  typeExpense: $('type-expense'),
  typeIncome: $('type-income'),
  amount: $('f-amount'),
  category: $('f-category'),
  note: $('f-note'),
  date: $('f-date'),
  error: $('form-error'),
  btnSave: $('btn-save'),
  btnCancel: $('btn-cancel'),
  btnDelete: $('btn-delete'),
  catList: $('cat-list'),
  catForm: $('form-category'),
  newCat: $('f-new-cat'),
  catError: $('cat-error'),
  scanHint: $('scan-hint'),
  scanBusy: $('scan-busy'),
  invoiceInput: $('f-invoice'),
};

let state = loadState();
let entryType = 'expense';
let editingId = null;
let pendingDeleteId = null;

function taipeiDateISO(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function currentMonthKey() {
  return taipeiDateISO().slice(0, 7);
}

function formatListDate(iso) {
  const [y, m, d] = iso.split('-');
  const thisYear = taipeiDateISO().slice(0, 4);
  if (y === thisYear) return `${Number(m)}/${Number(d)}`;
  return `${y}/${Number(m)}/${Number(d)}`;
}

function formatMoney(amount) {
  const n = Number(amount) || 0;
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString('zh-TW', {
    minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return '$' + formatted;
}

function parseAmount(str) {
  const t = String(str).trim().replace(/,/g, '').replace(/＄/g, '').replace(/^\$/, '');
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

function loadState() {
  const fallback = { entries: [], categories: DEFAULT_CATEGORIES.slice() };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const data = JSON.parse(raw);
    const entries = Array.isArray(data.entries) ? data.entries : [];
    const custom = Array.isArray(data.categories) ? data.categories : [];
    const categories = DEFAULT_CATEGORIES.slice();
    for (const c of custom) {
      const name = String(c || '').trim();
      if (name && !categories.includes(name)) categories.push(name);
    }
    return { entries, categories };
  } catch {
    return fallback;
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function monthTotals(entries, monthKey) {
  let income = 0;
  let expense = 0;
  for (const e of entries) {
    if (String(e.date).slice(0, 7) !== monthKey) continue;
    const cents = Math.round(Number(e.amount) * 100);
    if (!Number.isFinite(cents)) continue;
    if (e.type === 'income') income += cents;
    else expense += cents;
  }
  return {
    income: income / 100,
    expense: expense / 100,
    balance: (income - expense) / 100,
  };
}

function sortedEntries() {
  return state.entries.slice().sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

function renderList() {
  const entries = sortedEntries();
  if (entries.length === 0) {
    ui.list.innerHTML = '<p class="empty">還沒有紀錄</p>';
    return;
  }
  ui.list.innerHTML = entries
    .map((e) => {
      const sign = e.type === 'income' ? '+' : '−';
      const note = e.note
        ? `<div class="row-note">${escapeHtml(e.note)}</div>`
        : '';
      return `<button type="button" class="row ${e.type}" data-id="${escapeHtml(e.id)}">
        <div class="row-top">
          <span class="row-date">${escapeHtml(formatListDate(e.date))}</span>
          <span class="row-cat">${escapeHtml(e.category)}</span>
          <span class="row-amt ${e.type}">${sign}${formatMoney(e.amount)}</span>
        </div>
        ${note}
      </button>`;
    })
    .join('');
}

function renderSummary() {
  const t = monthTotals(state.entries, currentMonthKey());
  ui.sumIncome.textContent = formatMoney(t.income);
  ui.sumExpense.textContent = formatMoney(t.expense);
  ui.sumBalance.textContent = formatMoney(t.balance);
  ui.sumBalance.classList.remove('pos', 'neg');
  if (t.balance > 0) ui.sumBalance.classList.add('pos');
  if (t.balance < 0) ui.sumBalance.classList.add('neg');
}

function renderCategorySelect(selected) {
  const value = selected || ui.category.value;
  ui.category.innerHTML = state.categories
    .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
    .join('');
  if (value && state.categories.includes(value)) ui.category.value = value;
}

function renderCategoryList() {
  ui.catList.innerHTML = state.categories
    .map((c) => {
      const isDefault = DEFAULT_CATEGORIES.includes(c);
      const tag = isDefault ? '<span class="tag">預設</span>' : '';
      const del = isDefault
        ? ''
        : `<button type="button" class="btn-mini" data-remove-cat="${escapeHtml(c)}">刪除</button>`;
      return `<li><span>${escapeHtml(c)}${tag}</span>${del}</li>`;
    })
    .join('');
}

function render() {
  renderCategorySelect();
  renderList();
  renderSummary();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setEntryType(type) {
  entryType = type === 'income' ? 'income' : 'expense';
  ui.typeExpense.setAttribute('aria-pressed', String(entryType === 'expense'));
  ui.typeIncome.setAttribute('aria-pressed', String(entryType === 'income'));
}

function showError(el, msg) {
  if (!msg) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.hidden = false;
  el.textContent = msg;
}

function openSheet(el) {
  el.hidden = false;
}

function closeSheet(el) {
  el.hidden = true;
}

function openNewEntry() {
  editingId = null;
  ui.title.textContent = '記一筆';
  ui.btnDelete.hidden = true;
  setEntryType('expense');
  ui.amount.value = '';
  renderCategorySelect('餐飲');
  ui.note.value = '';
  ui.date.value = taipeiDateISO();
  showError(ui.error, '');
  showScanHint('');
  openSheet(ui.sheetEntry);
  setTimeout(() => ui.amount.focus(), 50);
}

function openEditEntry(id) {
  const entry = state.entries.find((e) => e.id === id);
  if (!entry) return;
  editingId = id;
  ui.title.textContent = '修改紀錄';
  ui.btnDelete.hidden = false;
  setEntryType(entry.type);
  ui.amount.value = String(entry.amount);
  renderCategorySelect(entry.category);
  ui.note.value = entry.note || '';
  ui.date.value = entry.date;
  showError(ui.error, '');
  showScanHint('');
  openSheet(ui.sheetEntry);
}

function closeEntry() {
  closeSheet(ui.sheetEntry);
  editingId = null;
  showScanHint('');
}

function showScanHint(msg) {
  if (!msg) {
    ui.scanHint.hidden = true;
    ui.scanHint.textContent = '';
    return;
  }
  ui.scanHint.hidden = false;
  ui.scanHint.textContent = msg;
}

function openInvoiceEntry(parsed) {
  editingId = null;
  ui.title.textContent = '記一筆';
  ui.btnDelete.hidden = true;
  setEntryType('expense');
  ui.amount.value = parsed && parsed.amount != null ? String(parsed.amount) : '';
  renderCategorySelect('其他');
  ui.note.value = '';
  ui.date.value = parsed && parsed.date ? parsed.date : '';
  showError(ui.error, '');
  showScanHint(parsed && parsed.hint ? parsed.hint : '');
  openSheet(ui.sheetEntry);
  if (!ui.amount.value) setTimeout(() => ui.amount.focus(), 50);
}

async function onInvoicePicked(ev) {
  const file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  ui.scanBusy.hidden = false;
  try {
    const parsed = await InvoiceQR.decodeFile(file);
    if (parsed) {
      openInvoiceEntry(parsed);
    } else {
      openInvoiceEntry({
        hint: '沒有讀到發票上的 QR Code，請自行填寫金額和日期。',
      });
    }
  } catch {
    openInvoiceEntry({
      hint: '沒有讀到發票上的 QR Code，請自行填寫金額和日期。',
    });
  } finally {
    ui.scanBusy.hidden = true;
  }
}

function saveEntry(ev) {
  ev.preventDefault();
  const amount = parseAmount(ui.amount.value);
  if (amount == null) {
    showError(ui.error, '請輸入大於 0 的金額。');
    ui.amount.focus();
    return;
  }
  const date = ui.date.value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    showError(ui.error, '請選擇日期。');
    ui.date.focus();
    return;
  }
  const category = (ui.category.value || '').trim() || '其他';
  const note = ui.note.value.trim();
  if (editingId) {
    const entry = state.entries.find((e) => e.id === editingId);
    if (entry) {
      entry.type = entryType;
      entry.amount = amount;
      entry.category = category;
      entry.note = note;
      entry.date = date;
    }
  } else {
    state.entries.push({
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random(),
      type: entryType,
      amount,
      category,
      note,
      date,
      createdAt: Date.now(),
    });
  }
  saveState();
  render();
  closeEntry();
}

function requestDelete() {
  if (!editingId) return;
  pendingDeleteId = editingId;
  openSheet(ui.sheetConfirm);
}

function confirmDelete() {
  if (!pendingDeleteId) return;
  state.entries = state.entries.filter((e) => e.id !== pendingDeleteId);
  saveState();
  pendingDeleteId = null;
  closeSheet(ui.sheetConfirm);
  closeEntry();
  render();
}

function openSettings() {
  showError(ui.catError, '');
  ui.newCat.value = '';
  renderCategoryList();
  openSheet(ui.sheetSettings);
}

function addCategory(ev) {
  ev.preventDefault();
  const name = ui.newCat.value.trim();
  if (!name) {
    showError(ui.catError, '請輸入分類名稱。');
    ui.newCat.focus();
    return;
  }
  if (state.categories.includes(name)) {
    showError(ui.catError, '這個分類已經有了。');
    return;
  }
  state.categories.push(name);
  saveState();
  ui.newCat.value = '';
  showError(ui.catError, '');
  renderCategoryList();
  renderCategorySelect(name);
}

function removeCategory(name) {
  if (DEFAULT_CATEGORIES.includes(name)) return;
  state.categories = state.categories.filter((c) => c !== name);
  saveState();
  renderCategoryList();
  renderCategorySelect();
}

ui.list.addEventListener('click', (ev) => {
  const row = ev.target.closest('.row');
  if (!row) return;
  openEditEntry(row.dataset.id);
});

$('btn-add').addEventListener('click', openNewEntry);
$('btn-scan').addEventListener('click', () => {
  ui.invoiceInput.value = '';
  ui.invoiceInput.click();
});
ui.invoiceInput.addEventListener('change', onInvoicePicked);
$('btn-settings').addEventListener('click', openSettings);
$('btn-settings-close').addEventListener('click', () => closeSheet(ui.sheetSettings));
ui.form.addEventListener('submit', saveEntry);
ui.btnCancel.addEventListener('click', closeEntry);
ui.btnDelete.addEventListener('click', requestDelete);
ui.catForm.addEventListener('submit', addCategory);
ui.typeExpense.addEventListener('click', () => setEntryType('expense'));
ui.typeIncome.addEventListener('click', () => setEntryType('income'));
$('btn-confirm-delete').addEventListener('click', confirmDelete);
$('btn-confirm-cancel').addEventListener('click', () => {
  pendingDeleteId = null;
  closeSheet(ui.sheetConfirm);
});

document.addEventListener('click', (ev) => {
  const close = ev.target.dataset && ev.target.dataset.close;
  if (close === 'entry') closeEntry();
  if (close === 'settings') closeSheet(ui.sheetSettings);
  if (close === 'confirm') {
    pendingDeleteId = null;
    closeSheet(ui.sheetConfirm);
  }
  const remove = ev.target.dataset && ev.target.dataset.removeCat;
  if (remove) removeCategory(remove);
});

document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (!ui.sheetConfirm.hidden) {
    pendingDeleteId = null;
    closeSheet(ui.sheetConfirm);
    return;
  }
  if (!ui.sheetEntry.hidden) closeEntry();
  if (!ui.sheetSettings.hidden) closeSheet(ui.sheetSettings);
});

render();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
