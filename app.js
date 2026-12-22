import * as L from './logica.js';
import { sincronizar, conferirRepo } from './github.js';

const $ = (id) => document.getElementById(id);
const CHAVE = { dados: 'contracoes:dados', andamento: 'contracoes:andamento', cfg: 'contracoes:cfg' };

// ---------- guardar no celular ----------

function lerJson(chave) {
  try {
    return JSON.parse(localStorage.getItem(chave));
  } catch {
    return null;
  }
}
const lerDados = () => L.limpar(lerJson(CHAVE.dados));
const lerAndamento = () => {
  const t = Number(localStorage.getItem(CHAVE.andamento));
  return t > 0 && t <= Date.now() ? t : null;
};

let dados = lerDados();
let andamento = lerAndamento(); // início da contração que está rolando
let cfg = { regra: 5, repo: '', token: '', ...lerJson(CHAVE.cfg) };

function gravar(chave, valor) {
  try {
    if (valor === null) localStorage.removeItem(chave);
    else localStorage.setItem(chave, typeof valor === 'string' ? valor : JSON.stringify(valor));
    return true;
  } catch {
    torrada('O celular não deixou salvar. Libere espaço e tente de novo.');
    return false;
  }
}

function salvarDados(novos) {
  dados = novos;
  gravar(CHAVE.dados, dados);
  desenhar();
  agendarCopia(1500);
}
// Sempre mais novo que o que já existe, mesmo com o relógio de um celular atrasado.
const novoMod = (antigo) => Math.max(Date.now(), (antigo?.mod ?? 0) + 1);
const mudarItem = (item) => salvarDados(L.juntar(dados, {
  itens: [{ ...item, mod: novoMod(dados.itens.find((c) => c.id === item.id)) }],
}));

// ---------- começou / passou ----------

let ultimoToque = 0;
let tela = null;

function tocar() {
  const agora = Date.now();
  if (agora - ultimoToque < 700) return; // toque duplo sem querer
  ultimoToque = agora;
  navigator.vibrate?.(40);
  if (andamento) terminar(agora);
  else comecar(agora);
}

function comecar(t) {
  andamento = t;
  gravar(CHAVE.andamento, String(t));
  esconderTorrada();
  desenhar();
  segurarTela();
}

function parar() {
  andamento = null;
  gravar(CHAVE.andamento, null);
  tela?.release().catch(() => {});
  tela = null;
}

function terminar(agora) {
  const ini = andamento;
  const item = { id: `${ini}-${Math.random().toString(36).slice(2, 7)}`, ini, fim: agora, mod: agora };
  parar();
  salvarDados(L.juntar(dados, { itens: [item] }));
  if (agora - ini > L.DURACAO_MAX) {
    editar(item, 'Passou de 3 min. Se esqueceu de parar, ajuste quanto durou de verdade.');
    return;
  }
  torrada(`Salva: ${L.fmt(agora - ini)}`, 'Ainda não passou', () => {
    mudarItem({ ...item, del: true });
    comecar(ini);
  });
}

async function segurarTela() {
  try {
    if (andamento && !tela && document.visibilityState === 'visible') {
      const trava = await navigator.wakeLock?.request('screen');
      if (!trava) return;
      if (!andamento) return void trava.release();
      tela = trava;
      trava.addEventListener('release', () => { if (tela === trava) tela = null; });
    }
  } catch { /* sem trava de tela o app segue igual: o tempo conta pelo relógio */ }
}

// ---------- tela ----------

const firmeza = (a) => L.fmt(Math.floor(a.firme / L.MIN) * L.MIN).replace(/min00$/, ' min');

// [título, frase]
const TEXTO_FASE = {
  vazio: () => ['Tudo calmo por aqui', 'Quando a contração vier, toque na lua.'],
  medindo: (a) => ['Medindo o ritmo', a.medias.n === 2 ? 'Falta mais 1 pra estimar a fase.' : 'Faltam mais 2 pra estimar a fase.'],
  parou: (a) => [`Ritmo parado há ${L.fmt(a.desdeUltima)}`, 'É comum parar e voltar.'],
  latente: (a) => ['O corpo está se preparando', {
    curtas: 'Estão próximas, mas ainda curtas. Descanse.',
    espacadas: 'Já duram bem, mas ainda espaçadas. Descanse.',
  }[a.detalhe] || 'Descanse e beba água.'],
  ativa: (a) => [
    a.firme >= 5 * L.MIN ? `Ritmo firme há ${firmeza(a)}` : 'Longas e próximas',
    'Deixe tudo pronto pra sair.',
  ],
  transicao: () => ['Muito próximas e longas', 'É a parte mais intensa, e a mais curta.'],
  expulsiva: () => ['O bebê está chegando', ''],
};

const AVISO = {
  empurrar: () => ['Vá agora', 'Se não der tempo de chegar à maternidade, ligue 192.'],
  bolsa: () => [
    'Bolsa rompeu: ligue pra equipe',
    `Foi às ${L.hora(dados.sinais.bolsa.mod)}. É hora de ir, mesmo sem contração. Conte a cor do líquido.`,
  ],
  transicao: () => ['Hora de ir pra maternidade', 'Já estão muito próximas. Não espere completar 1 h.'],
  regra: (a) => ['Hora de ir pra maternidade', `Ritmo firme há ${firmeza(a)}: a cada ${L.fmt(a.medias.intervalo)}, durando ${L.fmt(a.medias.duracao)}.`],
  leve: () => ['Ligue pra equipe', 'Já faz 1 h de contrações regulares. Pergunte se é hora de ir.'],
};

function por(el, texto) {
  if (el.textContent !== texto) el.textContent = texto;
}

function numero(el, texto) {
  if (el.dataset.t === texto) return;
  el.dataset.t = texto;
  el.replaceChildren(
    ...texto.split(/([a-z]+)/).filter(Boolean).map((p) => {
      if (!/[a-z]/.test(p)) return p;
      const s = document.createElement('small');
      s.textContent = p;
      return s;
    }),
  );
}

let analise;

function desenhar() {
  const agora = Date.now();
  const a = (analise = L.analisar(dados, agora, cfg.regra));

  const [titulo, frase] = TEXTO_FASE[a.fase](a);
  por($('fase-titulo'), titulo);
  por($('fase-texto'), frase);
  for (const el of $('fases').children) {
    const atual = el.dataset.fase === a.fase;
    el.className = atual ? 'atual' : '';
    if (atual) el.setAttribute('aria-current', 'step');
    else el.removeAttribute('aria-current');
  }

  $('medias').hidden = !a.medias.n || a.fase === 'expulsiva';
  numero($('media-intervalo'), L.fmt(a.medias.intervalo));
  numero($('media-duracao'), L.fmt(a.medias.duracao));

  // O aviso toma o lugar do recado da fase: uma mensagem por vez.
  $('aviso').hidden = !a.aviso;
  $('recado-calmo').hidden = !!a.aviso;
  if (a.aviso) {
    const [t, texto] = AVISO[a.aviso.motivo](a);
    por($('aviso-titulo'), t);
    por($('aviso-texto'), texto);
    $('aviso-192').hidden = a.aviso.motivo !== 'empurrar';
  }

  for (const k of ['bolsa', 'empurrar']) {
    $(`sinal-${k}`).setAttribute('aria-pressed', String(!!dados.sinais[k]?.v));
  }
  desenharMar(a, agora);
  desenharLista(a);
  bater();
}

const svg = (tag, attrs, ...filhos) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...filhos);
  return el;
};

/** Lua com a fração `f` acesa. No Brasil a crescente acende pela esquerda. */
function lua(f) {
  const rx = Math.abs(1 - 2 * f) * 12;
  return svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    svg('circle', { class: 'noite', cx: 12, cy: 12, r: 12 }),
    svg('path', { class: 'dia', d: `M12 0A12 12 0 0 0 12 24A${rx} 12 0 0 ${f < 0.5 ? 1 : 0} 12 0Z` }));
}
for (const el of document.querySelectorAll('[data-lua]')) el.append(lua(Number(el.dataset.lua)));

/** O mar é o gráfico da última hora: cada contração é uma onda, mais alta quanto mais durou. */
function desenharMar(a, agora) {
  const el = $('mar');
  const W = el.clientWidth;
  const H = el.clientHeight;
  if (!W || !H) return;
  const NIVEL = 60; // onde fica a água parada
  const BORDA = 16;
  const escala = Math.min(2.4, Math.max(1, W / 420));
  const pontos = a.lista
    .filter((c) => c.fim > agora - L.HORA)
    .map((c) => ({
      x: W - BORDA - ((agora - (c.ini + c.fim) / 2) / L.HORA) * (W - 2 * BORDA),
      d: Math.min(c.fim - c.ini, 100 * L.SEG) / (60 * L.SEG),
    }));
  // Largura e altura saem da distância entre elas, pra parecer água e não serrote.
  const vaos = pontos.slice(1).map((p, i) => p.x - pontos[i].x).sort((p, q) => p - q);
  const vao = vaos[Math.floor(vaos.length / 2)] ?? 60;
  const s1 = Math.min(11 * escala, Math.max(4, vao * 0.3));
  const h1 = Math.min(15 * escala, Math.max(7, vao * 0.4));
  const s2 = 17 * escala; // cada uma também levanta a água em volta: ritmo apertado, mar mais alto
  const h2 = Math.min(8, 5 * escala);
  let caminho = `M0 ${H}`;
  for (let x = 0; x <= W + 2; x += 2) {
    let y = NIVEL + Math.sin(x / 38) * 2 + Math.sin(x / 17 + 2);
    for (const p of pontos) {
      const z = x - p.x;
      if (Math.abs(z) > s2 * 4) continue;
      y -= p.d * (h1 * Math.exp(-(z * z) / (2 * s1 * s1)) + h2 * Math.exp(-(z * z) / (2 * s2 * s2)));
    }
    caminho += `L${x} ${Math.max(1, y).toFixed(1)}`;
  }
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  el.replaceChildren(svg('path', { d: `${caminho}V${H}Z` }));
}

let listaFeita = null;

function desenharLista(a) {
  // Todas as não apagadas, inclusive a repetida que as contas ignoram: dá pra apagar aqui.
  const todas = dados.itens.filter((c) => !c.del);
  const cara = JSON.stringify(todas) + new Date().toDateString();
  if (cara === listaFeita) return;
  listaFeita = cara;

  const contam = new Map(a.lista.map((c, i) => [c.id, i]));
  const nos = [];
  let diaAtual = '';
  for (const c of [...todas].reverse()) {
    const d = new Date(c.ini).toDateString();
    if (d !== diaAtual) {
      diaAtual = d;
      const h = document.createElement('h3');
      h.textContent = d === new Date().toDateString()
        ? 'Hoje'
        : new Date(c.ini).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
      nos.push(h);
    }
    const i = contam.get(c.id);
    const ant = i > 0 ? a.lista[i - 1] : null;
    const durou = c.fim - c.ini;
    const estranha = durou > L.DURACAO_MAX;
    const parte = (tag, classe, ...f) => {
      const n = document.createElement(tag);
      n.className = classe;
      n.append(...f);
      return n;
    };
    const depois = i === undefined ? 'repetida' : ant ? L.fmt(c.ini - ant.ini) : 'primeira';
    const duracaoTxt = estranha ? `${L.fmt(durou)}, confira` : L.fmt(durou);
    const barra = svg('svg', { 'aria-hidden': 'true' },
      svg('rect', { width: `${Math.min(100, Math.max(6, durou / 1200))}%`, height: 14, rx: 7 }));
    const linha = parte('button', estranha ? 'linha confira' : 'linha',
      parte('span', 'quando', L.hora(c.ini)),
      parte('span', 'barrinha', parte('b', '', duracaoTxt), ...(estranha ? [] : [barra])),
      parte('span', 'depois', depois));
    linha.type = 'button';
    linha.setAttribute('aria-label', `${L.hora(c.ini)}, durou ${duracaoTxt}, ${ant ? `intervalo ${depois}` : depois}. Corrigir`);
    linha.addEventListener('click', () => editar(c));
    nos.push(linha);
  }
  if (!nos.length) {
    const p = document.createElement('p');
    p.className = 'vazio';
    p.textContent = 'Nenhuma contração ainda. Elas aparecem aqui, e um toque corrige ou apaga.';
    nos.push(p);
  }
  $('cabeca-lista').hidden = !todas.length;
  $('lista').replaceChildren(...nos);
}

/** Só o que muda a cada segundo. */
function bater() {
  const agora = Date.now();
  const correndo = !!andamento;
  document.documentElement.classList.toggle('correndo', correndo);
  $('painel').inert = correndo;
  document.querySelector('.fundo').inert = correndo;
  $('cancelar').hidden = !correndo;
  $('dica').hidden = !correndo;
  document.querySelector('meta[name=theme-color]').content = correndo ? '#b13553' : '#250b1c';
  if (correndo) {
    const t = agora - andamento;
    const texto = L.relogio(t);
    por($('botao-grande'), texto);
    $('botao-grande').classList.toggle('longo', texto.length > 5);
    por($('botao-baixo'), 'contração');
    por($('dica'), t > 2.5 * L.MIN
      ? 'Já passou? Toque na tela. Se esqueceu de parar, dá pra corrigir em seguida.'
      : 'Toque em qualquer lugar quando passar');
    // Uma volta na lua por minuto.
    $('volta').style.strokeDasharray = `${((t / 1000) % 60).toFixed(1)} 60`;
  } else {
    const desde = analise?.ultima ? agora - analise.ultima.ini : null;
    por($('botao-grande'), 'Começou');
    $('botao-grande').classList.remove('longo');
    por($('botao-baixo'), desde !== null && desde <= L.PAUSA_MAX ? `última há ${L.relogio(desde)}` : 'toque aqui');
  }
}

let relogioTorrada;
function torrada(texto, acao, fazer) {
  const el = $('torrada');
  const b = el.querySelector('button');
  el.querySelector('span').textContent = texto;
  b.hidden = !acao;
  b.textContent = acao || '';
  b.onclick = () => { esconderTorrada(); fazer?.(); };
  // Com uma folha aberta, só o que está dentro dela aparece e aceita toque.
  ([...document.querySelectorAll('dialog[open]')].at(-1) || document.body).append(el);
  el.hidden = false;
  clearTimeout(relogioTorrada);
  relogioTorrada = setTimeout(esconderTorrada, acao ? 8000 : 4000);
}
function esconderTorrada() {
  clearTimeout(relogioTorrada);
  $('torrada').hidden = true;
}

// ---------- corrigir / anotar ----------

let editando = null;
let duracao = 0; // segundos

const praCampo = (t) => new Date(t - new Date(t).getTimezoneOffset() * L.MIN).toISOString().slice(0, 19);

function editar(item, nota) {
  const nova = !item;
  const costuma = Math.round((L.analisar(dados, Date.now()).medias.duracao ?? 60_000) / 5000) * 5;
  editando = item || { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, ini: Date.now() - 5 * L.MIN };
  duracao = nova || nota ? costuma : Math.round((item.fim - item.ini) / 1000);
  por($('t-editar'), nova ? 'Anotar uma esquecida' : 'Corrigir contração');
  $('editar-nota').hidden = !nota;
  por($('editar-nota'), nota || '');
  $('editar-inicio').value = praCampo(editando.ini);
  $('apagar').hidden = nova;
  $('editar-erro').hidden = true;
  mudarDuracao(0);
  $('folha-editar').showModal();
}

function mudarDuracao(d) {
  if (d) duracao = Math.min(600, Math.max(5, d > 0 ? Math.floor(duracao / 5) * 5 + d : Math.ceil(duracao / 5) * 5 + d));
  numero($('editar-duracao'), L.fmt(duracao * 1000));
}

$('form-editar').addEventListener('submit', (e) => {
  e.preventDefault();
  const campo = $('editar-inicio').value;
  // Campo intocado mantém os milissegundos de antes.
  const ini = campo === praCampo(editando.ini) ? editando.ini : new Date(campo).getTime();
  const fim = ini + duracao * 1000;
  if (!Number.isFinite(ini) || fim > Date.now()) {
    $('editar-erro').hidden = false;
    por($('editar-erro'), 'Esse horário ainda não chegou. Confira a hora e a duração.');
    return;
  }
  mudarItem({ ...editando, ini, fim });
  $('folha-editar').close();
  torrada('Salvo');
});
$('apagar').addEventListener('click', () => {
  const item = editando;
  mudarItem({ ...item, del: true });
  $('folha-editar').close();
  torrada('Apagada', 'Desfazer', () => mudarItem({ ...item, del: false }));
});

function segurarPraRepetir(botao, passo) {
  let t;
  const solta = () => clearTimeout(t);
  botao.addEventListener('click', () => mudarDuracao(passo));
  botao.addEventListener('pointerdown', () => {
    const repete = () => { mudarDuracao(passo); t = setTimeout(repete, 90); };
    t = setTimeout(repete, 450);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) botao.addEventListener(ev, solta);
}
segurarPraRepetir($('menos'), -5);
segurarPraRepetir($('mais'), 5);

// ---------- cópia no GitHub ----------

const copia = { rodando: false, denovo: false, ok: null, erro: null, timer: 0 };
const ligada = () => !!(cfg.token && cfg.repo);

function mostrarCopia() {
  let t = 'Salvo neste celular';
  if (ligada()) {
    if (copia.erro) t = `Salvo no celular. GitHub: ${copia.erro}`;
    else if (copia.ok) t = `Salvo no celular e no GitHub às ${L.hora(copia.ok)}`;
    else t = 'Salvo no celular. Conferindo o GitHub…';
  }
  por($('estado-copia'), t);
  por($('github-estado'), ligada()
    ? `${t}.`.replace(/([….])\.$/, '$1')
    : 'Desligada. As contrações estão só neste celular.');
  $('form-github').hidden = ligada();
  $('github-ligado').hidden = !ligada();
}

function agendarCopia(ms) {
  if (!ligada()) return;
  clearTimeout(copia.timer);
  copia.timer = setTimeout(copiar, ms);
}

async function copiar() {
  if (!ligada()) return;
  if (copia.rodando) { copia.denovo = true; return; }
  copia.rodando = true;
  try {
    const usada = cfg;
    const tudo = await sincronizar(usada, () => dados, usada.regra);
    // Junta com o que mudou aqui enquanto a rede trabalhava.
    const junto = L.juntar(dados, tudo);
    if (!L.iguais(junto, dados)) {
      dados = junto;
      gravar(CHAVE.dados, dados);
      desenhar();
    }
    if (!L.iguais(junto, tudo)) copia.denovo = true;
    copia.ok = Date.now();
    copia.erro = null;
  } catch (e) {
    const semRede = !navigator.onLine || e.name === 'TypeError' || e.name === 'TimeoutError';
    copia.erro = semRede ? 'sem internet, sobe depois' : e.message;
  } finally {
    copia.rodando = false;
    mostrarCopia();
    if (copia.denovo) { copia.denovo = false; agendarCopia(800); }
  }
}

$('form-github').addEventListener('submit', async (e) => {
  e.preventDefault();
  const b = $('ligar-github');
  const nova = { ...cfg, repo: $('repo').value.trim(), token: $('token').value.trim() };
  b.disabled = true;
  por(b, 'Conferindo…');
  $('github-erro').hidden = true;
  try {
    await conferirRepo(nova);
    const tudo = await sincronizar(nova, () => dados, nova.regra);
    cfg = nova;
    gravar(CHAVE.cfg, cfg);
    $('token').value = '';
    copia.ok = Date.now();
    copia.erro = null;
    salvarDados(L.juntar(dados, tudo));
  } catch (erro) {
    $('github-erro').hidden = false;
    por($('github-erro'), erro.name === 'TypeError' || erro.name === 'TimeoutError'
      ? 'Sem internet. Tente de novo.'
      : erro.message);
  } finally {
    b.disabled = false;
    por(b, 'Ligar a cópia');
    mostrarCopia();
  }
});
$('sincronizar').addEventListener('click', copiar);
$('desligar-github').addEventListener('click', () => {
  cfg = { ...cfg, token: '' };
  gravar(CHAVE.cfg, cfg);
  copia.ok = copia.erro = null;
  mostrarCopia();
});

// ---------- resto dos botões ----------

$('botao').addEventListener('click', tocar);
$('cancelar').addEventListener('click', () => {
  const ini = andamento;
  parar();
  desenhar();
  torrada('Cancelada', 'Voltar a contar', () => comecar(ini));
});
$('esqueci').addEventListener('click', () => editar(null));

for (const k of ['bolsa', 'empurrar']) {
  $(`sinal-${k}`).addEventListener('click', () => {
    const v = !dados.sinais[k]?.v;
    salvarDados(L.juntar(dados, { itens: [], sinais: { [k]: { v, mod: novoMod(dados.sinais[k]) } } }));
  });
}

document.addEventListener('click', (e) => {
  const abre = e.target.closest('[data-abre]');
  if (abre) {
    por($('regra-n'), String(cfg.regra));
    mostrarCopia();
    abre.closest('dialog')?.close();
    $(abre.dataset.abre).showModal();
  }
  e.target.closest('[data-fecha]')?.closest('dialog').close();
  if (e.target.tagName === 'DIALOG') {
    const r = e.target.getBoundingClientRect();
    if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right) e.target.close(); // tocou fora
  }
});

document.querySelector(`[name=regra][value="${cfg.regra}"]`).checked = true;
$('regra').addEventListener('change', (e) => {
  cfg = { ...cfg, regra: Number(e.target.value) };
  gravar(CHAVE.cfg, cfg);
  desenhar();
});

$('compartilhar').addEventListener('click', async () => {
  const text = L.resumoTexto(dados, Date.now(), cfg.regra);
  try {
    if (navigator.share) await navigator.share({ title: 'Contrações', text });
    else {
      await navigator.clipboard.writeText(text);
      $('folha-historico').close();
      torrada('Resumo copiado');
    }
  } catch (e) {
    if (e.name !== 'AbortError') torrada('Não consegui compartilhar.');
  }
});

$('apagar-tudo').addEventListener('click', () => {
  if (!confirm('Apagar todas as contrações e marcações? Vale pra todos os celulares ligados.')) return;
  salvarDados({
    v: 1,
    itens: dados.itens.map((c) => (c.del ? c : { ...c, del: true, mod: novoMod(c) })),
    sinais: Object.fromEntries(
      ['bolsa', 'empurrar'].map((k) => [k, { v: false, mod: novoMod(dados.sinais[k]) }]),
    ),
  });
  $('folha-ajustes').close();
  torrada('Tudo apagado');
});

// Instalar como app
let convite;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  convite = e;
  $('instalar').hidden = false;
});
$('instalar').addEventListener('click', () => {
  convite?.prompt();
  $('instalar').hidden = true;
});
addEventListener('appinstalled', () => { $('instalar').hidden = true; });

// Voltou pra tela, voltou a internet, ou mudou em outra aba
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  desenhar();
  segurarTela();
  agendarCopia(0);
});
addEventListener('online', () => agendarCopia(0));
addEventListener('resize', () => desenhar());
addEventListener('storage', (e) => {
  if (e.key && !Object.values(CHAVE).includes(e.key)) return;
  dados = lerDados();
  andamento = lerAndamento();
  cfg = { ...cfg, ...lerJson(CHAVE.cfg) };
  desenhar();
  mostrarCopia();
});

setInterval(bater, 250);
setInterval(() => { if (!andamento) desenhar(); }, 10_000);
setInterval(() => { if (document.visibilityState === 'visible') copiar(); }, 60_000);

desenhar();
mostrarCopia();
segurarTela();
agendarCopia(0);
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
