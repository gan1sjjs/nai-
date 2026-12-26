// ==UserScript==
// @name         拼车监控 · 手机版
// @namespace    https://github.com/gan1sjjs/nai-
// @version      1.1.1
// @description  在拼车页面里每 60 秒查一次车头招募，有新拼车就系统通知 + 响铃 + 振动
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
    el.style.cssText = 'background:rgba(20,20,20,.92);color:#fff;padding:10px 12px;border-radius:10px;font-size:13px;line-height:1.4;box-shadow:0 4px 16px rgba(0,0,0,.3)';
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, 15000);
  }

  function beep() {
    try {
      var ac = new (window.AudioContext || window.webkitAudioContext)();
      var o = ac.createOscillator();
      var g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = 880;
      g.gain.value = 0.15;
      o.connect(g);
      g.connect(ac.destination);
      o.start();
      setTimeout(function () { try { o.stop(); ac.close(); } catch (e) {} }, 700);
    } catch (e) {}
  }

  function notify(id, text) {
    if (window.Notification && Notification.permission === 'granted') {
      try { new Notification('拼车监控', { body: text, tag: 'carpool-' + id, requireInteraction: true }); } catch (e) {}
    }
    toast(text);
    try { navigator.vibrate([300, 120, 300]); } catch (e) {}
    beep();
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
    btn.textContent = '开启拼车通知';
    btn.style.cssText = 'position:fixed;right:12px;bottom:14px;z-index:99999;padding:8px 12px;border-radius:20px;border:0;background:#3b82f6;color:#fff;font-size:13px;box-shadow:0 2px 10px rgba(0,0,0,.3)';
    btn.onclick = function () {
      if (!window.Notification) { alert('这个浏览器不支持通知'); return; }
      var done = function (p) {
        if (p === 'granted') {
          btn.textContent = '通知已开启';
          btn.style.background = '#16a34a';
          try { new Notification('拼车监控', { body: '通知已开启，有新拼车会在这里提醒' }); } catch (e) {}
        } else {
          btn.textContent = '通知被拒绝';
        }
      };
      if (Notification.permission === 'default') {
        Notification.requestPermission().then(done);
      } else {
        done(Notification.permission);
      }
    };
    document.body.appendChild(btn);
    if (window.Notification && Notification.permission === 'granted') {
      btn.textContent = '通知已开启';
      btn.style.background = '#16a34a';
    }
  }

  addButton();
  poll();
  setInterval(poll, INTERVAL);
})();
