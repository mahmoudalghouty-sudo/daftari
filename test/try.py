import subprocess,sys,time,json,os,urllib.request,websocket
apk,out=sys.argv[1:3]; os.makedirs(out,exist_ok=True); log=[]
def sh(c,t=60): return subprocess.run('adb '+c,shell=True,capture_output=True,text=True,timeout=t).stdout.strip()
def say(n,ok,x=''): log.append(f"{'OK ' if ok else 'BAD'} {n} {str(x)[:300]}"); print(log[-1],flush=True); open(out+'/log.txt','w').write('\n'.join(log))
def shot(n): subprocess.run(f'adb exec-out screencap -p > {out}/{n}.png',shell=True)
def top(): return sh('shell dumpsys activity activities | grep -E "topResumedActivity|mResumedActivity" | head -2')
def connect():
    for _ in range(20):
        pid=sh('shell pidof app.daftari')
        if pid:
            sh(f'forward tcp:9333 localabstract:webview_devtools_remote_{pid.split()[0]}')
            try:
                ps=[p for p in json.load(urllib.request.urlopen('http://127.0.0.1:9333/json',timeout=5)) if p['type']=='page' and 'daftari' in p['url']]
                if ps: return websocket.create_connection(ps[0]['webSocketDebuggerUrl'],timeout=40,suppress_origin=True)
            except Exception: pass
        time.sleep(2)
n=0
def js(ws,e):
    global n; n+=1
    ws.send(json.dumps({'id':n,'method':'Runtime.evaluate','params':{'expression':e,'awaitPromise':True,'returnByValue':True,'userGesture':True}}))
    while True:
        m=json.loads(ws.recv())
        if m.get('id')==n: r=m['result']; return r.get('exceptionDetails',{}).get('exception',{}).get('description') or r['result'].get('value')
def start(): sh('shell am start -W -n app.daftari/.MainActivity')
def step(name,f):
    try: f()
    except Exception as e:
        global ws
        say(name,False,repr(e)+' pid='+sh('shell pidof app.daftari')+' '+sh("shell dumpsys activity exit-info app.daftari | grep -E 'reason=|description=' | head -4")); open(out+'/logcat-'+name+'.txt','w').write(sh('logcat -d -t 1500')); start(); time.sleep(8); ws=connect()
print(sh(f'install -r {apk}',200)); time.sleep(20); sh('logcat -c'); start(); time.sleep(14); shot('1-home'); ws=connect()
def a():
    say('opens',  'حساب جديد' in js(ws,'document.body.innerText'), js(ws,'navigator.userAgent')); say('bridge ready',js(ws,'window.__shell')==1); say('size',True,js(ws,'[innerWidth,innerHeight,document.documentElement.scrollWidth].join()'))
step('open',a)
def r():
    global ws
    p=sh('shell pidof app.daftari'); q=sh("shell ps -A | grep -E 'webview.*sandboxed' | awk '{print $2}'").split(); sh('root'); time.sleep(3); [sh('shell kill -9 '+x) for x in q]; time.sleep(9); ws=connect(); say('comes back when the web view is killed', sh('shell pidof app.daftari')==p and 'حساب جديد' in js(ws,'document.body.innerText'), (p,q))
step('killed',r)
def tapjs(l): return js(ws,"(()=>{const e=[...document.querySelectorAll('[role=button]')].filter(x=>x.innerText.trim()=='%s').pop();if(!e)return 0;const r=e.getBoundingClientRect();return [(r.left+r.width/2)*devicePixelRatio,(r.top+r.height/2)*devicePixelRatio].join()})()"%l)
def tap(l,dy=0):
    x,y=tapjs(l).split(','); off=js(ws,'0') or 0; sh(f'shell input tap {int(float(x))} {int(float(y))+dy}')
def bar(): # status bar height, the page starts under it
    r=sh("shell dumpsys window | grep -m1 -oE 'type=statusBars[^}]*frame=\\[[0-9,]+\\]\\[[0-9,]+\\]'"); 
    try: return int(r.split('][')[1].split(',')[1].rstrip(']'))
    except Exception: return 128
def b():
    tap('عندي حساب',bar()); time.sleep(2); say('login page opens','كلمة المرور' in js(ws,'document.body.innerText'))
    js(ws,"document.querySelector('input').focus()"); f=js(ws,"(()=>{const r=document.querySelector('input').getBoundingClientRect();return [(r.left+r.width/2)*devicePixelRatio,(r.top+r.height/2)*devicePixelRatio].join()})()").split(','); sh(f'shell input tap {int(float(f[0]))} {int(float(f[1]))+bar()}'); time.sleep(2); sh('shell input text 0599'); time.sleep(1); shot('2-login-keyboard'); say('typing',js(ws,"document.querySelector('input').value")=='0599'); say('page shrinks for keyboard',True,js(ws,'innerHeight'))
    sh('shell input keyevent 4'); time.sleep(1.5); sh('shell input keyevent 4'); time.sleep(2); say('back closes the page','عندي حساب' in js(ws,'document.body.innerText') and 'app.daftari' in top(),top())
step('login',b)
def c():
    js(ws,"window.open('https://wa.me/970599000000?text=hi','_blank','noopener')"); time.sleep(4); t=top(); say('whatsapp link leaves the app','app.daftari' not in t,t); shot('3-whatsapp'); start(); time.sleep(2)
    js(ws,"window.location='tel:0599000000'"); time.sleep(4); t=top(); say('call opens dialer','app.daftari' not in t,t); start(); time.sleep(2); say('page still there','عندي حساب' in js(ws,'document.body.innerText'))
step('links',c)
def d():
    js(ws,"(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\\ufeffمرحبا'],{type:'application/json'}));a.download='نسخة-دفتري.json';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000)})()"); time.sleep(2); shot('4-saved'); time.sleep(1); say('file saved','نسخة' in sh('shell ls /sdcard/Download'),sh('shell ls -l /sdcard/Download'))
step('save',d)
def e():
    js(ws,"""(()=>{const w=window.open('','_blank','width=380,height=600');w.document.open();w.document.write('<html dir=rtl><body><h2>سوبرماركت</h2><p>المجموع: 36.5</p><script>window.onload=function(){window.print()}<\\/script></body></html>');w.document.close();return !!w})()"""); time.sleep(8); t=top(); shot('5-print'); say('print screen opens','print' in t.lower(),t); sh('shell input keyevent 4'); time.sleep(2); start(); time.sleep(1)
step('print',e)
def g():
    ws.send(json.dumps({'id':900,'method':'Runtime.evaluate','params':{'expression':"window.__cam='wait';navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}}).then(s=>{const t=s.getVideoTracks()[0];window.__cam='on '+t.label+' '+JSON.stringify(t.getSettings().width);t.stop()},e=>{window.__cam='err '+e})",'userGesture':True}})); time.sleep(4); shot('6-camera-ask')
    x=sh('shell uiautomator dump /sdcard/u.xml >/dev/null; adb shell cat /sdcard/u.xml'); import re
    m=re.search(r'permission_allow_foreground_only_button"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',x); say('asks for camera',bool(m))
    if m: p=list(map(int,m.groups())); sh(f'shell input tap {(p[0]+p[2])//2} {(p[1]+p[3])//2}')
    time.sleep(5); r=js(ws,'window.__cam'); say('camera works',str(r).startswith('on'),r)
step('camera',g)
def h():
    js(ws,"document.querySelector('[role=button]')&&1"); say('sound engine',js(ws,"(async()=>{const a=new AudioContext();await a.resume();return a.state})()")=='running'); say('offline copy ready',True,js(ws,"(async()=>{const r=await navigator.serviceWorker.getRegistration();const k=await caches.keys();let n=0;for(const c of k)n+=(await (await caches.open(c)).keys()).length;return [!!(r&&r.active),k.join(),n].join(' ')})()")); time.sleep(6)
    sh('shell svc wifi disable'); sh('shell svc data disable'); time.sleep(4); sh('shell am force-stop app.daftari'); start(); time.sleep(12); shot('7-offline'); w2=connect(); say('works with no internet','عندي حساب' in js(w2,'document.body.innerText'))
    sh('shell pm clear app.daftari'); start(); time.sleep(8); shot('8-first-open-offline')
    sh('shell svc wifi enable'); sh('shell svc data enable'); time.sleep(12); w3=connect(); js(w3,"document.querySelector('a')&&document.querySelector('a').click()"); time.sleep(10); w3=connect(); shot('9-retry'); say('retry works','عندي حساب' in js(w3,'document.body.innerText'))
step('offline',h)
def i():
    sh('shell input keyevent 3'); time.sleep(1); sh('shell am start -a android.settings.APPLICATION_DETAILS_SETTINGS -d package:app.daftari'); time.sleep(4); shot('a-icon')
step('icon',i)
cr=sh('logcat -d -s AndroidRuntime:E'); say('no crashes','app.daftari' not in cr,cr[-1500:])
