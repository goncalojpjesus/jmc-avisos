/*
 * Universo JMC · camada de dados ("a única porta").
 *
 * O resto da app só conhece esta interface:
 *   JMCData.connect()                        -> Promise<Store>
 *   store.collection('memos'|'chat'|'salas') -> Query
 *   query.where(campo,'==',valor).orderBy(campo,'asc'|'desc').limit(n)
 *   query.onSnapshot(next, erro)             -> função para cancelar
 *   query.doc(id?)                           -> DocRef { id, set(obj), update(obj), delete() }
 *   store.doc('config/geral')                -> DocRef com onSnapshot(cb({exists,data()}))
 *   store.verifyCode('1234')                 -> Promise<nome|null>
 *
 * Mudar de fornecedor (Supabase na nuvem -> servidor próprio) = trocar só este ficheiro.
 * Os campos da app (camelCase, datas em milissegundos) são convertidos para as colunas SQL.
 */
(function (global) {
  'use strict';

  // ---------- mapeamento app <-> tabelas SQL ----------
  // tipo: s = texto, n = número, a = lista, ts = data (ms <-> ISO), j = objeto
  const MAP = {
    memos: { table: 'memos', order: { criadoEm: 'criado_em' }, f: {
      t: ['texto', 's'], p: ['prioridade', 's'], para: ['para', 'a'], pessoa: ['pessoa', 's'],
      de: ['de', 's'], deTxt: ['de_txt', 's'], escalaEm: ['escala_em', 'ts'], estado: ['estado', 's'],
      ate: ['ate', 'ts'], adiPor: ['adi_por', 's'], nAdi: ['n_adi', 'n'], adiMot: ['adi_mot', 's'],
      nota: ['nota', 's'], naoPor: ['nao_por', 's'], naoEm: ['nao_em', 'ts'],
      feitoPor: ['feito_por', 's'], feitoEm: ['feito_em', 'ts'], criadoEm: ['criado_em', 'ts'],
      tipo: ['tipo', 's'], link: ['link', 's'], clinica: ['clinica', 's'], ok: ['ok', 'b'], inc: ['incompleto', 'b'], concluidoEm: ['concluido_em', 'ts'], valores: ['valores', 'j'], por: ['por', 's'], hora: ['hora', 's'], anexos: ['anexos', 'j'] } },
    chat: { table: 'chat_messages', order: { em: 'enviado_em' }, f: {
      tid: ['tid', 's'], de: ['de', 's'], deTxt: ['de_txt', 's'], para: ['para', 's'], sala: ['sala', 's'],
      t: ['texto', 's'], em: ['enviado_em', 'ts'], editadoEm: ['editado_em', 'ts'], apagadoEm: ['apagado_em', 'ts'], anexo: ['anexo', 'j'], resposta: ['resposta', 'j'], reacoes: ['reacoes', 'j'], reenc: ['reencaminhada', 'b'] }, visto: true },
    salas: { table: 'room_assignments', textId: true, f: {
      medico: ['medico', 's'], clinica: ['clinica', 's'], sala: ['sala', 's'], dia: ['dia', 's'] } }
  };
  const iso = ms => (ms == null || ms === '' ? null : new Date(ms).toISOString());
  const ms = v => (v == null ? null : Date.parse(v));

  function toRow(name, obj) {
    const m = MAP[name], row = {};
    for (const k in obj) {
      if (k === 'visto' && m.visto) { row.visto_por = obj.visto ? obj.visto.por : null; row.visto_em = obj.visto ? iso(obj.visto.em) : null; continue; }
      const d = m.f[k]; if (!d) continue;
      row[d[0]] = d[1] === 'ts' ? (typeof obj[k] === 'number' ? iso(obj[k]) : null) : obj[k];
    }
    return row;
  }
  function fromRow(name, row) {
    const m = MAP[name], o = {};
    for (const k in m.f) { const d = m.f[k]; const v = row[d[0]]; if (v === undefined) continue; o[k] = d[1] === 'ts' ? ms(v) : v; }
    if (m.visto) o.visto = row.visto_em ? { por: row.visto_por, em: ms(row.visto_em) } : null;
    return o;
  }
  const uuid = () => (global.crypto && crypto.randomUUID ? crypto.randomUUID() :
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
  const snapDoc = (id, data) => ({ id, exists: data != null, data: () => data });

  // ================= Supabase (nuvem ou instalado no vosso servidor) =================
  function SupabaseStore(cfg) {
    const sb = global.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true } });
    const listeners = {}; // tabela -> Set(refetch)
    // Poupança de tráfego: nestas tabelas cada linha guarda a data da última alteração, por isso a lista completa só se lê
    // ao abrir; depois pedem-se só as linhas que mudaram e, de 30 em 30 minutos, só os números das linhas, para tirar
    // as que foram apagadas enquanto o tempo real esteve em baixo. O que a app recebe é igual.
    const ALTERADO = { memos: 'updated_at', chat_messages: 'updated_at' };
    const TUDO_MS = 1800000, FOLGA_MS = 5000;
    const channel = sb.channel('jmc-memo');
    ['memos', 'chat_messages', 'room_assignments', 'app_config'].forEach(t => {
      listeners[t] = new Set();
      channel.on('postgres_changes', { event: '*', schema: 'public', table: t }, p => listeners[t].forEach(fn => fn(p)));
    });
    let status = 'a ligar';
    channel.subscribe(s => { status = s; if (s === 'SUBSCRIBED') Object.values(listeners).forEach(set => set.forEach(fn => fn())); });
    // ao voltar à app (telefone tirado do bolso, outra app, rede de volta): atualiza logo, sem esperar pelo tempo real
    const refrescar = () => Object.values(listeners).forEach(set => set.forEach(fn => fn()));
    if (global.document) { document.addEventListener('visibilitychange', () => { if (!document.hidden) refrescar(); }); }
    if (global.addEventListener) { global.addEventListener('focus', refrescar); global.addEventListener('online', refrescar); global.addEventListener('pageshow', refrescar); }

    function query(name, spec) {
      const m = MAP[name];
      const api = {
        where: (f, op, v) => query(name, Object.assign({}, spec, { where: (spec.where || []).concat([[f, op, v]]) })),
        orderBy: (f, dir) => query(name, Object.assign({}, spec, { order: [f, dir || 'asc'] })),
        limit: n => query(name, Object.assign({}, spec, { limit: n })),
        doc: id => docRef(name, id),
        onSnapshot(next, err) {
          let timer = null, dead = false, ultimo = 0, completo = 0, verificado = 0, desde = null, falhou = false;
          const cache = new Map(); // id -> linha, tal como veio do servidor
          const inc = !(spec.where && spec.where.length) && ALTERADO[m.table];
          const ordCol = spec.order ? ((m.order && m.order[spec.order[0]]) || (m.f[spec.order[0]] || [spec.order[0]])[0]) : null;
          const desc = !!spec.order && spec.order[1] === 'desc';
          const cmp = (a, b) => { // mesma ordem do servidor: nulos no fim em ascendente, no início em descendente
            const x = a[ordCol], y = b[ordCol];
            if (x == null || y == null) return x == null && y == null ? 0 : ((x == null ? 1 : -1) * (desc ? -1 : 1));
            const tx = Date.parse(x), ty = Date.parse(y);
            const d = (isNaN(tx) || isNaN(ty)) ? (x > y ? 1 : x < y ? -1 : 0) : (tx - ty || (x > y ? 1 : x < y ? -1 : 0));
            return desc ? -d : d;
          };
          const emitir = () => {
            let rows = [...cache.values()];
            if (ordCol) rows.sort(cmp);
            if (spec.limit && rows.length > spec.limit) { rows.slice(spec.limit).forEach(r => cache.delete(String(r.id))); rows = rows.slice(0, spec.limit); }
            next({ docs: rows.map(r => snapDoc(String(r.id), fromRow(name, r))) });
          };
          const run = async () => {
            const agora = Date.now();
            const tudo = !inc || !completo || !desde || falhou;
            const soIds = !tudo && agora - verificado > TUDO_MS;
            ultimo = agora;
            let q = sb.from(m.table).select(soIds ? 'id' : '*');
            (spec.where || []).forEach(([f, op, v]) => { if (op !== '==') throw new Error('só ==');
              const d = m.f[f]; q = q.eq(d ? d[0] : f, v); });
            if (tudo || soIds) {
              if (ordCol) q = q.order(ordCol, { ascending: !desc });
              if (spec.limit) q = q.limit(spec.limit);
            } else q = q.gte(inc, new Date(Date.parse(desde) - FOLGA_MS).toISOString()).order(inc, { ascending: true }).limit(1000);
            const { data, error } = await q;
            if (dead) return;
            if (error) { falhou = true; err && err(error); return; }
            falhou = false;
            if (soIds) { // verificação de apagados: fica só o que o servidor ainda tem; se faltar cá alguma linha, lê tudo
              verificado = agora;
              const vivos = new Set(data.map(r => String(r.id)));
              [...cache.keys()].forEach(k => { if (!vivos.has(k)) cache.delete(k); });
              if (data.some(r => !cache.has(String(r.id)))) completo = 0;
              return run();
            }
            if (tudo) { cache.clear(); completo = verificado = agora; }
            else if (data.length >= 1000) completo = 0; // mudou muita coisa de uma vez: a seguir lê tudo
            data.forEach(r => { cache.set(String(r.id), r); if (inc && r[inc] && (!desde || Date.parse(r[inc]) > Date.parse(desde))) desde = r[inc]; });
            emitir();
          };
          const refetch = p => {
            // linha apagada: sai logo da lista, sem esperar pela leitura completa
            if (inc && p && p.eventType === 'DELETE' && p.old && p.old.id != null && cache.delete(String(p.old.id))) emitir();
            clearTimeout(timer); timer = setTimeout(run, 800);
          };
          listeners[m.table].add(refetch); run();
          // segurança extra: com o tempo real ligado só volta a ler de 5 em 5 minutos; se o tempo real cair, lê de 30 em 30 s (poupa tráfego no Supabase)
          const poll = setInterval(() => { if (status !== 'SUBSCRIBED' || Date.now() - ultimo > 300000) run(); }, 30000);
          return () => { dead = true; listeners[m.table].delete(refetch); clearInterval(poll); };
        }
      };
      return api;
    }
    function docRef(name, id) {
      const m = MAP[name]; id = id || uuid();
      return {
        id,
        async set(obj) { const row = toRow(name, obj); row.id = id; const { error } = await sb.from(m.table).upsert(row); if (error) throw error; },
        async update(obj) { const { error } = await sb.from(m.table).update(toRow(name, obj)).eq('id', id); if (error) throw error; },
        async delete() { const { error } = await sb.from(m.table).delete().eq('id', id); if (error) throw error; }
      };
    }
    function configDoc(id) {
      return {
        onSnapshot(cb, err) {
          const run = async () => { const { data, error } = await sb.from('app_config').select('data').eq('id', id).maybeSingle();
            if (error) { err && err(error); return; } cb(snapDoc(id, data ? data.data : null)); };
          listeners.app_config.add(run); run(); return () => listeners.app_config.delete(run);
        },
        async set(obj) { const { error } = await sb.from('app_config').upsert({ id, data: obj }); if (error) throw error; }
      };
    }
    return {
      kind: 'supabase', client: sb,
      status: () => status,
      collection: name => query(name, {}),
      doc: path => configDoc(path.split('/')[1]),
      // notificações no telefone: regista/retira este aparelho (endereço push + de quem é)
      async pushSave(sub, quem, aparelho) {
        const j = sub.toJSON ? sub.toJSON() : sub;
        const { error } = await sb.from('push_subs').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, quem, aparelho: aparelho || null, atualizado_em: new Date().toISOString() }, { onConflict: 'endpoint' });
        if (error) throw error;
      },
      async pushDel(endpoint) { await sb.from('push_subs').delete().eq('endpoint', endpoint); },
      async upload(file) {
        const ext = ((file.name || '').match(/\.([A-Za-z0-9]{1,8})$/) || [, 'bin'])[1].toLowerCase();
        const d = new Date(), path = d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + uuid() + '.' + ext;
        const { error } = await sb.storage.from('anexos').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
        if (error) throw error;
        return { path, nome: file.name || ('ficheiro.' + ext), tipo: file.type || '', tam: file.size || 0 };
      },
      async fileUrl(path, download) {
        const { data, error } = await sb.storage.from('anexos').createSignedUrl(path, 3600, download ? { download } : undefined);
        if (error) throw error; return data.signedUrl;
      },
      // código pessoal: primeiro a lista própria (staff); se não existir, os códigos do fecho de caixa / Executive Lab (os mesmos de sempre)
      async verifyCode(code) {
        try { const { data } = await sb.rpc('verify_code', { p_code: String(code) }); if (data) return data; } catch (e) {}
        const lab = (global.JMC_CONFIG && global.JMC_CONFIG.lab) || cfg.lab; if (!lab) return null;
        try {
          const r = await fetch(lab, { method: 'POST', body: JSON.stringify({ fn: 'login', args: [String(code)] }), redirect: 'follow' });
          const o = await r.json(), u = o && o.ok && o.r && o.r.ok && o.r.user;
          if (!u || !u.n) return null;
          const p = String(u.n).trim().split(/\s+/);
          return /^Dra?\.$/.test(p[0]) ? p[0] + ' ' + (p[1] || '') : p[0];
        } catch (e) { return null; }
      },
      async signIn(email, password) { const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error; }
    };
  }

  // ================= Memória (demonstração e testes, sem servidor) =================
  function MemoryStore(seed) {
    // JMC_SHARED (opcional): vários ecrãs da maquete partilham os mesmos dados em memória
    const sh = global.JMC_SHARED;
    const data = sh ? (sh.data = sh.data || { memos: new Map(), chat: new Map(), salas: new Map() }) : { memos: new Map(), chat: new Map(), salas: new Map() };
    const cfg = sh ? (sh.cfg = sh.cfg || new Map()) : new Map();
    const subs = sh ? (sh.subs = sh.subs || new Set()) : new Set();
    if (!sh || !sh.seeded) { (seed && seed(data, uuid)) || 0; if (sh) { sh.seeded = true; if (sh.extra) sh.extra(data, uuid); } }
    const emit = () => subs.forEach(fn => { try { fn(); } catch (e) { subs.delete(fn); } });
    function query(name, spec) {
      return {
        where: (f, op, v) => query(name, Object.assign({}, spec, { where: (spec.where || []).concat([[f, op, v]]) })),
        orderBy: (f, dir) => query(name, Object.assign({}, spec, { order: [f, dir || 'asc'] })),
        limit: n => query(name, Object.assign({}, spec, { limit: n })),
        doc: id => docRef(name, id),
        onSnapshot(next) {
          const run = () => {
            let rows = [...data[name].entries()].map(([id, o]) => ({ id, o }));
            (spec.where || []).forEach(([f, , v]) => { rows = rows.filter(r => r.o[f] === v); });
            if (spec.order) { const [f, d] = spec.order; rows.sort((a, b) => (a.o[f] > b.o[f] ? 1 : -1) * (d === 'desc' ? -1 : 1)); }
            if (spec.limit) rows = rows.slice(0, spec.limit);
            next({ docs: rows.map(r => snapDoc(r.id, Object.assign({}, r.o))) });
          };
          subs.add(run); setTimeout(run, 0); return () => subs.delete(run);
        }
      };
    }
    function docRef(name, id) {
      id = id || uuid();
      return { id,
        async set(o) { data[name].set(id, Object.assign({}, o)); emit(); },
        async update(o) { data[name].set(id, Object.assign({}, data[name].get(id), o)); emit(); },
        async delete() { data[name].delete(id); emit(); } };
    }
    return {
      kind: 'memoria', status: () => 'local',
      collection: name => query(name, {}),
      doc: path => { const id = path.split('/')[1]; return {
        onSnapshot(cb) { const run = () => cb(snapDoc(id, cfg.get(id) || null)); subs.add(run); setTimeout(run, 0); return () => subs.delete(run); },
        async set(o) { cfg.set(id, o); emit(); } }; },
      async pushSave() {}, async pushDel() {},
      async upload(file) { return { path: 'mem:' + URL.createObjectURL(file), nome: file.name, tipo: file.type, tam: file.size }; },
      async fileUrl(path) { return path.slice(4); },
      async verifyCode(code) { return ({ '1111': 'Ana', '2222': 'Beatriz', '3333': 'Joana', '4444': 'Mariana', '5555': 'Tânia' })[code] || null; }
    };
  }

  // ---------- ligação ----------
  // A configuração do servidor vem do "código de instalação" (guardado no aparelho) ou de config.js.
  function readInstall() {
    try { const raw = localStorage.getItem('jmc_install'); if (raw) return JSON.parse(raw); } catch (e) {}
    return global.JMC_CONFIG && global.JMC_CONFIG.url ? global.JMC_CONFIG : null;
  }
  function saveInstall(code) {
    // código de instalação = base64 de {"url","key","email","password"}
    const cfg = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
    if (!cfg.url || !cfg.key) throw new Error('Código de instalação inválido');
    localStorage.setItem('jmc_install', JSON.stringify(cfg));
    return cfg;
  }
  function msgErro(e) {
    const c = (e && (e.code || e.error_code)) || '', m = (e && e.message) || '';
    if (c === 'invalid_credentials' || /Invalid login/i.test(m)) return 'Email ou palavra-passe errados.';
    if (c === 'email_not_confirmed' || /not confirmed/i.test(m)) return 'A conta ainda não está confirmada no Supabase (Authentication → Users).';
    if (c === 'login') return 'falta iniciar sessão neste aparelho. Abra ⚙︎ Definições → Ligação ao servidor.';
    if (/fetch|network|Failed/i.test(m)) return 'Sem internet ou servidor indisponível.';
    return m || 'Erro desconhecido.';
  }
  // Inicia sessão com email + palavra-passe. Guarda só o endereço e o email; a palavra-passe não fica no aparelho
  // (a sessão renova-se sozinha).
  async function login(email, password) {
    const base = (global.JMC_CONFIG && global.JMC_CONFIG.url) ? global.JMC_CONFIG : readInstall();
    if (!base || !base.url || !base.key) throw new Error('Falta a configuração do servidor (config.js).');
    const sb = global.supabase.createClient(base.url, base.key, { auth: { persistSession: true, autoRefreshToken: true } });
    const { error } = await sb.auth.signInWithPassword({ email: String(email).trim(), password: String(password) });
    if (error) throw error;
    localStorage.setItem('jmc_install', JSON.stringify({ url: base.url, key: base.key, email: String(email).trim() }));
    return true;
  }
  async function connect(opts) {
    const cfg = readInstall();
    if (!cfg || !global.supabase) return MemoryStore(opts && opts.seed);
    const store = SupabaseStore(cfg);
    const { data } = await store.client.auth.getSession();
    if (!data.session) {
      if (cfg.email && cfg.password) await store.signIn(cfg.email, cfg.password);
      else { const e = new Error('login'); e.code = 'login'; throw e; }
    }
    return store;
  }

  global.JMCData = { connect, login, msgErro, memory: seed => MemoryStore(seed), saveInstall, readInstall, MAP, toRow, fromRow };
})(window);
