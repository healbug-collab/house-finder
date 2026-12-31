# 앱 화면 점검: 네이버와 Claude 응답을 흉내 내 실제 통신 없이 확인한다.
import json,subprocess,time,re,os
from playwright.sync_api import sync_playwright
W=os.path.join(os.path.dirname(os.path.abspath(__file__)),'www');srv=subprocess.Popen(['python3','-m','http.server','8766','-d',W],stderr=subprocess.DEVNULL);time.sleep(1)
seen=[];H={'access-control-allow-origin':'*','access-control-allow-headers':'*','content-type':'application/json'}
def api(rt):
    q=rt.request
    if q.method=='OPTIONS': return rt.fulfill(status=200,headers=H)
    b=json.loads(q.post_data);seen.append(b);t=b['messages'][0]['content'][-1]['text']
    if '하나씩 열어' in t: out=[{'n':1,'s':'sold'},{'n':2,'s':'sale'},{'n':3,'s':'unknown'}]
    elif 'daangn' in t: out=[{'title':'BMW 520d 예시','model':'5시리즈','url':'https://www.daangn.com/kr/search/cars/?in=a','list':True,'live':l,'site':'당근','addr':'경기','price':p,'year':2018,'km':k,'maker':'BMW','ev':{}} for l,p,k in(('3시간 전',1670,167000),('',1500,99000),('2년 전',1400,88000))]
    elif 'encar' in t: out=[{'title':f'BMW 5시리즈 520d 예시 {i}','model':'5시리즈','no':str(43000000+i),'site':'엔카','url':'','addr':'경기','price':1000+i*70,'year':2015+i%4,'km':60000+i*9000,'maker':'BMW','fuel':'디젤','acc':'무사고' if i%2 else None,'ev':{'fuel':'디젤','acc':'무사고진단'}} for i in range(14)]
    else: out=[]
    rt.fulfill(headers=H,body=json.dumps({'stop_reason':'end_turn','content':[{'type':'text','text':json.dumps(out,ensure_ascii=False)}]}))
CAP='''window.__nv=[];window.Capacitor={nativePromise:async(p,m,o)=>{__nv.push([p,m,o]);const u=new URL(o.url);if(o.headers['X-NCP-APIGW-API-KEY']==='wrong')return{status:401,data:{}};if(u.searchParams.get('sort')==='date'&&window.__nodate)return{status:400,data:{errorCode:'SE04'}};const s=+u.searchParams.get('start');return{status:200,data:{items:Array.from({length:s>1?3:20},(_,i)=>({title:'<b>520d</b> 판매 &quot;예시&quot; '+(s+i)+' <img src=x onerror=window.__x=1>',link:i==1?'javascript:alert(1)':'https://cafe.naver.com/ex/'+(s+i),description:'무사고 <b>520d</b> &amp; 1인',cafename:i%5?'예시 카페':'다른 카페',cafeurl:''}))}}}}'''
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':360,'height':640},device_scale_factor=3,has_touch=True,is_mobile=True);c.route('https://api.anthropic.com/**',api);c.add_init_script(CAP);g=c.new_page();g.on('pageerror',lambda e:print('ERR',e));g.on('console',lambda m:print('CON',m.text) if m.type=='error' else None);M=lambda:g.inner_text('#msg')
    g.goto('http://localhost:8766/');g.wait_for_timeout(500);S=os.path.join(os.path.dirname(W),'store')
    g.fill('#car','520d');g.click('#cargo');g.wait_for_timeout(300);print('키 없음:',M(),g.evaluate("aibox.open"))
    g.evaluate("aibox.open=false;nvbox.open=true");g.fill('#nvid','id12345');g.fill('#nvsec','wrong');g.click('#nvsave');g.wait_for_timeout(300);print('틀린 키:',g.inner_text('#nvinfo'))
    g.evaluate("nvbox.open=true;__nodate=true");g.fill('#nvid','id12345');g.fill('#nvsec','secret99');g.click('#nvsave');g.wait_for_timeout(300)
    print('네이버:',g.inner_text('#nvinfo'),g.locator('#cafe article').count(),g.locator('#cafe article').first.inner_text().split('\n'),g.locator('#cafe a').count(),'xss',g.evaluate('window.__x'),g.evaluate('__nv.at(-1)[2].url'))
    g.click('#nvmore');g.wait_for_timeout(200);print('더 보기:',g.locator('#cafe article').count(),g.is_hidden('#nvmore'),g.evaluate('document.documentElement.scrollWidth-innerWidth'));g.screenshot(path='/tmp/c1.png');print('뒤로:',g.evaluate('[__onBack(),__onBack()]'),g.is_hidden('#cafe'))
    g.evaluate("aibox.open=true");g.select_option('#aiprov','claude');g.fill('#aikey','sk-ant-'+'a'*30);g.click('#aisave');g.evaluate("aibox.open=false");g.click('#find');g.wait_for_timeout(2500);print('자동:',M(),g.locator('article[data-id]').count());print('도구:',[t['type'] for t in seen[0]['tools']],g.locator('article',has_text='3시간 전').count())
    g.click('#chk');g.wait_for_timeout(900);print('팔림 확인:',M(),[t['type'] for t in seen[-1]['tools']],g.locator('article[data-id]').count())
    g.locator('[data-a=sold]').first.click();print('팔렸음:',g.locator('article[data-id]').count());g.click('#find');g.wait_for_timeout(2000);print('다시 찾기:',M(),g.locator('article[data-id]').count())
    g.reload();g.wait_for_timeout(700);print('저장:',g.inner_text('#aist'),g.inner_text('#nvst'),g.locator('article[data-id]').count(),g.evaluate('document.documentElement.scrollWidth-innerWidth'))
    g.evaluate("__share('공유 글 520d',[])");print('공유:',g.input_value('#paste'));g.click('[data-m=web]')
    for i,q in enumerate(('0','document.querySelector("#plot").offsetTop-8','document.querySelector("article[data-id]").offsetTop-8'),1): g.evaluate('document.querySelector("#toast").hidden=true');g.evaluate('scrollTo(0,'+q+')');g.wait_for_timeout(300);g.screenshot(path=f'{S}/screenshot-{i}.png')
    f='/home/claude/out/seed.json'
    if os.path.exists(f):
        g.click('[data-m=in]');g.fill('#paste',open(f).read());g.click('#add');g.wait_for_timeout(2500);print('백업:',M(),g.locator('article[data-id]').count(),g.locator('[data-more]').count())
srv.kill()
