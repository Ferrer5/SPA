"""Run by core.p6_browser using local Chrome and the workstation's websocket-client."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import urllib.request

import websocket


def run(ws, base):
    def call(method, **params):
        ws.send(json.dumps(dict(id=1, method=method, params=params)))
        while True:
            response = json.loads(ws.recv())
            if response.get('id') == 1:
                return response['result']

    def js(expression):
        reply = call('Runtime.evaluate', expression=expression, returnByValue=True)
        if 'exceptionDetails' in reply:
            raise RuntimeError(reply['exceptionDetails']['text'])
        return reply['result'].get('value')

    def wait(expression):
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            if js(expression):
                return
            time.sleep(.02)
        raise RuntimeError('Timeout: ' + expression + ' ' + str(js('document.body.innerText.slice(-300)')))

    def start():
        return time.perf_counter()

    def elapsed(label, t):
        print(label, round((start() - t) * 1000), 'ms', flush=True)

    def button(text):
        return f"Array.from(document.querySelectorAll('button')).find(b=>b.innerText==={json.dumps(text)})"

    def click(text):
        wait('!!' + button(text))
        js(button(text) + '.click()')

    def fill(selector, value):
        js(f"""((e,v)=>{{
            Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,v);
            e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{{bubbles:true}}))
        }})(document.querySelector({json.dumps(selector)}),{json.dumps(value)})""")

    def choose(selector):
        fill(selector, js(f"document.querySelector({json.dumps(selector)}).options[1].value"))

    def key(name, code):
        for action in ('keyDown', 'keyUp'):
            call('Input.dispatchKeyEvent', type=action, key=name, code=name, windowsVirtualKeyCode=code,
                 text='\r' if action == 'keyDown' and name == 'Enter' else '')

    print(call('Browser.getVersion')['product'], flush=True)
    call('Emulation.setDeviceMetricsOverride', width=1366, height=768, deviceScaleFactor=1, mobile=False)
    t = start()
    call('Page.navigate', url=base)
    wait("document.querySelectorAll('.public-card').length===1")
    elapsed('Public page', t)
    print('contrast sample', js("""['.login-action','h1'].map(sel=>{
      let e=document.querySelector(sel), p=e;
      while(getComputedStyle(p).backgroundColor==='rgba(0, 0, 0, 0)') p=p.parentElement;
      return [getComputedStyle(e).color,getComputedStyle(p).backgroundColor]})"""), flush=True)
    pdf = js("document.querySelector('.public-card a').href")
    call('Emulation.setDeviceMetricsOverride', width=390, height=844, deviceScaleFactor=1, mobile=True)
    print('phone scroll/client width', js('[document.documentElement.scrollWidth, innerWidth]'), flush=True)
    call('Emulation.setDeviceMetricsOverride', width=1366, height=768, deviceScaleFactor=1, mobile=False)
    key('Tab', 9)
    wait("document.activeElement.matches('.login-action:focus-visible')")
    assert js("getComputedStyle(document.activeElement).outlineStyle") == 'solid'
    key('Enter', 13)
    wait("!!document.querySelector('input[name=username]')")
    fill('input[name=username]', 'browser-director')
    fill('input[name=password]', os.environ.pop('SPA_BROWSER_PASSWORD'))
    js("""window.originalFetch=window.fetch; window.fetch=async (...args)=>{
      const response=await window.originalFetch(...args);
      if(String(args[0]).endsWith('/auth/login/'))window.authEnd=performance.now();
      return response;
    }""")
    t = start()
    js("document.querySelector('form button').click()")
    wait("!!document.querySelector('.director-sidebar')")
    elapsed('Sign-in through dashboard', t)
    print('Dashboard after authentication',js('Math.round(performance.now()-window.authEnd)'), 'ms', flush=True)
    click('Curriculums')
    choose('.term-picker select')
    wait('!!' + button('Benchmark A'))
    t = start()
    click('Benchmark A')
    wait("document.body.innerText.includes('35 hours/week')")
    elapsed('Curriculum', t)
    click('Curriculums')
    wait("!!document.querySelector('[placeholder=\"Curriculum name\"]')")
    fill('[placeholder="Curriculum name"]', 'Browser B')
    fill('[placeholder="Students"]', '30')
    choose('select[aria-label="class type"]')
    choose('select[aria-label="adviser"]')
    fill('[name="checker_full_name"]', 'Browser Checker')
    fill('[name="approver_full_name"]', 'Browser Approver')
    click('New Curriculum')
    wait("document.querySelector('h1').innerText==='Browser B'")
    js("Array.from(document.querySelectorAll('article')).find(a=>a.innerText.includes('UI101')).querySelector('button').click()")
    click('Select the Teacher and Schedule')
    wait("!!document.querySelector('.scheduling-panel')")
    choose('select[aria-label=instructor]')
    choose('select[aria-label=room]')
    fill('select[aria-label=day]', 'Friday')
    fill('input[type=time]', '16:00')
    t = start()
    click('Save Meeting')
    wait("!!document.querySelector('.meeting-grid button') && document.body.innerText.includes('LEC 0/1')")
    elapsed('Meeting save and refresh', t)
    click('Publish')
    wait("document.body.innerText.includes('Published')")
    click('Log out')
    wait("!!document.querySelector('.public-shell')")
    click('Browser B')
    wait("document.querySelector('.public-detail')?.innerText.includes('Friday')")
    t = start()
    call('Page.navigate', url=pdf)
    wait("document.querySelectorAll('.meeting-block').length===13 && Array.from(document.images).every(i=>i.complete&&i.naturalWidth)")
    assert js('issues') == [], js('issues')
    assert js("document.querySelectorAll('.signatory-name').length") == 3
    elapsed('Public PDF ready to print', t)
    print('Browser workflow passed', flush=True)


def main():
    base = sys.argv[1]
    if not base.startswith('http://127.0.0.1:'):
        raise ValueError('Local test server only')
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        proc = subprocess.Popen([
            r'C:\Program Files\Google\Chrome\Application\chrome.exe', '--headless=new',
            '--user-data-dir=' + profile, '--remote-debugging-port=0', '--disable-background-networking',
            '--no-first-run', 'about:blank',
        ], stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
        try:
            portfile = Path(profile) / 'DevToolsActivePort'
            for _ in range(100):
                if portfile.exists():
                    break
                time.sleep(.1)
            port = portfile.read_text().splitlines()[0]
            with urllib.request.urlopen('http://127.0.0.1:' + port + '/json') as response:
                tab = next(x for x in json.load(response) if x['type'] == 'page')
            ws = websocket.create_connection(tab['webSocketDebuggerUrl'], suppress_origin=True, timeout=30)
            run(ws, base)
        finally:
            proc.terminate()
            proc.wait()


if __name__ == '__main__':
    main()
