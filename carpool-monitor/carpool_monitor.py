import asyncio, json, random, sys, time, urllib.request
import websockets

import os as _os
_BASE = _os.path.dirname(_os.path.abspath(__file__))
CFG = {}
try:
    with open(_os.path.join(_BASE, 'config.json'), encoding='utf-8') as _f:
        CFG = json.load(_f)
except Exception:
    pass
CDP_LIST = CFG.get('cdp_list', 'http://127.0.0.1:9222/json/list')
ONEBOT_WS = CFG.get('onebot_ws', 'ws://127.0.0.1:3001')
ONEBOT_TOKEN = CFG.get('onebot_token', '')
OWNER_QQ = int(CFG.get('target_qq', 0))
POLL_INTERVAL = float(CFG.get('poll_interval', 10.0))
FALLBACK_AFTER = 25.0
LOG = _os.path.join(_BASE, CFG.get('log_file', 'monitor.log'))

def log(msg):
    line = time.strftime('[%H:%M:%S] ') + msg
    print(line, flush=True)
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(line + '\n')
    except Exception:
        pass

def get_page_ws():
    targets = json.loads(urllib.request.urlopen(CDP_LIST, timeout=5).read().decode())
    pages = [t for t in targets if t.get('type') == 'page' and 'pkppkq.bond' in t.get('url', '')]
    if not pages:
        pages = [t for t in targets if t.get('type') == 'page']
    if not pages:
        return None
    return pages[0].get('webSocketDebuggerUrl')

class Notifier:
    def __init__(self):
        self.ws = None

    async def send(self, text):
        for attempt in range(2):
            try:
                if self.ws is None:
                    self.ws = await websockets.connect(ONEBOT_WS, additional_headers={'Authorization': 'Bearer ' + ONEBOT_TOKEN}, max_size=10_000_000)
                echo = 'carpool-' + str(int(time.time() * 1000))
                await self.ws.send(json.dumps({'action': 'send_private_msg', 'params': {'user_id': OWNER_QQ, 'message': text}, 'echo': echo}))
                deadline = time.time() + 15
                while time.time() < deadline:
                    m = json.loads(await asyncio.wait_for(self.ws.recv(), 15))
                    if m.get('echo') == echo:
                        if m.get('status') == 'ok' or m.get('retcode') == 0:
                            return True
                        log('onebot send fail: ' + json.dumps(m, ensure_ascii=False)[:200])
                        break
            except Exception as e:
                log('onebot send err: %s' % e)
                self.ws = None
                await asyncio.sleep(1)
        return False

def fmt_listing(it):
    user = it.get('user') or {}
    name = user.get('displayName') or user.get('username') or user.get('globalName') or ''
    seats = it.get('seats')
    open_seats = it.get('openSeats')
    price = it.get('price')
    cur = it.get('currency') or ''
    period = it.get('period') or ''
    team = it.get('teamName') or ''
    title = it.get('title') or ''
    desc = (it.get('description') or '').strip().replace('\n', ' ')
    parts = [f'新拼车：{title}']
    if seats:
        parts.append(f'{seats}人车' + (f'（空位{open_seats}）' if open_seats is not None else ''))
    if price is not None:
        parts.append(f'{price} {cur}/{period}')
    if team:
        parts.append(f'车队：{team}')
    if name:
        parts.append(f'车头：{name}')
    if desc:
        parts.append(desc[:60])
    return ' | '.join(parts)

async def handle_items(items, state, notifier):
    seen = state['seen']
    if not state['baseline_done']:
        seen.update(str(x.get('id')) for x in items)
        state['baseline_done'] = True
        log(f'baseline {len(seen)} listings')
        return
    for x in items:
        lid = str(x.get('id'))
        if lid not in seen:
            seen.add(lid)
            txt = fmt_listing(x)
            log('NEW ' + txt)
            await notifier.send(txt)

async def main():
    notifier = Notifier()
    state = {'seen': set(), 'baseline_done': False}
    pending = {}  # requestId -> url
    last_listings_at = 0.0
    last_fetch_at = 0.0
    msg_id = 0
    ws = None
    while True:
        try:
            ws_url = get_page_ws()
            if not ws_url:
                await asyncio.sleep(3)
                continue
            async with websockets.connect(ws_url, max_size=100_000_000) as ws:
                log('CDP connected: ' + ws_url[:80])
                await ws.send(json.dumps({'id': 1, 'method': 'Network.enable'}))
                await ws.send(json.dumps({'id': 2, 'method': 'Page.enable'}))
                await ws.send(json.dumps({'id': 3, 'method': 'Emulation.setFocusEmulationEnabled', 'params': {'enabled': True}}))
                await ws.send(json.dumps({'id': 4, 'method': 'Page.setWebLifecycleState', 'params': {'state': 'active'}}))
                last_listings_at = 0.0
                while True:
                    # periodically ensure data
                    now = time.time()
                    if now - last_fetch_at >= POLL_INTERVAL:
                        last_fetch_at = now
                        msg_id += 1
                        await ws.send(json.dumps({'id': 2000 + msg_id, 'method': 'Page.setWebLifecycleState', 'params': {'state': 'active'}}))
                        expr = "(async()=>{try{const r=await fetch('/api/discord/carpool/listings?role=driver&offset=0&limit=12',{credentials:'include'});return JSON.stringify({status:r.status,body:await r.text()})}catch(e){return JSON.stringify({error:String(e)})}})()"
                        await ws.send(json.dumps({'id': 1000 + msg_id, 'method': 'Runtime.evaluate', 'params': {'expression': expr, 'awaitPromise': True, 'returnByValue': True}}))
                    try:
                        raw = await asyncio.wait_for(ws.recv(), timeout=1.0)
                    except asyncio.TimeoutError:
                        continue
                    m = json.loads(raw)
                    if 'id' in m and 1000 <= m['id'] < 5000:
                        # fallback fetch result
                        val = m.get('result', {}).get('result', {}).get('value')
                        if val:
                            ok = False
                            try:
                                d = json.loads(val)
                                if d.get('status') == 200 and 'body' in d:
                                    ok = True
                                    data = json.loads(d['body'])
                                    last_listings_at = time.time()
                                    items = data.get('items') or []
                                    log(f'poll ok {len(items)} listings')
                                    await handle_items(items, state, notifier)
                                else:
                                    log('poll fail: %s' % (d.get('status') or d.get('error')))
                            except Exception as e:
                                log('fallback parse err: %s' % e)
                            if not ok:
                                last_fetch_at = time.time() - POLL_INTERVAL + 5
                        continue
                    if m.get('method') == 'Network.responseReceived':
                        p = m.get('params', {})
                        url = (p.get('response') or {}).get('url', '')
                        if '/api/discord/carpool/listings' in url and 'role=driver' in url:
                            pending[p.get('requestId')] = url
                    elif m.get('method') == 'Network.loadingFinished':
                        rid = m.get('params', {}).get('requestId')
                        if rid in pending:
                            pending.pop(rid, None)
                            try:
                                await ws.send(json.dumps({'id': 5000 + msg_id, 'method': 'Network.getResponseBody', 'params': {'requestId': rid}}))
                                msg_id += 1
                            except Exception:
                                pass
                    elif 'id' in m and 5000 <= m['id'] < 1000 + 100000:
                        body = (m.get('result') or {}).get('body')
                        if body:
                            try:
                                data = json.loads(body)
                                last_listings_at = time.time()
                                await handle_items(data.get('items') or [], state, notifier)
                            except Exception as e:
                                log('body parse err: %s' % e)
        except Exception as e:
            log('loop err: %s' % e)
            await asyncio.sleep(3)

if __name__ == '__main__':
    asyncio.run(main())
