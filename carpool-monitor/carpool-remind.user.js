// ==UserScript==
// @name         拼车监控 · 手机版
// @namespace    https://github.com/gan1sjjs/nai-
// @version      1.7.0
// @description  在拼车页面里每 60 秒查一次车头招募，有新拼车就推送（微信/飞书/钉钉等）+ 响铃 + 振动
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

  var audioCtx = null;
  function unlockAudio() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) {}
  }

  function alarm() {
    unlockAudio();
    if (!audioCtx) return;
    try {
      var now = audioCtx.currentTime;
      for (var i = 0; i < 4; i++) {
        var o = audioCtx.createOscillator();
        var g = audioCtx.createGain();
        o.type = 'square';
        o.frequency.value = 980;
        g.gain.setValueAtTime(0, now + i * 0.6);
        g.gain.linearRampToValueAtTime(0.5, now + i * 0.6 + 0.02);
        g.gain.linearRampToValueAtTime(0, now + i * 0.6 + 0.35);
        o.connect(g);
        g.connect(audioCtx.destination);
        o.start(now + i * 0.6);
        o.stop(now + i * 0.6 + 0.4);
      }
    } catch (e) {}
  }

  var wakeLock = null;
  function acquireWakeLock() {
    try {
      if (navigator.wakeLock && (!wakeLock || wakeLock.released)) {
        navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }).catch(function () {});
      }
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) acquireWakeLock();
  });

  function httpPost(url, body, headers) {
    return new Promise(function (resolve) {
      function done(st, txt) { resolve({ status: st || 0, text: txt || '' }); }
      if (typeof GM_xmlhttpRequest === 'function') {
        try {
          GM_xmlhttpRequest({
            method: 'POST',
            url: url,
            headers: headers || {},
            data: body,
            timeout: 15000,
            onload: function (r) { done(r.status, r.responseText); },
            onerror: function () { done(0, ''); },
            ontimeout: function () { done(0, ''); }
          });
          return;
        } catch (e) {}
      }
      try {
        fetch(url, { method: 'POST', headers: headers || {}, body: body })
          .then(function (r) { return r.text().then(function (t) { done(r.status, t); }); })
          .catch(function () { done(0, ''); });
      } catch (e) { done(0, ''); }
    });
  }

  function plainFetch(url, body, headers) {
    try {
      return fetch(url, { method: 'POST', headers: headers || {}, body: body })
        .then(function (r) { return r.text().then(function (t) { return { status: r.status, text: t }; }); })
        .catch(function () { return { status: 0, text: '' }; });
    } catch (e) { return Promise.resolve({ status: 0, text: '' }); }
  }

  function push(text) {
    var url = '';
    try { url = (localStorage.getItem(PUSH_KEY) || '').trim(); } catch (e) {}
    if (!url) return Promise.resolve({ ok: false, msg: '还没设置推送地址' });

    // PushPlus：微信推送。用 GET 传参（简单请求，不触发预检），失败再落 GM 请求兜底
    if (/pushplus\.plus/i.test(url) || /^[0-9a-f]{32}$/i.test(url)) {
      var tok = url;
      var m = url.match(/[?&]token=([^&]+)/);
      if (m) tok = m[1];
      var q = 'https://www.pushplus.plus/send?token=' + encodeURIComponent(tok) +
        '&title=' + encodeURIComponent('拼车新单') +
        '&content=' + encodeURIComponent(text) + '&template=txt';
      var ppGet = function () {
        return fetch(q, { method: 'GET', cache: 'no-store' }).then(function (r) {
          return r.text().then(function (t) { return { status: r.status, text: t }; });
        }).catch(function () {
          return new Promise(function (resolve) {
            if (typeof GM_xmlhttpRequest === 'function') {
              GM_xmlhttpRequest({
                method: 'GET', url: q, timeout: 15000,
                onload: function (r) { resolve({ status: r.status, text: r.responseText }); },
                onerror: function () { resolve({ status: 0, text: '' }); },
                ontimeout: function () { resolve({ status: 0, text: '' }); }
              });
            } else { resolve({ status: 0, text: '' }); }
          });
        });
      };
      return ppGet().then(function (r) {
        var j = null;
        try { j = JSON.parse(r.text); } catch (e) {}
        if (j && j.code === 200) return { ok: true, msg: '微信推送已发送' };
        if (j) return { ok: false, msg: 'PushPlus 返回：' + (j.code || '') + ' ' + (j.msg || '') };
        return { ok: false, msg: 'PushPlus 请求失败（HTTP ' + r.status + '）' };
      });
    }

    // 飞书群机器人：站点允许跨域，直接 fetch 即可（失败再走 GM 兜底）
    if (/feishu|larksuite/i.test(url)) {
      var fsData = JSON.stringify({ msg_type: 'text', content: { text: text } });
      return plainFetch(url, fsData, { 'Content-Type': 'application/json' }).then(function (r) {
        if (r.status === 0) return httpPost(url, fsData, { 'Content-Type': 'application/json' });
        return r;
      }).then(function (r) {
        var j = null;
        try { j = JSON.parse(r.text); } catch (e) {}
        if (j && (j.code === 0 || j.StatusCode === 0)) return { ok: true, msg: '飞书推送已发送' };
        if (j) return { ok: false, msg: '飞书返回：' + (j.code != null ? j.code : j.StatusCode) + ' ' + (j.msg || j.StatusMessage || '') };
        return { ok: false, msg: '飞书请求失败（HTTP ' + r.status + '）' };
      });
    }

    // WxPusher：微信推送（免费）。格式 wxpusher|appToken|UID
    if (/^wxpusher|wxpusher\.zjiecode\.com/i.test(url)) {
      var rest = url.replace(/^wxpusher[\s:|：]*/i, '');
      var parts = rest.split(/[|,\s]+/).filter(Boolean);
      var appToken = parts[0] || '';
      var uid = parts[1] || '';
      return plainFetch('https://wxpusher.zjiecode.com/api/send/message', JSON.stringify({
        appToken: appToken, content: text, summary: '拼车新单', contentType: 1, uids: [uid]
      }), { 'Content-Type': 'application/json' }).then(function (r) {
        var j = null;
        try { j = JSON.parse(r.text); } catch (e) {}
        if (j && j.code === 1000) return { ok: true, msg: 'WxPusher 微信推送已发送' };
        if (j) return { ok: false, msg: 'WxPusher 返回：' + (j.code || '') + ' ' + (j.msg || '') };
        return { ok: false, msg: 'WxPusher 请求失败（HTTP ' + r.status + '）' };
      });
    }

    var h = { 'Content-Type': 'application/json' };
    var data;
    if (/dingtalk/i.test(url)) {
      data = JSON.stringify({ msgtype: 'text', text: { content: text } });
    } else if (/qyapi\.weixin|wecom/i.test(url)) {
      data = JSON.stringify({ msgtype: 'text', text: { content: text } });
    } else if (/ntfy/i.test(url)) {
      data = text;
      h = { 'Priority': '5', 'Tags': 'rotating_light' };
    } else {
      data = text;
      h = { 'Content-Type': 'text/plain;charset=utf-8' };
    }
    return httpPost(url, data, h).then(function (r) {
      if (r.status >= 200 && r.status < 400) {
        var j = null;
        try { j = JSON.parse(r.text); } catch (e) {}
        if (j && j.errcode && j.errcode !== 0) return { ok: false, msg: '推送返回错误：' + j.errcode + ' ' + (j.errmsg || '') };
        if (j && j.code && j.code !== 200 && j.code !== 0) return { ok: false, msg: '推送返回错误：' + j.code + ' ' + (j.msg || j.message || '') };
        return { ok: true, msg: '测试推送已发送（HTTP ' + r.status + '）' };
      }
      return { ok: false, msg: '推送失败：HTTP ' + r.status + '（网络不通或被拦截）' };
    });
  }

  function notify(id, text) {
    if (window.Notification && Notification.permission === 'granted') {
      try { new Notification('拼车监控', { body: text, tag: 'carpool-' + id, requireInteraction: true }); } catch (e) {}
    }
    toast(text);
    try { navigator.vibrate([500, 200, 500, 200, 500]); } catch (e) {}
    alarm();
    push(text).then(function (r) {
      if (!r.ok) toast('推送没成功：' + r.msg);
    });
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
      unlockAudio();
      acquireWakeLock();
      if (!window.Notification) { alert('这个浏览器不支持通知，页面会靠响铃+振动提醒'); return; }
      if (Notification.permission === 'granted') { toast('通知已开启，页面保持前台别锁屏'); return; }
      Notification.requestPermission().then(function (p) {
        if (p === 'granted') {
          setBtn(btn, true);
          try { new Notification('拼车监控', { body: '通知已开启，有新拼车会在这里提醒' }); } catch (e) {}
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
      var v = window.prompt('粘贴推送地址/令牌：WxPusher（wxpusher|appToken|UID）｜飞书 / 钉钉 / 企业微信群机器人 webhook｜PushPlus token｜ntfy 链接；留空保存＝关闭推送', cur);
      if (v === null) return;
      v = v.trim();
      if (v) {
        localStorage.setItem(PUSH_KEY, v);
        btn2.textContent = '推送已设置';
        toast('正在发测试推送…');
        push('拼车监控测试：推送渠道已连通').then(function (r) {
          toast(r.ok ? '成功：' + r.msg : '失败：' + r.msg);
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
