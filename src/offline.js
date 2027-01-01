// شغل بدون نت:
// 1) بنحفظ نسخة من البيانات على الجهاز (الأصناف، الزباين، المحل...) عشان التطبيق يفتح بدون نت.
// 2) أي بيعة أو مصروف أو دفعة بتنعمل بدون نت بتنحط بطابور على الجهاز، ولما يرجع النت بتنبعت لحالها بالترتيب.
// كل عملية إلها رقم خاص (client id) عشان لو انبعتت مرتين ما تنحسب مرتين.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

const P = 'daftari:';

export async function cacheGet(key, fallback = null) {
  try { const v = await AsyncStorage.getItem(P + key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
}
export async function cacheSet(key, value) {
  try { await AsyncStorage.setItem(P + key, JSON.stringify(value)); } catch (e) {}
}

export function uuid() {
  try { if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// غلطة من النت (مش من السيرفر)؟
export function isNetErr(e) {
  if (!e) return false;
  const m = String(e.message || e).toLowerCase();
  return /failed to fetch|network|load failed|fetch failed|timeout|aborted|offline/.test(m) || e.status === 0;
}

// ───── حالة النت
const listeners = new Set();
let online = Platform.OS !== 'web' || typeof navigator === 'undefined' ? true : navigator.onLine !== false;
function setOnline(v) {
  if (v === online) return;
  online = v;
  listeners.forEach((f) => f());
  if (v) flush();
}
export const isOnline = () => online;
export const markOffline = () => setOnline(false);
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('online', () => setOnline(true));
  window.addEventListener('offline', () => setOnline(false));
}
// نفحص إذا النت رجع: كل 20 ثانية، وبعد 3 ثواني من ما يروح
async function probe() {
  try {
    const { error } = await supabase.from('shops').select('id').limit(1);
    if (!error) setOnline(true); else if (isNetErr(error)) setOnline(false);
  } catch (e) { setOnline(false); }
  if (online && queue.length) flush();
}
let quick = null;
listeners.add(() => {
  if (online || quick) return;
  quick = setTimeout(() => { quick = null; probe(); }, 3000);
});
setInterval(() => { if (!online || queue.length) probe(); }, 20000);

// ───── الطابور
let queue = [];
let failed = [];
let syncing = false;
let loaded = false;
const ready = (async () => {
  queue = await cacheGet('queue', []);
  failed = await cacheGet('failed', []);
  loaded = true;
  listeners.forEach((f) => f());
})();
const save = async () => { await cacheSet('queue', queue); await cacheSet('failed', failed); listeners.forEach((f) => f()); };

export function useSync() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((x) => x + 1); listeners.add(f); return () => listeners.delete(f); }, []);
  return { online, syncing, queue, failed, loaded };
}
export const onSynced = (f) => { syncedHandlers.add(f); return () => syncedHandlers.delete(f); };
const syncedHandlers = new Set();

export async function enqueue(job) {
  await ready;
  queue.push({ ...job, qid: uuid(), queued_at: new Date().toISOString() });
  await save();
}

const saleFn = (a) => (a.p_split_method ? 'make_sale_split' : a.p_points ? 'make_sale_points' : 'make_sale');
async function runJob(j) {
  if (j.type === 'sale') {
    const { error } = await supabase.rpc(saleFn(j.args), j.args);
    return error;
  }
  if (j.type === 'insert') {
    const { error } = await supabase.from(j.table).insert(j.row);
    if (error && error.code === '23505') return null; // انبعتت قبل هيك
    return error;
  }
  return null;
}

export async function flush() {
  await ready;
  if (syncing || !queue.length) return;
  syncing = true; listeners.forEach((f) => f());
  let sent = 0;
  try {
    while (queue.length) {
      const j = queue[0];
      let error;
      try { error = await runJob(j); } catch (e) { error = e; }
      if (error && isNetErr(error)) { setOnline(false); break; }
      queue.shift();
      if (error) failed.push({ ...j, reason: error.message || 'غلط' });
      else sent += 1;
      await save();
    }
  } finally {
    syncing = false; listeners.forEach((f) => f());
  }
  if (sent) syncedHandlers.forEach((f) => f());
}
export async function dismissFailed() { failed = []; await save(); }

// بيعة: بنجرب نبعتها، ولو ما في نت بنحطها بالطابور
export async function sendSale(args, meta = {}) {
  const full = { ...args, p_client_id: args.p_client_id || uuid(), p_at: args.p_at || new Date().toISOString() };
  if (online) {
    try {
      const { data, error } = await supabase.rpc(saleFn(full), full);
      if (!error) return { id: data, offline: false };
      if (!isNetErr(error)) return { error };
      setOnline(false);
    } catch (e) { if (!isNetErr(e)) return { error: e }; setOnline(false); }
  }
  await enqueue({ type: 'sale', args: full, ...meta });
  return { offline: true, clientId: full.p_client_id };
}

// إضافة سطر (مصروف، دفعة، زبون...) بنفس الطريقة
export async function saveRow(table, row) {
  const full = { id: row.id || uuid(), ...row };
  if (online) {
    try {
      const { error } = await supabase.from(table).insert(full);
      if (!error || error.code === '23505') return { row: full, offline: false };
      if (!isNetErr(error)) return { error };
      setOnline(false);
    } catch (e) { if (!isNetErr(e)) return { error: e }; setOnline(false); }
  }
  await enqueue({ type: 'insert', table, row: full });
  return { row: full, offline: true };
}

// أول ما يفتح التطبيق لو في إشي بالطابور بنبعته
ready.then(() => { if (online) flush(); });
