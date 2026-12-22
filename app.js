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

const TEXTO_FASE = {
  vazio: () => 'Toque em “Começou” quando a próxima vier.',
  medindo: (a) => (a.medias.n === 2 ? 'Falta mais 1 pra estimar a fase.' : 'Faltam mais 2 pra estimar a fase.'),
  parou: (a) => `Última há ${L.fmt(a.desdeUltima)}. É comum parar e voltar.`,
  latente: (a) => ({
    curtas: 'Estão próximas, mas ainda curtas. Descanse e beba água.',
    espacadas: 'Já duram bem, mas ainda espaçadas. Descanse e beba água.',
  }[a.detalhe] || 'O corpo está se preparando. Descanse e beba água.'),
  ativa: (a) => (a.aviso
    ? 'Contrações longas e próximas.'
    : a.firme >= 5 * L.MIN
      ? `Ritmo firme há ${firmeza(a)}. Deixe tudo pronto.`
      : 'Longas e próximas. Deixe tudo pronto.'),
  transicao: () => 'Bem próximas e longas. É a parte mais intensa.',
  expulsiva: () => 'O bebê está chegando.',
};

const AVISO = {
  empurrar: () => ['Vá agora', 'Se não der tempo de chegar à maternidade, ligue 192.'],
  bolsa: () => [
    'Bolsa rompeu: fale com a equipe agora',
    `Às ${L.hora(dados.sinais.bolsa.mod)}. É hora de ir, mesmo sem contração. Se o líquido for verde, marrom ou com sangue, avise ao ligar.`,
  ],
  transicao: () => ['Hora de ir pra maternidade', 'As contrações já estão muito próximas. Não espere completar 1 h.'],
  regra: (a) => ['Hora de ir pra maternidade', `Ritmo firme há ${firmeza(a)}: a cada ${L.fmt(a.medias.intervalo)}, durando ${L.fmt(a.medias.duracao)}.`],
  leve: () => ['Ligue pra equipe', 'Já faz cerca de 1 h de contrações regulares. Conte o ritmo e pergunte se é hora de ir.'],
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
  // Durante a contração o painel fica escondido atrás do botão.
  const a = (analise = L.analisar(dados, agora, cfg.regra));

  por($('fase-nome'), L.NOME_FASE[a.fase]);
  por($('fase-texto'), TEXTO_FASE[a.fase](a));
  const passo = L.FASES.indexOf(a.fase);
  for (const li of $('fase-trilha').children) {
    const i = L.FASES.indexOf(li.dataset.fase);
    li.className = i === passo ? 'atual' : i < passo ? 'passou' : '';
    if (i === passo) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  }

  numero($('media-intervalo'), L.fmt(a.medias.intervalo));
  numero($('media-duracao'), L.fmt(a.medias.duracao));
  por($('media-base'), a.medias.n < 2
    ? 'Do começo de uma ao começo da outra.'
    : `Últimas ${a.medias.n}${a.fase === 'parou' ? `, até ${L.hora(a.ultima.ini)}` : ''}, do começo de uma ao da outra.`);

  $('aviso').hidden = !a.aviso;
  if (a.aviso) {
    const [titulo, texto] = AVISO[a.aviso.motivo](a);
    por($('aviso-titulo'), titulo);
    por($('aviso-texto'), texto);
    $('aviso-192').hidden = a.aviso.motivo !== 'empurrar';
  }

  for (const k of ['bolsa', 'empurrar']) {
    $(`sinal-${k}`).setAttribute('aria-pressed', String(!!dados.sinais[k]?.v));
  }
  desenharFita(a, agora);
  desenharLista(a);
  bater();
}

const svg = (tag, attrs) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

function desenharFita(a, agora) {
  const el = $('fita');
  const W = el.clientWidth || 320;
  const H = 76;
  const x = (t) => W - 6 - ((agora - t) / L.HORA) * (W - 12);
  const partes = [];
  for (let m = 0; m <= 60; m += 10) {
    const gx = x(agora - m * L.MIN);
    partes.push(svg('line', { class: 'grade', x1: gx, x2: gx, y1: 0, y2: H }));
  }
  for (const s of [30, 60, 90]) {
    const gy = H - (s / 105) * H;
    partes.push(svg('line', { class: 'grade', x1: 0, x2: W, y1: gy, y2: gy }));
  }
  for (const c of a.lista) {
    const d = Math.min(c.fim - c.ini, L.DURACAO_MAX);
    if (c.ini + d < agora - L.HORA) continue;
    const meio = x(c.ini + d / 2);
    const w = Math.max(x(c.ini + d) - x(c.ini), 9) / 2;
    const topo = H - (Math.min(d / 1000, 100) / 105) * H;
    partes.push(svg('path', {
      class: 'morro',
      d: `M${meio - w} ${H + 1}C${meio - w * 0.4} ${H} ${meio - w * 0.5} ${topo} ${meio} ${topo}S${meio + w * 0.4} ${H} ${meio + w} ${H + 1}`,
    }));
  }
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  el.replaceChildren(...partes);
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
    const linha = document.createElement('button');
    linha.type = 'button';
    linha.className = 'linha';
    const durou = c.fim - c.ini;
    const [s1, s2, s3] = [0, 0, 0].map(() => linha.appendChild(document.createElement('span')));
    s1.textContent = L.hora(c.ini);
    s2.textContent = `durou ${L.fmt(durou)}`;
    if (durou > L.DURACAO_MAX) {
      s2.textContent = `${L.fmt(durou)}, confira`;
      s2.className = 'confira';
    }
    s3.textContent = i === undefined ? 'repetida' : !ant ? 'primeira' : `após ${L.fmt(c.ini - ant.ini)}`;
    linha.setAttribute('aria-label', `${s1.textContent}, ${s2.textContent}, ${s3.textContent}. Corrigir`);
    linha.addEventListener('click', () => editar(c));
    nos.push(linha);
  }
  if (!nos.length) {
    const p = document.createElement('p');
    p.className = 'vazio';
    p.textContent = 'Nada anotado. Toque numa contração daqui pra corrigir ou apagar.';
    nos.push(p);
  }
  $('lista').replaceChildren(...nos);
}

/** Só o que muda a cada segundo. */
function bater() {
  const agora = Date.now();
  const correndo = !!andamento;
  document.documentElement.classList.toggle('correndo', correndo);
  $('painel').inert = correndo;
  $('cancelar').hidden = !correndo;
  document.querySelector('meta[name=theme-color]').content = correndo ? '#f47f70' : '#0f3a42';
  if (correndo) {
    const t = agora - andamento;
    const texto = L.relogio(t);
    por($('botao-cima'), 'Contração');
    por($('botao-grande'), texto);
    $('botao-grande').classList.toggle('longo', texto.length > 5);
    por($('botao-baixo'), t > 2.5 * L.MIN
      ? 'Já passou? Toque na tela. Se esqueceu de parar, dá pra corrigir em seguida.'
      : 'Toque em qualquer lugar quando passar');
  } else {
    const desde = analise?.ultima ? agora - analise.ultima.ini : null;
    por($('botao-cima'), desde !== null && desde <= L.PAUSA_MAX ? `${L.relogio(desde)} desde o começo da última` : '');
    por($('botao-grande'), 'Começou');
    $('botao-grande').classList.remove('longo');
    por($('botao-baixo'), 'Toque quando a contração vier');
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
  por($('editar-duracao'), L.fmt(duracao * 1000));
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
    if (v) $('aviso').scrollIntoView({ block: 'center' });
  });
}

document.addEventListener('click', (e) => {
  const abre = e.target.closest('[data-abre]');
  if (abre) {
    por($('regra-texto'), `E também quando completar 1 h com contrações a cada ${cfg.regra} min, durando cerca de 1 min.`);
    mostrarCopia();
    $(abre.dataset.abre).showModal();
  }
  e.target.closest('[data-fecha]')?.closest('dialog').close();
  if (e.target.tagName === 'DIALOG') {
    const r = e.target.getBoundingClientRect();
    if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right) e.target.close(); // tocou fora
  }
});

$('regra').value = String(cfg.regra);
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
      torrada('Resumo copiado');
      $('folha-ajustes').close();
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
