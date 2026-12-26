import asyncio, json, sys, urllib.request
import websockets

async def main():
    expr = sys.argv[1] if len(sys.argv) > 1 else "document.body.innerText.slice(0,2000)"
    targets = json.loads(urllib.request.urlopen('http://127.0.0.1:9222/json/list', timeout=5).read().decode())
    page = [t for t in targets if t.get('type') == 'page' and 'pkppkq' in t.get('url', '')]
    if not page:
        page = [t for t in targets if t.get('type') == 'page']
    if not page:
        print('no page target'); return
    ws_url = page[0]['webSocketDebuggerUrl']
    async with websockets.connect(ws_url, max_size=50_000_000) as ws:
        await ws.send(json.dumps({'id': 1, 'method': 'Runtime.evaluate', 'params': {'expression': expr, 'awaitPromise': True, 'returnByValue': True}}))
        while True:
            msg = json.loads(await ws.recv())
            if msg.get('id') == 1:
                r = msg.get('result', {}).get('result', {})
                print(json.dumps(r.get('value'), ensure_ascii=False)[:4000])
                break

asyncio.run(main())
