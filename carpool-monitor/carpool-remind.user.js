// ==UserScript==
// @name         拼车监控 · 手机版
// @namespace    https://github.com/gan1sjjs/nai-
// @version      1.3.0
// @description  在拼车页面里每 60 秒查一次车头招募，有新拼车就系统通知 + 推送（微信/ntfy/飞书等）+ 响铃 + 振动
// @match        https://nai.pkppkq.bond/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @connect      ntfy.sh
// @connect      open.feishu.cn
// @connect      open.larksuite.com
// @connect      oapi.dingtalk.com
// @connect      qyapi.weixin.qq.com
// @connect      *
// @downloadURL  https://raw.githubusercontent.com/gan1sjjs/nai-/main/carpool-monitor/carpool-remind.user.js
// @updateURL    https://raw.githubusercontent.com/gan1sjjs/nai-/main/carpool-monitor/carpool-remind.user.js
// ==/UserScript==

(function () {
  'use strict';
  if (window.top !== window.self) return;

  var API = '/api/discord/carpool/listings?role=driver&offset=0&limit=12';
  var INTERVAL = 60000;
  var SEEN_KEY = 'carpool_monitor_seen_v1';
  var PUSH_KEY = 'carpool_push_url';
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
      var Ctx = window.AudioContext || window.webkitAudioContext;
      var ac = new Ctx();
      var o = ac.createOscillator();
      var g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = 880;
      g.gain.value = 0.2;
      o.connect(g);
      g.connect(ac.destination);
      o.start();
      setTimeout(function () { try { o.stop(); ac.close(); } catch (e) {} }, 700);
    } catch (e) {}
  }

  function httpPost(url, body, headers) {
    return new Promise(function (resolve) {
      if (typeof GM_xmlhttpRequest === 'function') {
        try {
          GM_xmlhttpRequest({
            method: 'POST',
            url: url,
            headers: headers || {},
            data: body,
            timeout: 15000,
            onload: function (r) { resolve(r.status || 0); },
            onerror: function () { resolve(0); },
            ontimeout: function () { resolve(0); }
          });
          return;
        } catch (e) {}
      }
      try {
        fetch(url, { method: 'POST', headers: headers || {}, body: body })
          .then(function (r) { resolve(r.status); })
          .catch(function () { resolve(0); });
      } catch (e) { resolve(0); }
    });
  }

  function push(text) {
    var url = '';
    try { url = (localStorage.getItem(PUSH_KEY) || '').trim(); } catch (e) {}
    if (!url) return Promise.resolve(0);
    if (/pushplus\.plus/i.test(url) || /^[0-9a-f]{32}$/i.test(url)) {
      var tok = url;
      var m = url.match(/[?&]token=([^&]+)/);
      if (m) tok = m[1];
      return httpPost('https://www.pushplus.plus/send', JSON.stringify({ token: tok, title: '拼车新单', content: text, template: 'txt' }), { 'Content-Type': 'application/json' });
    }
    if (/feishu|larksuite/i.test(url)) {
      return httpPost(url, JSON.stringify({ msg_type: 'text', content: { text: text } }), { 'Content-Type': 'application/json' });
    }
    if (/dingtalk/i.test(url)) {
      return httpPost(url, JSON.stringify({ msgtype: 'text', text: { content: text } }), { 'Content-Type': 'application/json' });
    }
    if (/qyapi\.weixin|wecom/i.test(url)) {
      return httpPost(url, JSON.stringify({ msgtype: 'text', text: { content: text } }), { 'Content-Type': 'application/json' });
    }
    if (/ntfy/i.test(url)) {
      return httpPost(url, text, { 'Priority': '5', 'Tags': 'rotating_light' });
    }
    return httpPost(url, text, { 'Content-Type': 'text/plain;charset=utf-8' });
  }

  function notify(id, text) {
    if (window.Notification && Notification.permission === 'granted') {
      try { new Notification('拼车监控', { body: text, tag: 'carpool-' + id, requireInteraction: true }); } catch (e) {}
    }
    toast(text);
    try { navigator.vibrate([300, 120, 300]); } catch (e) {}
    beep();
    push(text);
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

  function setBtn(btn, on) {
    btn.textContent = on ? '通知已开启' : '开启拼车通知';
    btn.style.background = on ? '#16a34a' : '#3b82f6';
  }

  function addButtons() {
    if (document.getElementById('carpool-notify-btn')) return;

    var wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;right:12px;bottom:14px;z-index:99999;display:flex;gap:8px;align-items:center';

    var btn = document.createElement('button');
    btn.id = 'carpool-notify-btn';
    btn.style.cssText = 'padding:8px 12px;border-radius:20px;border:0;background:#3b82f6;color:#fff;font-size:13px;box-shadow:0 2px 10px rgba(0,0,0,.3)';
    setBtn(btn, window.Notification && Notification.permission === 'granted');
    btn.onclick = function () {
      if (!window.Notification) { alert('这个浏览器不支持通知，用旁边的推送设置'); return; }
      if (Notification.permission === 'granted') { toast('通知已开启'); return; }
      Notification.requestPermission().then(function (p) {
        if (p === 'granted') {
          setBtn(btn, true);
          try { new Notification('拼车监控', { body: '通知已开启，有新拼车会在这里提醒' }); } catch (e) {}
          if (/Android/i.test(navigator.userAgent)) toast('安卓浏览器弹不出系统通知的话，点「推送设置」填 ntfy 或飞书机器人地址');
        } else {
          btn.textContent = '通知被拒绝';
        }
      });
    };

    var btn2 = document.createElement('button');
    btn2.id = 'carpool-push-btn';
    btn2.textContent = localStorage.getItem(PUSH_KEY) ? '推送已设置' : '推送设置';
    btn2.style.cssText = 'padding:8px 12px;border-radius:20px;border:0;background:#6b7280;color:#fff;font-size:13px;box-shadow:0 2px 10px rgba(0,0,0,.3)';
    btn2.onclick = function () {
      var cur = localStorage.getItem(PUSH_KEY) || '';
      var v = window.prompt('粘贴推送地址/令牌：PushPlus token（微信推送）｜ntfy 主题链接｜飞书 / 钉钉 / 企业微信群机器人 webhook；留空保存＝关闭推送', cur);
      if (v === null) return;
      v = v.trim();
      if (v) {
        localStorage.setItem(PUSH_KEY, v);
        btn2.textContent = '推送已设置';
        push('拼车监控测试：推送渠道已连通').then(function (st) {
          toast(st >= 200 && st < 400 ? '测试推送已发送（' + st + '）' : '测试推送失败（' + st + '），检查地址或浏览器网络');
        });
      } else {
        localStorage.removeItem(PUSH_KEY);
        btn2.textContent = '推送设置';
        toast('已关闭推送');
      }
    };

    wrap.appendChild(btn);
    wrap.appendChild(btn2);
    document.body.appendChild(wrap);
  }

  addButtons();
  poll();
  setInterval(poll, INTERVAL);
})();
