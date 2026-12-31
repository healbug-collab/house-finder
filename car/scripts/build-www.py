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
T='max(var(--safe-area-inset-top,0px),env(safe-area-inset-top,0px))';B='max(var(--safe-area-inset-bottom,0px),env(safe-area-inset-bottom,0px))'
r('padding:24px 0 26px}h1',f'padding:calc(18px + {T}) 0 22px}}.ab{{margin-top:12px;border-top:1px solid #ffffff55}}.ab summary{{min-height:44px;display:flex;align-items:center;gap:10px;cursor:pointer;font-weight:500}}.ab p{{margin-bottom:10px;font-size:15px}}.ab input,.ab select{{display:block;width:100%;background:var(--bg);color:var(--ink);border:0;margin:4px 0 10px}}.ab summary span{{font-size:14px;font-weight:400}}body.cafe main>*:not(#cafe){{display:none!important}}#cafe article{{padding:14px 0}}#cafe h3 a{{text-decoration:none}}#cafe h3{{font-size:18px}}#cafe b{{font-weight:700}}h1')
s=s.replace('env(safe-area-inset-bottom,0px)',B)
r('<title>','<script src="native.js"></script><title>')
open(sys.argv[2],'w').write(s)
