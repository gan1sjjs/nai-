// ==UserScript==
// @name         拼车监控 · 手机版
// @namespace    https://github.com/gan1sjjs/nai-
// @version      1.0.0
// @description  每 60 秒查一次车头招募，有新拼车用浏览器通知提醒
// @match        https://nai.pkppkq.bond/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';
  const POLL = 60 * 1000;
  const API = '/api/discord/carpool/listings?role=driver&offset=0&limit=12';
  const KEY = 'carpool_monitor_seen_v1';

  let seen = new Set();
  try { seen = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch (e) {}
  let baseline = localStorage.getItem(KEY) !== null;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(Array.from(seen).slice(-800))); } catch (e) {}
  }

  function fmt(it) {
    const u = it.user || {};
    const name = u.displayName || u.username || u.globalName || '';
    const parts = ['新拼车：' + (it.title || '')];
    if (it.seats) parts.push(it.seats + '人车' + (it.openSeats != null ? '（空位' + it.openSeats + '）' : ''));
    if (it.price != null) parts.push(it.price + ' ' + (it.currency || '') + '/' + (it.period || ''));
    if (it.teamName) parts.push('车队：' + it.teamName);
    if (name) parts.push('车头：' + name);
    if (it.description) parts.push(String(it.description).trim().slice(0, 60));
    return parts.join(' | ');
  }

  function toast(text) {
    let box = document.getElementById('carpool-toast-box');
    if (!box) {
      box = document.createElement('div');
      box.id = 'carpool-toast-box';
      box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:70px;z-index:99999;display:flex;flex-direction:column;gap:8px;pointer-events:none';
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.textContent = text;
    el.style.cssText = 'background:rgba(20,20,20,.92);color:#fff;padding:10px 12px;border-radius:10px;font-size:13px;line-height:1.4;box-shadow:0 4px 16px rgba(0,0,0,.3)';
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, 15000);
  }

  function notify(text) {
    if (window.Notification && Notification.permission === 'granted') {
      try { new Notification('拼车监控', { body: text, tag: 'carpool-' + Date.now() }); } catch (e) {}
    }
    toast(text);
  }

  function addButton() {
    if (document.getElementById('carpool-notify-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'carpool-notify-btn';
    btn.textContent = '开启拼车通知';
    btn.style.cssText = 'position:fixed;right:12px;bottom:14px;z-index:99999;padding:8px 12px;border-radius:20px;border:0;background:#3b82f6;color:#fff;font-size:13px;box-shadow:0 2px 10px rgba(0,0,0,.3)';
    btn.onclick = async function () {
      if (!window.Notification) { alert('这个浏览器不支持通知'); return; }
      const p = await Notification.requestPermission();
      if (p === 'granted') {
        btn.textContent = '通知已开启';
        btn.style.background = '#16a34a';
        try { new Notification('拼车监控', { body: '通知已开启，有新拼车会在这里提醒' }); } catch (e) {}
      } else {
        btn.textContent = '通知被拒绝';
      }
    };
    document.body.appendChild(btn);
    if (window.Notification && Notification.permission === 'granted') {
      btn.textContent = '通知已开启';
      btn.style.background = '#16a34a';
    }
  }

  async function poll() {
    try {
      const r = await fetch(API, { credentials: 'include' });
      if (r.status !== 200) return;
      const data = await r.json();
      const items = data.items || [];
      if (!baseline) {
        items.forEach(function (x) { seen.add(String(x.id)); });
        baseline = true;
        save();
        return;
      }
      let changed = false;
      for (const x of items) {
        const id = String(x.id);
        if (!seen.has(id)) {
          seen.add(id);
          changed = true;
          notify(fmt(x));
        }
      }
      if (changed) save();
    } catch (e) {}
  }

  addButton();
  poll();
  setInterval(poll, POLL);
})();
