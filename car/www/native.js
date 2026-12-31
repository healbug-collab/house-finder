// 휴대폰 앱에서 claude.ai 대신 쓰는 저장소와 AI 연결. 매물은 기기 안(IndexedDB)에만 저장된다.
(() => {
  const KEY = 'ai_key', PROV = 'ai_prov', MODELS = { gemini: 'gemini-3.5-flash-lite', claude: 'claude-sonnet-5-6' };
  const get = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const put = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} };

  const open = new Promise((ok, no) => {
    const r = indexedDB.open('car', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('docs'); r.result.createObjectStore('blobs'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const run = async (store, mode, fn) => {
    const d = await open;
    return new Promise((ok, no) => {
      const t = d.transaction(store, mode), q = fn(t.objectStore(store));
      t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error);
    });
  };
  const all = async store => {
    const d = await open;
    return new Promise((ok, no) => {
      const out = [], c = d.transaction(store).objectStore(store).openCursor();
      c.onsuccess = () => { const x = c.result; if (x) { out.push([x.key, x.value]); x.continue(); } else ok(out); };
      c.onerror = () => no(c.error);
    });
  };

  const prov = () => (get(KEY) && MODELS[get(PROV)] ? get(PROV) : '');
  const subs = [];
  const fire = p => subs.forEach(f => f(p));
  const db = {
    doc: p => ({
      set: async v => { await run('docs', 'readwrite', s => s.put(v, p)); fire(p); },
      delete: async () => { await run('docs', 'readwrite', s => s.delete(p)); fire(p); },
      onSnapshot: (cb, err) => {
        const go = q => { if (!q || q === p) run('docs', 'readonly', s => s.get(p)).then(v => cb({ exists: v !== undefined, data: () => v }), err); };
        subs.push(go); go();
      }
    }),
    collection: c => ({
      onSnapshot: (cb, err) => {
        let n = 0;
        const go = q => {
          if (q && !q.startsWith(c + '/')) return;
          const me = ++n;
          all('docs').then(a => { if (me === n) cb({ docs: a.filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({ id: k.slice(c.length + 1), data: () => v })) }); }, err);
        };
        subs.push(go); go();
      }
    })
  };

  window.__blob = {};
  const assets = {
    upload: async b => {
      const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      await run('blobs', 'readwrite', s => s.put(b, id));
      window.__blob[id] = URL.createObjectURL(b);
      return { id };
    }
  };
  // 시작할 때 사진 주소를 만들고, 삭제된 매물의 사진은 지운다.
  const photosReady = (async () => {
    const used = new Set((await all('docs')).flatMap(([, v]) => v.pics || []));
    for (const [id, b] of await all('blobs')) {
      if (used.has(id)) window.__blob[id] = URL.createObjectURL(b);
      else await run('blobs', 'readwrite', s => s.delete(id));
    }
  })().catch(() => {});

  const fail = (code, ko) => ({ code, ko, message: code });
  const b64 = async f => {
    const bm = await createImageBitmap(f), k = Math.min(1, 1500 / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
    c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
    c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .85).split(',')[1];
  };
  async function call(body, signal, key) {
    let r;
    try {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify(body)
      });
    } catch (e) { throw e.name === 'AbortError' ? fail('cancelled') : fail('upstream_error', '인터넷 연결이 끊겼습니다. 연결을 확인하고 다시 눌러 주세요.'); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    const m = String(j.error?.message || '');
    if (r.status === 401 || r.status === 403) throw fail('bad_key', 'AI 키가 맞지 않습니다. 아래 ‘AI 연결’에서 다시 넣어 주세요.');
    if (/credit|billing/i.test(m)) throw fail('no_credit', 'AI 키의 충전 금액이 부족합니다. Claude Console에서 충전해 주세요.');
    if (r.status === 429) throw fail('rate_limited');
    if (r.status === 404) throw fail('bad_model', 'AI 모델 이름이 맞지 않습니다. 앱을 최신으로 업데이트해 주세요.');
    if (r.status >= 500) throw fail('upstream_error', 'AI 서버가 바쁩니다. 잠시 뒤 다시 눌러 주세요.');
    throw fail('invalid_request', 'AI가 요청을 받지 못했습니다. 글이나 사진 수를 줄여 다시 해 보세요.');
  }
  // 구글 무료 키: 붙여넣은 글과 사진 분석에만 쓴다. 구글 검색 결과는 약관상 저장할 수 없어 매물 찾기에는 쓰지 않는다.
  async function gemini(parts, signal, key) {
    let r;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELS.gemini}:generateContent`, {
        method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json' } })
      });
    } catch (e) { throw e.name === 'AbortError' ? fail('cancelled') : fail('upstream_error', '인터넷 연결이 끊겼습니다. 연결을 확인하고 다시 눌러 주세요.'); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      const t = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
      if (!t) throw fail('refused', 'AI가 이 내용은 처리하지 않았습니다. 다른 글이나 사진으로 해 보세요.');
      return t;
    }
    if (r.status === 429) throw fail('rate_limited', '오늘 쓸 수 있는 무료 횟수를 넘었습니다. 잠시 뒤나 내일 다시 해 보세요.');
    if (r.status === 401 || r.status === 403 || /api key/i.test(j.error?.message || '')) throw fail('bad_key', 'AI 키가 맞지 않습니다. 아래 ‘AI 연결’에서 다시 넣어 주세요.');
    if (r.status === 404) throw fail('bad_model', '이 모델을 더 쓸 수 없습니다. 앱을 최신으로 업데이트해 주세요.');
    throw fail('upstream_error', 'AI 서버가 바쁩니다. 잠시 뒤 다시 눌러 주세요.');
  }
  function parse(t) {
    const f = t.match(/```(?:json)?\s*([\s\S]*?)```/), tries = [t, f && f[1]];
    const i = t.search(/[[{]/), e = Math.max(t.lastIndexOf(']'), t.lastIndexOf('}'));
    if (i >= 0 && e > i) tries.push(t.slice(i, e + 1));
    const l = t.lastIndexOf('\n['); if (l >= 0 && e > l) tries.push(t.slice(l, e + 1));
    for (const x of tries) if (x) try { return JSON.parse(x); } catch {}
    throw fail('invalid_json', '답을 정리하지 못했습니다. 다시 한 번 눌러 주세요.');
  }
  const sample = () => Promise.reject(fail('invalid_request'));
  sample.limits = async () => ({ images: { maxCount: 6 }, ...(prov() === 'claude' ? { webSearch: { maxSearches: 8 } } : {}) });
  sample.json = async (input, o = {}) => {
    const key = get(KEY);
    if (!prov()) {
      if (o.images?.length) document.getElementById('aibox').open = true;
      throw fail('no_key', '캡처와 사진 분석에는 AI 키가 필요합니다. ‘AI 연결’에서 구글 무료 키를 넣을 수 있습니다.');
    }
    if (prov() === 'gemini') {
      const parts = [];
      for (const f of o.images || []) parts.push({ inline_data: { mime_type: 'image/jpeg', data: await b64(f) } });
      parts.push({ text: input });
      return parse(await gemini(parts, o.signal, key));
    }
    const content = [];
    for (const f of o.images || []) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await b64(f) } });
    content.push({ type: 'text', text: o.webSearch && !o.fetchOnly ? input + '\n\n검색으로 찾은 목록 페이지는 web_fetch 도구로 열어서, 그 안에 있는 차를 모두 적는다. 열리지 않는 페이지는 검색 결과에 보이는 내용만 쓴다.' : input });
    const messages = [{ role: 'user', content }];
    const body = { model: MODELS.claude, max_tokens: 16000, messages };
    if (o.webSearch) {
      const only = o.domains?.length ? { allowed_domains: o.domains } : {};
      body.tools = [
        { type: 'web_search_20250305', name: 'web_search', max_uses: 8, user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' }, ...only },
        { type: 'web_fetch_20250910', name: 'web_fetch', max_uses: o.fetchOnly ? 6 : 4, max_content_tokens: o.fetchOnly ? 6000 : 60000, ...only }
      ];
      if (o.fetchOnly) body.tools.shift();
    }
    let text = '';
    for (let i = 0; i < 6; i++) {
      let r;
      try { r = await call(body, o.signal, key); }
      catch (e) {
        // 페이지 열기나 사이트 제한이 막힌 경우에는 검색만으로 한 번 더 찾는다.
        if (e.code !== 'invalid_request' || !(body.tools?.length > 1) || i) throw e;
        body.tools = [body.tools[0]]; delete body.tools[0].allowed_domains;
        r = await call(body, o.signal, key);
      }
      const c = r.content || [];
      // 마지막 검색 뒤에 쓴 글만 답으로 본다.
      let last = -1; c.forEach((b, n) => { if (b.type !== 'text') last = n; });
      if (last >= 0) text = '';
      text += c.slice(last + 1).filter(b => b.type === 'text').map(b => b.text).join('');
      if (r.stop_reason !== 'pause_turn') {
        if (r.stop_reason === 'refusal') throw fail('refused', 'AI가 이 내용은 처리하지 않았습니다. 다른 글이나 사진으로 해 보세요.');
        return parse(text);
      }
      messages.push({ role: 'assistant', content: c });
    }
    throw fail('upstream_error', '찾는 데 너무 오래 걸려 멈췄습니다. 찾을 차를 하나로 줄여 다시 해 보세요.');
  };

  // 유료 키 요금이 나가므로 매일 자동 찾기는 이용자가 직접 켠다.
  window.__paid = true;
  window.claude = { use: async n => {
    if (n === 'db') { await open; await photosReady; return db; }
    return n === 'assets' ? assets : n === 'sample' ? sample : null;
  } };

  document.addEventListener('DOMContentLoaded', () => {
    const box = document.createElement('details'); box.id = 'aibox'; box.className = 'ab';
    box.innerHTML = `<summary>AI 연결 <span id="aist"></span></summary>
<p>엔카 같은 사이트의 매물을 자동으로 모으려면 Claude 키가 필요합니다. 공유한 캡처와 글을 정리하는 데는 구글 무료 키로도 됩니다.</p>
<label for="aiprov">연결할 AI</label><select id="aiprov"><option value="gemini">구글 Gemini (무료 키, 캡처·글 정리)</option><option value="claude">Claude (유료 키, 자동 매물 찾기까지)</option></select>
<p id="aiinfo"></p>
<label for="aikey">API 키</label><input id="aikey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false">
<div class="r" style="margin:10px 0"><button id="aisave">저장</button><button id="aidel">키 지우기</button><a id="ailink" target="_blank" rel="noopener">키 만들러 가기</a></div>`;
    document.querySelector('header .w').append(box);
    const $ = i => document.getElementById(i), NAME = { gemini: 'Gemini 연결됨', claude: 'Claude 연결됨' };
    const st = t => { $('aist').textContent = t || NAME[prov()] || '키 없이 사용 중'; document.body.classList.toggle('noauto', prov() !== 'claude'); };
    const info = () => {
      const g = $('aiprov').value === 'gemini';
      $('aiinfo').textContent = g
        ? '넣은 글과 사진이 Google로 전송됩니다. 무료 키로 보낸 내용은 Google이 제품 개선에 쓸 수 있으니 얼굴, 전화번호, 차량 번호는 가려 주세요. 만 18세 이상만 쓸 수 있습니다.'
        : '넣은 글과 사진, 찾을 차 이름이 Anthropic으로 전송됩니다. 쓴 만큼 본인 계정에 요금이 나오니 Claude Console에서 월 사용 한도를 정해 두세요.';
      $('ailink').href = g ? 'https://aistudio.google.com/apikey' : 'https://platform.claude.com/';
    };
    $('aiprov').value = get(PROV) || 'gemini'; $('aiprov').onchange = info; info(); st();
    $('aisave').onclick = () => {
      const k = $('aikey').value.trim(), p = $('aiprov').value;
      if (!/^[\w.-]{20,300}$/.test(k) || (p === 'claude') !== k.startsWith('sk-ant-')) return st('키가 고른 AI와 맞지 않습니다');
      put(PROV, p); put(KEY, k); $('aikey').value = ''; st();
    };
    $('aidel').onclick = () => { put(KEY, ''); $('aikey').value = ''; st(); };

    // 네이버 카페글 검색. 약관에 따라 받은 순서 그대로 보여 주고, 저장하거나 AI에 보내지 않는다.
    const nb = document.createElement('details'); nb.id = 'nvbox'; nb.className = 'ab';
    nb.innerHTML = `<summary>네이버 연결 <span id="nvst"></span></summary>
<p>띠띠빵빵 카페 글을 찾으려면 네이버 클라우드의 NAVER API HUB에서 받은 인증 정보가 필요합니다. 이 휴대폰에만 저장됩니다.</p>
<label for="nvid">Client ID</label><input id="nvid" autocomplete="off" autocapitalize="off" spellcheck="false">
<label for="nvsec">Client Secret</label><input id="nvsec" type="password" autocomplete="off" autocapitalize="off" spellcheck="false">
<div class="r" style="margin:10px 0"><button id="nvsave">저장</button><button id="nvdel">지우기</button><a href="https://www.ncloud.com/" target="_blank" rel="noopener">네이버 클라우드 열기</a></div>`;
    document.querySelector('header .w').append(nb);
    const tabBtn = document.createElement('button'); tabBtn.dataset.m = 'cafe'; tabBtn.textContent = '띠띠빵빵'; tabBtn.setAttribute('aria-pressed', 'false');
    document.querySelector('.mode').append(tabBtn);
    const bar = document.createElement('div'); bar.id = 'mcafe'; bar.hidden = true;
    bar.innerHTML = `<div class="r" id="nvcars"></div><div class="r" style="margin-top:8px"><input id="nvq" aria-label="검색어" style="flex:1 1 180px"><button class="go" id="nvgo">검색</button><select id="nvsort" aria-label="정렬"><option value="date">최신순</option><option value="sim">정확도순</option></select></div>`;
    $('min').after(bar);
    const box2 = document.createElement('section'); box2.id = 'cafe'; box2.hidden = true;
    box2.innerHTML = `<p class="s" id="nvinfo" role="status"></p><div id="nvlist"></div><button id="nvmore" hidden style="width:100%;margin:12px 0">더 보기</button>`;
    document.querySelector('main').prepend(box2);
    const hasNv = () => !!(get('nv_id') && get('nv_sec')), nst = t => { $('nvst').textContent = t || (hasNv() ? '연결됨' : '연결 안 됨'); };
    let cars = [], cur = '', start = 1, busy = false, seq = 0;
    const chips = () => { $('nvcars').replaceChildren(...cars.map(c => { const b = document.createElement('button'); b.textContent = c; b.onclick = () => ask(c); b.setAttribute('aria-pressed', String('띠띠빵빵 ' + c === cur)); return b; })); };
    db.doc('settings/main').onSnapshot(s => { cars = s.exists ? (s.data().cars || []) : []; chips(); }, () => {});
    // <b>만 살리고 나머지는 글자로만 넣는다.
    const plain = t => { const x = document.createElement('textarea'); x.innerHTML = String(t || '').replace(/</g, '&lt;'); return x.value; };
    const rich = (el, t) => { let on = false; for (const p of String(t || '').split(/(<\/?b>)/)) { if (p === '<b>') on = true; else if (p === '</b>') on = false; else if (p) { const x = plain(p); if (on) { const b = document.createElement('b'); b.textContent = x; el.append(b); } else el.append(x); } } };
    const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };
    async function hit(sort) {
      const url = 'https://naverapihub.apigw.ntruss.com/search/v1/cafearticle?' + new URLSearchParams({ query: cur, display: 20, start, sort });
      const headers = { 'X-NCP-APIGW-API-KEY-ID': get('nv_id'), 'X-NCP-APIGW-API-KEY': get('nv_sec') };
      let r;
      try {
        r = window.Capacitor?.nativePromise
          ? await window.Capacitor.nativePromise('CapacitorHttp', 'request', { url, method: 'GET', headers, params: {}, connectTimeout: 15000, readTimeout: 15000 })
          : await fetch(url, { headers }).then(async x => ({ status: x.status, data: await x.text() }));
      } catch { throw '인터넷 연결을 확인하고 다시 눌러 주세요.'; }
      let d = r.data; if (typeof d === 'string') try { d = JSON.parse(d); } catch { d = {}; }
      if (r.status === 200 && Array.isArray(d?.items)) return d;
      if (r.status === 400 && sort === 'date') return hit('sim');
      if (r.status === 401 || r.status === 403) throw 'Client ID나 Client Secret이 맞지 않습니다. 아래 ‘네이버 연결’에서 다시 넣어 주세요.';
      if (r.status === 429) throw '네이버 콘솔의 Application에서 ‘검색’ API를 골랐는지 확인하세요. 골라져 있다면 오늘 쓸 수 있는 횟수를 넘은 것입니다.';
      throw `네이버가 답하지 않았습니다(${r.status}). 잠시 뒤 다시 눌러 주세요.`;
    }
    async function load(more) {
      if (!hasNv()) { nb.open = true; $('nvinfo').textContent = '먼저 위쪽 ‘네이버 연결’에 Client ID와 Client Secret을 넣어 주세요.'; return; }
      const me = ++seq;
      if (!more) { start = 1; $('nvlist').replaceChildren(); }
      $('nvmore').hidden = true; $('nvinfo').textContent = '네이버에서 찾는 중입니다…';
      try {
        const d = await hit($('nvsort').value); if (me !== seq) return;
        $('nvlist').append(...d.items.map(o => {
          const a = el('article'), h = el('h3'), ok = /^https?:\/\//.test(o.link || ''), l = el(ok ? 'a' : 'span');
          if (ok) { l.href = o.link.replace(/^http:/, 'https:'); l.target = '_blank'; l.rel = 'noopener'; }
          rich(l, o.title); h.append(l); const p = el('p'); rich(p, o.description);
          a.append(h, el('p', 's', plain(o.cafename)), p); return a;
        }));
        start += 20;
        $('nvinfo').textContent = $('nvlist').children.length ? `네이버 검색 결과 · 카페글 · ‘${cur}’` : `‘${cur}’ 카페 글이 없습니다. 차 이름을 짧게 바꿔 보세요.`;
        $('nvmore').hidden = d.items.length < 20 || start > 181;
      } catch (e) { if (me === seq) $('nvinfo').textContent = typeof e === 'string' ? e : '결과를 보여 주지 못했습니다. 다시 눌러 주세요.'; }
    }
    function ask(c) { cur = '띠띠빵빵 ' + c; $('nvq').value = cur; chips(); load(); }
    const cafe = on => { document.body.classList.toggle('cafe', on); bar.hidden = box2.hidden = !on; if (on) { $('mweb').hidden = $('min').hidden = true; $('msg').textContent = ''; document.querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', String(b === tabBtn))); } };
    const openCafe = c => { cafe(true); if (c) ask(c); else if (!cur && cars[0]) ask(cars[0]); else if (!cur) $('nvinfo').textContent = '‘매물 찾기’에서 찾을 차를 먼저 추가하거나, 위에 검색어를 넣어 주세요.'; };
    tabBtn.onclick = () => openCafe();
    document.querySelectorAll('[data-m]').forEach(b => { if (b !== tabBtn) b.addEventListener('click', () => cafe(false)); });
    $('nvgo').onclick = () => { const v = $('nvq').value.trim(); if (v) { cur = v; chips(); load(); } };
    $('nvq').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) $('nvgo').click(); };
    $('nvsort').value = get('nv_sort') || 'date'; $('nvsort').onchange = () => { put('nv_sort', $('nvsort').value); if (cur) load(); };
    $('nvmore').onclick = () => load(true);
    $('nvsave').onclick = () => { const a = $('nvid').value.trim(), b = $('nvsec').value.trim(); if (!/^\S{5,200}$/.test(a) || !/^\S{5,300}$/.test(b)) return nst('두 칸을 모두 넣어 주세요'); put('nv_id', a); put('nv_sec', b); $('nvid').value = $('nvsec').value = ''; nst(); nb.open = false; if (cars[0]) openCafe(cars[0]); };
    $('nvdel').onclick = () => { put('nv_id', ''); put('nv_sec', ''); nst(); };
    nst();
    window.__canFind = () => prov() === 'claude';
    window.__noAI = c => {
      if (hasNv() && c?.[0]) return openCafe(c[c.length - 1]);
      box.open = true; $('msg').textContent = '엔카 등에서 자동으로 모으려면 아래 ‘AI 연결’에 Claude 키를, 띠띠빵빵 글을 찾으려면 ‘네이버 연결’에 키를 넣어 주세요.';
    };
    const share = window.__share; window.__share = (t, f) => { cafe(false); share(t, f); };
    window.__onBack = () => { if (document.body.classList.contains('cafe')) { document.querySelector('[data-m=web]').click(); return true; } return false; };
  });
})();
