/* «Mostrar ao Claude» — botão discreto nas apps da Jesus Mar Couto.
   Só aparece num aparelho depois de a supervisão (Dr. Gonçalo / Dra. Catarina) entrar com o código pessoal:
   atalho Ctrl+Shift+K (Cmd+Shift+K no Mac) ou endereço com ?claude=1.
   Envia para a API JMC (Supabase): a página, a nota, o texto do ecrã, os campos preenchidos e uma imagem do ecrã. */
(function () {
  if (window.__jmcClaudeBotao) return; window.__jmcClaudeBotao = true;
  const API = 'https://piudosbhockofrtiieig.supabase.co/functions/v1/jmc-api';
  const K = 'jmc_api_sessao';
  const ler = () => { try { return JSON.parse(localStorage.getItem(K) || 'null'); } catch (e) { return null; } };
  const gravar = (s) => { try { s ? localStorage.setItem(K, JSON.stringify(s)) : localStorage.removeItem(K); } catch (e) {} };
  const chamar = async (fn, payload, token) => {
    const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fn, payload, token }) });
    const o = await r.json().catch(() => ({ ok: false, erro: 'Sem resposta do servidor.' }));
    if (!o.ok && o.auth) gravar(null);
    if (!o.ok) throw new Error(o.erro || 'Erro.');
    return o.r;
  };

  const css = `
  #jmcCl{position:fixed;left:14px;bottom:14px;z-index:2147482000;font:500 13px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
  #jmcCl .b{display:flex;align-items:center;gap:7px;padding:8px 12px;border:0;border-radius:999px;background:rgba(31,42,46,.88);color:#fff;cursor:pointer;
    box-shadow:0 6px 20px rgba(0,0,0,.18);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);opacity:.82;transition:opacity .15s,transform .15s}
  #jmcCl .b:hover{opacity:1;transform:translateY(-1px)}
  #jmcCl .b i{width:8px;height:8px;border-radius:50%;background:#C6A755;display:inline-block}
  #jmcClM{position:fixed;inset:0;z-index:2147482001;background:rgba(20,24,28,.45);display:flex;align-items:center;justify-content:center;padding:16px;
    font:14px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#1d1d1f}
  #jmcClM .c{background:#fff;border-radius:16px;width:min(440px,100%);padding:20px;box-shadow:0 24px 60px rgba(0,0,0,.25)}
  #jmcClM h3{margin:0 0 4px;font-size:17px;font-weight:600}
  #jmcClM p{margin:0 0 12px;color:#6e6e73;font-size:12.5px}
  #jmcClM textarea,#jmcClM input[type=password]{width:100%;box-sizing:border-box;border:1px solid #d2d2d7;border-radius:10px;padding:10px;font:inherit}
  #jmcClM textarea{min-height:96px;resize:vertical}
  #jmcClM label{display:flex;gap:8px;align-items:center;margin:10px 0 0;font-size:13px;color:#3a3a3c}
  #jmcClM .r{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}
  #jmcClM button{border:0;border-radius:10px;padding:9px 16px;font:600 14px inherit;cursor:pointer}
  #jmcClM .x{background:#f2f2f7;color:#1d1d1f}#jmcClM .ok{background:#1f2a2e;color:#fff}
  #jmcClM .e{color:#a1382b;font-size:12.5px;min-height:16px;margin-top:8px}
  #jmcClT{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147482002;background:rgba(31,42,46,.94);color:#fff;
    padding:10px 16px;border-radius:12px;font:13px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.2)}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const toast = (t, ms) => { let e = document.getElementById('jmcClT'); if (!e) { e = document.createElement('div'); e.id = 'jmcClT'; document.body.appendChild(e); }
    e.textContent = t; e.style.display = 'block'; clearTimeout(e._h); e._h = setTimeout(() => e.style.display = 'none', ms || 4000); };
  const modal = (html) => { const m = document.createElement('div'); m.id = 'jmcClM'; m.innerHTML = '<div class="c">' + html + '</div>';
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); }); document.body.appendChild(m); return m; };

  function botao() {
    if (document.getElementById('jmcCl')) return;
    const w = document.createElement('div'); w.id = 'jmcCl';
    w.innerHTML = '<button class="b" type="button" title="Enviar esta página ao Claude"><i></i>Mostrar ao Claude</button>';
    w.querySelector('button').onclick = enviar; document.body.appendChild(w);
  }

  function entrar() {
    const m = modal('<h3>Mostrar ao Claude</h3><p>Só para a supervisão. Introduza o seu código pessoal (pedido uma vez neste aparelho).</p>' +
      '<input type="password" inputmode="numeric" autocomplete="off"><div class="e"></div><div class="r"><button class="x">Cancelar</button><button class="ok">Entrar</button></div>');
    const i = m.querySelector('input'), e = m.querySelector('.e'); setTimeout(() => i.focus(), 50);
    const go = async () => { e.textContent = 'A verificar…';
      try { const r = await chamar('login', { codigo: i.value.trim(), aparelho: navigator.platform || '' });
        if (r.papel !== 'supervisor') { await chamar('logout', {}, r.token).catch(() => {}); e.textContent = 'Este botão é só para a supervisão.'; return; }
        gravar({ token: r.token, nome: r.nome }); m.remove(); botao(); toast('Botão «Mostrar ao Claude» ativo neste aparelho.');
      } catch (err) { e.textContent = err.message; } };
    m.querySelector('.ok').onclick = go; i.onkeydown = (ev) => { if (ev.key === 'Enter') go(); }; m.querySelector('.x').onclick = () => m.remove();
  }

  function campos() {
    const o = {};
    document.querySelectorAll('input,select,textarea').forEach((el) => {
      const k = el.id || el.name; if (!k || el.closest('#jmcClM')) return;
      if (el.type === 'password' || el.type === 'file' || /pin|codigo|code|token|senha|pass/i.test(k)) return;
      const v = (el.type === 'checkbox' || el.type === 'radio') ? el.checked : el.value;
      if (v === '' || v === false) return; o[k] = typeof v === 'string' ? v.slice(0, 500) : v;
    });
    return o;
  }
  let _h2c = null;
  const h2c = () => _h2c || (_h2c = new Promise((ok, ko) => { if (window.html2canvas) return ok(window.html2canvas);
    const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
    s.onload = () => ok(window.html2canvas); s.onerror = () => { _h2c = null; ko(new Error('Sem imagem do ecrã')); }; document.head.appendChild(s); }));
  async function imagem() {
    const f = await h2c(); const esc = Math.min(1, 1600 / Math.max(1, window.innerWidth));
    const c = await f(document.body, { x: window.scrollX, y: window.scrollY, width: window.innerWidth, height: window.innerHeight, scale: esc * (window.devicePixelRatio > 1 ? 1.5 : 1),
      logging: false, useCORS: true, ignoreElements: (el) => el.id === 'jmcCl' || el.id === 'jmcClM' || el.id === 'jmcClT' });
    return c.toDataURL('image/jpeg', 0.7);
  }

  function enviar() {
    const s = ler(); if (!s) return entrar();
    const m = modal('<h3>Mostrar ao Claude</h3><p>' + (document.title || location.pathname).replace(/[<>&]/g, '') + '</p>' +
      '<div style="position:relative"><textarea placeholder="O que quer que eu veja? Escreva ou carregue no micro e fale…" style="padding-right:52px"></textarea>' +
      '<button type="button" class="mic" title="Ditar por voz" style="position:absolute;right:8px;bottom:10px;width:36px;height:36px;padding:0;border-radius:50%;background:#f2f2f7;display:flex;align-items:center;justify-content:center">' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1f2a2e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8"/></svg></button></div>' +
      '<label><input type="checkbox" checked> Incluir imagem do ecrã</label><div class="e"></div>' +
      '<div class="r"><button class="x">Cancelar</button><button class="ok">Enviar</button></div>');
    const t = m.querySelector('textarea'), cb = m.querySelector('input[type=checkbox]'), e = m.querySelector('.e'), ok = m.querySelector('.ok');
    setTimeout(() => t.focus(), 50);
    /* ditado por voz (português de Portugal); se o browser não tiver, explica como usar o ditado do sistema */
    const mic = m.querySelector('.mic'); const SR = window.SpeechRecognition || window.webkitSpeechRecognition; let rec = null, base = '';
    const parar = () => { if (rec) { try { rec.stop(); } catch (x) {} } };
    mic.onclick = () => {
      if (rec) return parar();
      if (!SR) { e.style.color = '#6e6e73'; e.textContent = 'Este aparelho não tem ditado no browser. No Mac carregue duas vezes na tecla Fn (ou 🎤) para ditar; no telemóvel use o micro do teclado.'; t.focus(); return; }
      rec = new SR(); rec.lang = 'pt-PT'; rec.continuous = true; rec.interimResults = true;
      base = t.value ? t.value.replace(/\s*$/, ' ') : '';
      rec.onresult = (ev) => { let fin = '', tmp = ''; for (let i = 0; i < ev.results.length; i++) { const r = ev.results[i]; (r.isFinal ? (fin += r[0].transcript) : (tmp += r[0].transcript)); }
        t.value = base + fin + tmp; };
      rec.onerror = (ev) => { e.style.color = '#a1382b'; e.textContent = ev.error === 'not-allowed' ? 'O micro não foi autorizado neste aparelho.' : 'O ditado parou (' + ev.error + '). Pode escrever ou tentar outra vez.'; };
      rec.onend = () => { rec = null; mic.style.background = '#f2f2f7'; mic.querySelector('svg').setAttribute('stroke', '#1f2a2e'); if (e.textContent === 'A ouvir… fale à vontade; carregue outra vez no micro para parar.') e.textContent = ''; };
      try { rec.start(); mic.style.background = '#C6A755'; mic.querySelector('svg').setAttribute('stroke', '#fff'); e.style.color = '#6e6e73'; e.textContent = 'A ouvir… fale à vontade; carregue outra vez no micro para parar.'; }
      catch (x) { rec = null; e.textContent = 'Não foi possível ligar o micro.'; }
    };
    m.querySelector('.x').onclick = () => { parar(); m.remove(); };
    ok.onclick = async () => {
      parar();
      ok.disabled = true; e.style.color = '#6e6e73'; e.textContent = 'A preparar…';
      try {
        m.style.visibility = 'hidden'; let img = '';
        if (cb.checked) { try { img = await imagem(); } catch (x) { img = ''; } }
        m.style.visibility = 'visible'; e.textContent = 'A enviar…';
        const app = (location.pathname.split('/').filter(Boolean).slice(1).join('/') || 'avisos');
        const sel = String(window.getSelection ? window.getSelection() : '').slice(0, 5000);
        const r = await chamar('claude.partilhar', { app, url: location.href, titulo: document.title, nota: t.value.trim(),
          texto: (document.body.innerText || '').slice(0, 200000), contexto: { campos: campos(), selecao: sel, ecra: [window.innerWidth, window.innerHeight] }, imagem: img }, s.token);
        m.remove(); toast('Enviado ✓  Diga ao Claude: «vê o que te mandei» (n.º ' + r.id + ')', 6000);
      } catch (err) { m.style.visibility = 'visible'; ok.disabled = false; e.style.color = '#a1382b'; e.textContent = err.message; if (!ler()) { m.remove(); entrar(); } }
    };
  }

  const iniciar = () => {
    if (ler()) botao();
    if (new URLSearchParams(location.search).get('claude') === '1' && !ler()) entrar();
    document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'K' || e.key === 'k')) { e.preventDefault(); ler() ? enviar() : entrar(); } });
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', iniciar) : iniciar();
})();
