# 웹앱(index.html)을 앱용으로 바꾼다: 외부 글꼴 제거, 안전 영역, native.js 연결.
import re,sys
s=open(sys.argv[1]).read()
def r(a,b):
    global s
    assert s.count(a)==1,a[:60]; s=s.replace(a,b)
s=re.sub(r'<meta name="claude:search"[^>]*>\n','',s);s=re.sub(r'<link href="https://fonts[^>]*>\n','',s)
r('initial-scale=1"','initial-scale=1,viewport-fit=cover"')
csp='''<meta http-equiv="Content-Security-Policy" content="default-src 'self';script-src 'self' 'unsafe-inline';style-src 'self' 'unsafe-inline';img-src 'self' data: blob:;connect-src 'self' https://api.anthropic.com https://generativelanguage.googleapis.com">'''
r('<title>',csp+'\n<title>')
r('header{background:var(--band);color:#fff;padding:26px 0 28px}','header{background:var(--band);color:#fff;padding:calc(20px + max(var(--safe-area-inset-top,0px),env(safe-area-inset-top,0px))) 0 24px}#aibox{margin-top:12px;border-top:1px solid #ffffff55}#aibox summary{min-height:44px;display:flex;align-items:center;gap:10px;cursor:pointer;font-weight:500}#aibox p{margin-bottom:10px;font-size:15px}#aibox input,#aibox select{display:block;width:100%;background:var(--bg);color:var(--ink);border:0;margin:4px 0 10px}#aist{font-size:14px;font-weight:400}')
r('#lay{padding:20px 0 60px}','#lay{padding:20px 0 calc(60px + max(var(--safe-area-inset-bottom,0px),env(safe-area-inset-bottom,0px)))}')
r('bottom:16px;max-width:460px','bottom:calc(16px + max(var(--safe-area-inset-bottom,0px),env(safe-area-inset-bottom,0px)));max-width:460px')
r('<style>header{','<script src="native.js"></script><style>header{')
open(sys.argv[2],'w').write(s)
