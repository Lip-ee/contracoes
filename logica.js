// Contas do app. Sem tela, sem rede: dá pra testar com `node --test`.

export const SEG = 1000;
export const MIN = 60 * SEG;
export const HORA = 60 * MIN;

// Acima disso é quase sempre "esqueci de parar": não entra na média de duração.
export const DURACAO_MAX = 3 * MIN;
// Mais que isso entre duas contrações já é outro ritmo.
export const PAUSA_MAX = HORA;

export const FASES = ['latente', 'ativa', 'transicao', 'expulsiva'];

const media = (ns) => (ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : null);

/** Tira as apagadas, põe em ordem e ignora a que começa antes de a anterior acabar
 *  (dois celulares marcando a mesma contração). */
export function validas(itens) {
  const ordem = itens.filter((c) => !c.del).sort((a, b) => a.ini - b.ini);
  const fora = [];
  for (const c of ordem) {
    const ant = fora[fora.length - 1];
    if (!ant || c.ini >= Math.min(ant.fim, ant.ini + DURACAO_MAX)) fora.push(c);
  }
  return fora;
}

/** O ritmo atual: anda pra trás a partir da última enquanto não houver pausa longa. */
export function sequencia(lista) {
  let i = lista.length - 1;
  while (i > 0 && lista[i].ini - lista[i - 1].ini <= PAUSA_MAX) i--;
  return lista.slice(Math.max(i, 0));
}

export function medias(lista) {
  const n = lista.length;
  return {
    n,
    intervalo: n >= 2 ? (lista[n - 1].ini - lista[0].ini) / (n - 1) : null,
    duracao: media(lista.map((c) => c.fim - c.ini).filter((d) => d <= DURACAO_MAX)),
  };
}

/** Há quanto tempo o ritmo se mantém: o maior trecho final em que a média respeita os limites
 *  e nenhum buraco é grande demais (tolera uma contração não anotada). */
export function ritmoFirme(seq, intervaloMax, duracaoMin) {
  const ult = seq.length - 1;
  let maior = 0;
  for (let i = ult - 1; i >= 0; i--) {
    if (seq[i + 1].ini - seq[i].ini > intervaloMax * 1.8) break;
    if (ult - i < 2) continue;
    const m = medias(seq.slice(i));
    if (m.intervalo <= intervaloMax && m.duracao !== null && m.duracao >= duracaoMin) {
      maior = seq[ult].ini - seq[i].ini;
    }
  }
  return maior;
}

/**
 * regraMin: intervalo (em minutos) combinado com a equipe pra ir à maternidade.
 * Fase: medindo | parou | vazio | latente | ativa | transicao | expulsiva
 * Aviso: null | {nivel: 'ligue' | 'va', motivo}
 */
export function analisar({ itens, sinais = {} }, agora, regraMin = 5) {
  const lista = validas(itens);
  const seq = sequencia(lista);
  const ultima = lista[lista.length - 1] || null;
  const m = medias(seq.slice(-6));
  const desdeUltima = ultima ? agora - ultima.ini : null;
  const parou = desdeUltima !== null && desdeUltima > PAUSA_MAX;

  let fase;
  let detalhe = null;
  if (sinais.empurrar?.v) fase = 'expulsiva';
  else if (!ultima) fase = 'vazio';
  else if (parou) fase = 'parou';
  else if (m.n < 3) fase = 'medindo';
  else if (m.n >= 4 && m.intervalo <= 3 * MIN + 10 * SEG && m.duracao >= 60 * SEG) fase = 'transicao';
  else if (m.intervalo <= 5.5 * MIN && m.duracao >= 45 * SEG) fase = 'ativa';
  else {
    fase = 'latente';
    if (m.intervalo <= 5.5 * MIN) detalhe = 'curtas';
    else if (m.duracao >= 45 * SEG) detalhe = 'espacadas';
  }

  const firme = parou ? 0 : ritmoFirme(seq, regraMin * MIN + 15 * SEG, 50 * SEG);
  const firmeLeve = parou ? 0 : ritmoFirme(seq, 6 * MIN + 15 * SEG, 30 * SEG);

  let aviso = null;
  if (sinais.empurrar?.v) aviso = { nivel: 'va', motivo: 'empurrar' };
  else if (sinais.bolsa?.v) aviso = { nivel: 'va', motivo: 'bolsa' };
  else if (fase === 'transicao') aviso = { nivel: 'va', motivo: 'transicao' };
  else if (firme >= 55 * MIN) aviso = { nivel: 'va', motivo: 'regra' };
  else if (firmeLeve >= 55 * MIN) aviso = { nivel: 'ligue', motivo: 'leve' };

  return { fase, detalhe, medias: m, ultima, desdeUltima, firme, aviso, lista, seq };
}

// ---------- juntar dois aparelhos ----------

export function juntar(a, b) {
  const porId = new Map();
  for (const c of [...a.itens, ...b.itens]) {
    const x = porId.get(c.id);
    if (!x || c.mod > x.mod) porId.set(c.id, c);
  }
  const sinais = {};
  for (const k of ['bolsa', 'empurrar']) {
    const x = a.sinais?.[k];
    const y = b.sinais?.[k];
    const vence = !x ? y : !y ? x : y.mod > x.mod ? y : x;
    if (vence) sinais[k] = vence;
  }
  return {
    v: 1,
    itens: [...porId.values()].sort((x, y) => x.ini - y.ini || (x.id < y.id ? -1 : 1)),
    sinais,
  };
}

export const iguais = (a, b) =>
  JSON.stringify(juntar(a, { itens: [] })) === JSON.stringify(juntar(b, { itens: [] }));

// ---------- textos ----------

export function fmt(ms) {
  if (ms === null || ms === undefined) return '–';
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const p = (n) => String(n).padStart(2, '0');
  if (s < 3600) return `${Math.floor(s / 60)}min${p(s % 60)}`;
  const minutos = Math.round(s / 60);
  if (minutos < 1440) return `${Math.floor(minutos / 60)}h${p(minutos % 60)}`;
  const dias = Math.floor(minutos / 1440);
  return `${dias} dia${dias > 1 ? 's' : ''}`;
}

/** Cronômetro correndo: 0:47, 12:05, 1:02:09 */
export function relogio(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
}

export const hora = (t) =>
  new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export const dia = (t) =>
  new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });

export const NOME_FASE = {
  vazio: 'Tudo calmo',
  medindo: 'Medindo o ritmo',
  parou: 'Ritmo parado',
  latente: 'Latente',
  ativa: 'Ativa',
  transicao: 'Transição',
  expulsiva: 'Expulsiva',
};

export function resumoTexto(dados, agora, regraMin) {
  const a = analisar(dados, agora, regraMin);
  const linhas = [
    `Contrações até ${dia(agora)} ${hora(agora)}`,
    `Fase estimada pelo ritmo: ${NOME_FASE[a.fase]}`,
  ];
  if (a.medias.intervalo !== null) {
    linhas.push(
      `Média das últimas ${a.medias.n}: a cada ${fmt(a.medias.intervalo)}, durando ${fmt(a.medias.duracao)}`,
    );
  }
  if (dados.sinais?.bolsa?.v) linhas.push(`Bolsa rompeu: ${dia(dados.sinais.bolsa.mod)} ${hora(dados.sinais.bolsa.mod)}`);
  if (dados.sinais?.empurrar?.v) linhas.push(`Vontade de empurrar desde ${hora(dados.sinais.empurrar.mod)}`);
  linhas.push('', ...linhasDaLista(a.lista));
  return linhas.join('\n');
}

function linhasDaLista(lista) {
  return lista
    .map((c, i) => {
      const ant = lista[i - 1];
      const intervalo = ant ? ` | intervalo ${fmt(c.ini - ant.ini)}` : '';
      return `${dia(c.ini)} ${hora(c.ini)} | durou ${fmt(c.fim - c.ini)}${intervalo}`;
    })
    .reverse();
}

// ---------- arquivo .txt: em cima pra gente ler, embaixo pro app ler ----------

const MARCA = '--- dados do app, não mexer daqui pra baixo ---';

export function paraTxt(dados, agora, regraMin) {
  const itens = dados.itens.map((c) => '  ' + JSON.stringify(c)).join(',\n');
  return (
    `${resumoTexto(dados, agora, regraMin)}\n\n${MARCA}\n` +
    `{"v":1,"sinais":${JSON.stringify(dados.sinais || {})},"itens":[\n${itens}\n]}\n`
  );
}

export function deTxt(txt) {
  const i = txt.indexOf(MARCA);
  if (i < 0) {
    if (!txt.trim()) return { v: 1, itens: [], sinais: {} };
    throw new Error('O arquivo no GitHub não é do app.');
  }
  return limpar(JSON.parse(txt.slice(i + MARCA.length)));
}

/** Só deixa passar o que tem cara de contração (arquivo mexido à mão, versão velha). */
export function limpar(d) {
  const n = Number.isFinite;
  return {
    v: 1,
    itens: (Array.isArray(d?.itens) ? d.itens : []).filter(
      (c) => c && typeof c.id === 'string' && n(c.ini) && n(c.fim) && n(c.mod) && c.fim >= c.ini,
    ),
    sinais: Object.fromEntries(
      ['bolsa', 'empurrar'].filter((k) => n(d?.sinais?.[k]?.mod)).map((k) => [k, d.sinais[k]]),
    ),
  };
}
