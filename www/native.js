// 휴대폰 앱에서 claude.ai 대신 쓰는 저장소와 AI 연결. 매물은 기기 안(IndexedDB)에만 저장된다.
(() => {
  const KEY = 'ai_key', PROV = 'ai_prov', MODELS = { gemini: 'gemini-3.5-flash-lite', claude: 'claude-sonnet-5-6' };
  const get = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const put = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} };

  const open = new Promise((ok, no) => {
    const r = indexedDB.open('house', 1);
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
      throw fail('no_key', '사진 분석에는 AI 키가 필요합니다. 위쪽 ‘AI 연결’에서 구글 무료 키를 넣을 수 있습니다.');
    }
    if (prov() === 'gemini') {
      const parts = [];
      for (const f of o.images || []) parts.push({ inline_data: { mime_type: 'image/jpeg', data: await b64(f) } });
      parts.push({ text: input });
      return parse(await gemini(parts, o.signal, key));
    }
    const content = [];
    for (const f of o.images || []) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await b64(f) } });
    content.push({ type: 'text', text: input });
    const messages = [{ role: 'user', content }];
    const body = { model: MODELS.claude, max_tokens: 16000, messages };
    if (o.webSearch) body.tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 8, user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' }, ...(o.domains?.length ? { allowed_domains: o.domains } : {}) }];
    let text = '';
    for (let i = 0; i < 4; i++) {
      let r;
      try { r = await call(body, o.signal, key); }
      catch (e) {
        // 검색을 막아 둔 사이트가 섞이면 사이트 제한 없이 한 번 더 찾는다.
        if (e.code !== 'invalid_request' || !body.tools?.[0].allowed_domains) throw e;
        delete body.tools[0].allowed_domains;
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
    throw fail('upstream_error', '찾는 데 너무 오래 걸려 멈췄습니다. 지역을 줄여 다시 해 보세요.');
  };

  window.claude = { use: async n => {
    if (n === 'db') { await open; await photosReady; return db; }
    return n === 'assets' ? assets : n === 'sample' ? sample : null;
  } };

  document.addEventListener('DOMContentLoaded', () => {
    const box = document.createElement('details'); box.id = 'aibox';
    box.innerHTML = `<summary>AI 연결 <span id="aist"></span></summary>
<p>키가 없어도 모두의 AI로 매물 찾기, 글 정리, 지도, 조건 비교를 무료로 쓸 수 있습니다. 사진 분석을 앱 안에서 하려면 아래에서 하나를 연결하세요.</p>
<label for="aiprov">연결할 AI</label><select id="aiprov"><option value="gemini">구글 Gemini (무료 키, 글·사진 분석)</option><option value="claude">Claude (유료 키, 글·사진 분석과 자동 매물 찾기)</option></select>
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
        : '넣은 글과 사진, 고른 지역과 조건이 Anthropic으로 전송됩니다. 쓴 만큼 본인 계정에 요금이 나옵니다.';
      $('ailink').href = g ? 'https://aistudio.google.com/apikey' : 'https://platform.claude.com/';
    };
    $('aiprov').value = get(PROV) || 'gemini'; $('aiprov').onchange = info; info(); st();
    $('aisave').onclick = () => {
      const k = $('aikey').value.trim(), p = $('aiprov').value;
      if (!/^[\w.-]{20,300}$/.test(k) || (p === 'claude') !== k.startsWith('sk-ant-')) return st('키가 고른 AI와 맞지 않습니다');
      put(PROV, p); put(KEY, k); $('aikey').value = ''; st();
    };
    $('aidel').onclick = () => { put(KEY, ''); $('aikey').value = ''; st(); };
  });
})();
