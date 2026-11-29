import { useEffect, useState } from 'preact/hooks';
import { DEFAULT_TEMPLATES, DEFAULT_TERMS } from './constants.js';

// The whole shop lives in one object, persisted to IndexedDB (with localStorage
// and memory fallbacks). Screens read `db` directly and call `commit()` after
// changing it; subscribers re-render.

const DB_NAME = 'siyana-pro';
const STORE = 'kv';
const KEY = 'shop';
export const SCHEMA = 1;

export function defaultSettings() {
  return {
    shopName: '',
    ownerName: '',
    phone: '',
    address: '',
    currency: '$',
    decimals: 2,
    countryCode: '963',
    paper: '80',
    terms: DEFAULT_TERMS,
    receiptFooter: 'شكراً لثقتكم',
    defaultWarrantyDays: 30,
    technicians: ['الفني الرئيسي'],
    templates: { ...DEFAULT_TEMPLATES },
    theme: 'system',
    pin: '',
    lastBackupAt: null,
  };
}

export function emptyDb() {
  return {
    schema: SCHEMA,
    onboarded: false,
    demo: false,
    settings: defaultSettings(),
    counters: { repair: 1001, invoice: 1 },
    customers: [],
    repairs: [],
    products: [],
    sales: [],
    debts: [],
    expenses: [],
  };
}

export let db = emptyDb();

const listeners = new Set();
let version = 0;

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useDb() {
  const [, set] = useState(0);
  useEffect(() => subscribe(() => set((v) => v + 1)), []);
  return db;
}

let saveTimer = null;
export function commit() {
  version++;
  listeners.forEach((fn) => fn(version));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 250);
}

export function replaceDb(next) {
  db = migrate(next);
  commit();
}

function migrate(data) {
  const base = emptyDb();
  const out = { ...base, ...data };
  out.settings = { ...base.settings, ...(data.settings || {}) };
  out.settings.templates = { ...DEFAULT_TEMPLATES, ...(data.settings?.templates || {}) };
  out.counters = { ...base.counters, ...(data.counters || {}) };
  for (const k of ['customers', 'repairs', 'products', 'sales', 'debts', 'expenses']) {
    if (!Array.isArray(out[k])) out[k] = [];
  }
  out.schema = SCHEMA;
  return out;
}

// ---------- persistence ----------

let idb = null;
let storageMode = 'memory';

function openIdb() {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (e) {
      reject(e);
    }
  });
}

function idbGet(key) {
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(STORE, 'readonly');
    const r = tx.objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function idbSet(key, value) {
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function load() {
  let data = null;
  try {
    idb = await openIdb();
    data = await idbGet(KEY);
    storageMode = 'indexeddb';
  } catch {
    idb = null;
    try {
      const raw = localStorage.getItem(DB_NAME);
      data = raw ? JSON.parse(raw) : null;
      storageMode = 'local';
    } catch {
      storageMode = 'memory';
    }
  }
  db = migrate(data || emptyDb());
  try {
    navigator.storage?.persist?.();
  } catch {}
  commit();
  return db;
}

export function getStorageMode() {
  return storageMode;
}

async function save() {
  const snapshot = JSON.parse(JSON.stringify(db));
  try {
    if (idb) return await idbSet(KEY, snapshot);
    if (storageMode === 'local') localStorage.setItem(DB_NAME, JSON.stringify(snapshot));
  } catch (e) {
    console.warn('save failed', e);
  }
}

export function flush() {
  clearTimeout(saveTimer);
  return save();
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flush());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
}

// ---------- ids & lookups ----------

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export const byId = (list, id) => list.find((x) => x.id === id);
export const customerById = (id) => byId(db.customers, id);
export const productById = (id) => byId(db.products, id);
export const repairById = (id) => byId(db.repairs, id);
export const saleById = (id) => byId(db.sales, id);
export const debtById = (id) => byId(db.debts, id);
