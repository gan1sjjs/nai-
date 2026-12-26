// ==UserScript==
// @name         拼车监控 · 手机版
// @namespace    https://github.com/gan1sjjs/nai-
// @version      1.9.0
// @description  每 60 秒查一次车头招募，有新拼车就震动提醒（无声、不亮屏）
// @match        https://nai.pkppkq.bond/*
// @run-at       document-idle
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/gan1sjjs/nai-/main/carpool-monitor/carpool-remind.user.js
// @updateURL    https://raw.githubusercontent.com/gan1sjjs/nai-/main/carpool-monitor/carpool-remind.user.js
// ==/UserScript==

(function () {
  'use strict';
  if (window.top !== window.self) return;

  var API = '/api/discord/carpool/listings?role=driver&offset=0&limit=12';
  var INTERVAL = 60000;
  var SEEN_KEY = 'carpool_monitor_seen_v1';
  var MAX_SEEN = 800;

  var seen = [];
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); } catch (e) { seen = []; }
  if (!Array.isArray(seen)) seen = [];
  var baselineDone = seen.length > 0;

  function save() {
    if (seen.length > MAX_SEEN) seen = seen.slice(-MAX_SEEN);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {}
  }

  function fmt(it) {
    var u = it.user || {};
    var name = u.displayName || u.username || u.globalName || '';
    var parts = ['新拼车：' + (it.title || '')];
    if (it.seats) parts.push(it.seats + '人车' + (it.openSeats != null ? '（空位' + it.openSeats + '）' : ''));
    if (it.price != null) parts.push(it.price + ' ' + (it.currency || '') + '/' + (it.period || ''));
    if (it.teamName) parts.push('车队：' + it.teamName);
    if (name) parts.push('车头：' + name);
    var d = String(it.description || '').trim().replace(/\n/g, ' ');
    if (d) parts.push(d.slice(0, 60));
    return parts.join(' | ');
  }

  function toast(text) {
    var box = document.getElementById('carpool-toast-box');
    if (!box) {
      box = document.createElement('div');
      box.id = 'carpool-toast-box';
      box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:70px;z-index:99999;display:flex;flex-direction:column;gap:8px;pointer-events:none';
      document.body.appendChild(box);
    }
    var el = document.createElement('div');
    el.textContent = text;
    el.style.cssText = 'background:rgba(200,30,30,.95);color:#fff;padding:12px 14px;border-radius:10px;font-size:14px;line-height:1.4;box-shadow:0 4px 16px rgba(0,0,0,.4)';
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, 30000);
  }

  function vibrateAlert() {
    try { navigator.vibrate([600, 200, 600, 200, 600]); } catch (e) {}
  }

  function notify(id, text) {
    vibrateAlert();
    toast(text);
  }

  function poll() {
    fetch(API, { credentials: 'include', cache: 'no-store' }).then(function (r) {
      if (r.status !== 200) return null;
      return r.json();
    }).then(function (data) {
      if (!data) return;
      var items = data.items || [];
      if (!baselineDone) {
        items.forEach(function (x) { seen.push(String(x.id)); });
        baselineDone = true;
        save();
        if (items.length) toast('已记录现有 ' + items.length + ' 条拼车为基线，之后有新单才会提醒');
        return;
      }
      var changed = false;
      items.forEach(function (x) {
        var id = String(x.id);
        if (seen.indexOf(id) === -1) {
          seen.push(id);
          changed = true;
          notify(id, fmt(x));
        }
      });
      if (changed) save();
    }).catch(function () {});
  }

  function addButton() {
    if (document.getElementById('carpool-notify-btn')) return;
    var btn = document.createElement('button');
    btn.id = 'carpool-notify-btn';
    btn.style.cssText = 'position:fixed;right:12px;bottom:14px;z-index:99999;padding:10px 14px;border-radius:20px;border:0;background:#3b82f6;color:#fff;font-size:13px;box-shadow:0 2px 10px rgba(0,0,0,.3)';
    btn.textContent = '开启拼车提醒';
    btn.onclick = function () {
      btn.textContent = '提醒已开启';
      btn.style.background = '#16a34a';
      try { navigator.vibrate([200]); } catch (e) {}
      toast('提醒已开启：有新拼车会震动');
    };
    document.body.appendChild(btn);
  }

  addButton();
  poll();
  setInterval(poll, INTERVAL);
})();
