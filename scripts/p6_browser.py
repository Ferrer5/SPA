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
    assert js("document.querySelectorAll('.director-sidebar .sidebar-item').length") == 6
    wait("!!document.querySelector('.year-row')")
    js("Array.from(document.querySelectorAll('.year-row')).find(b=>b.innerText.includes('2026-2027')).click()")
    wait("document.querySelector('.semester-switch button[aria-pressed=true]')?.innerText==='1st Semester'")
    benchmark = "Array.from(document.querySelectorAll('.curriculum-card')).find(b=>b.querySelector('strong')?.innerText==='Benchmark A')"
    wait('!!' + benchmark)
    t = start()
    js(benchmark + '.click()')
    wait("document.querySelectorAll('.schedule-stat-value')[1]?.innerText==='35'")
    elapsed('Curriculum', t)
    click('2026-2027')
    wait("!!document.querySelector('.new-curriculum-button')")
    js("document.querySelector('.new-curriculum-button').click()")
    wait("!!document.querySelector('[placeholder=\"e.g. BSIT-2A\"]')")
    fill('[placeholder="e.g. BSIT-2A"]', 'Browser B')
    fill('[placeholder="e.g. 40"]', '30')
    click('Day')
    choose('select[name="adviser"]')
    js("document.querySelector('.signatory-panel').open = true")
    fill('[name="checker_full_name"]', 'Browser Checker')
    fill('[name="approver_full_name"]', 'Browser Approver')
    click('Next: choose subjects')
    wait("document.querySelector('h1').innerText.startsWith('Browser B') && !!document.querySelector('.subject-selection-table')")
    js("Array.from(document.querySelectorAll('.subject-selection-table tbody tr')).find(row=>row.innerText.includes('UI101')).click()")
    click('Confirm subjects')
    click('Select the Teacher and Schedule')
    wait("!!document.querySelector('.scheduling-panel')")
    choose('select[aria-label=Teacher]')
    choose('select[aria-label=room]')
    fill('select[aria-label=day]', 'Friday')
    fill('input[type=time]', '16:00')
    t = start()
    wait("!!document.querySelector('.schedule-dialog-actions button[type=submit]:enabled')")
    click('Save this schedule')
    wait("!!document.querySelector('.meeting-grid button') && document.body.innerText.includes('Every subject is scheduled.')")
    elapsed('Meeting save and refresh', t)
    wait("!!document.querySelector('.schedule-dialog-header button:enabled')")
    js("document.querySelector('.schedule-dialog-header button').click()")
    click('Confirm and create schedule')
    click('Confirm and preview')
    click('Publish schedule')
    wait("!!document.querySelector('.schedule-confirm-dialog[open] .primary')")
    js("document.querySelector('.schedule-confirm-dialog .primary').click()")
    wait("document.body.innerText.includes('Published')")
    click('Log out')
    wait("!!document.querySelector('.public-shell')")
    wait("""!!document.querySelector('button[aria-label="View Browser B"]')""")
    js("""document.querySelector('button[aria-label="View Browser B"]').click()""")
    wait("document.querySelector('.public-detail')?.innerText.includes('Friday')")
    t = start()
    call('Page.navigate', url=pdf)
    wait("document.querySelectorAll('.meeting-block').length===13 && Array.from(document.images).every(i=>i.complete&&i.naturalWidth)")
    # The fitter keeps issues local and replaces an unprintable sheet with a diagnostic.
    issues = js("Array.from(document.querySelectorAll('.print-error'), e => e.innerText)")
    assert issues == [], issues
    assert js("document.querySelectorAll('#print-sheet .meeting-block').length") == 13
    assert js("Array.from(document.querySelectorAll('.meeting-block')).every(b => b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight)")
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
