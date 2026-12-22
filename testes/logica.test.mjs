import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logica.js';

const T0 = new Date(2026, 11, 22, 14, 0, 0).getTime();
/** n contrações, a cada `int` min, durando `dur` s; a última começa em T0 */
const serie = (n, int, dur, fim = T0) =>
  Array.from({ length: n }, (_, i) => {
    const ini = fim - (n - 1 - i) * int * L.MIN;
    return { id: `c${ini}`, ini, fim: ini + dur * 1000, mod: ini };
  });
const olha = (itens, { depois = 2, regra = 5, sinais } = {}) =>
  L.analisar({ itens, sinais }, T0 + depois * L.MIN, regra);

test('vazio e medindo', () => {
  assert.equal(olha([]).fase, 'vazio');
  assert.equal(olha(serie(1, 5, 60)).fase, 'medindo');
  assert.equal(olha(serie(2, 5, 60)).fase, 'medindo');
});

test('médias: de início a início', () => {
  const m = olha(serie(5, 4, 50)).medias;
  assert.equal(m.intervalo, 4 * L.MIN);
  assert.equal(m.duracao, 50_000);
});

test('médias usam só as últimas 6', () => {
  const m = olha([...serie(5, 20, 20, T0 - 40 * L.MIN), ...serie(6, 5, 60)]).medias;
  assert.equal(m.n, 6);
  assert.equal(m.intervalo, 5 * L.MIN);
  assert.equal(m.duracao, 60_000);
});

test('fases pelo ritmo', () => {
  assert.equal(olha(serie(5, 15, 40)).fase, 'latente');
  assert.equal(olha(serie(5, 4, 30)).detalhe, 'curtas');
  assert.equal(olha(serie(5, 10, 60)).detalhe, 'espacadas');
  assert.equal(olha(serie(5, 4, 60)).fase, 'ativa');
  assert.equal(olha(serie(5, 2.5, 75)).fase, 'transicao');
});

test('expulsiva só com a vontade de empurrar, e manda ir', () => {
  const a = olha(serie(2, 5, 60), { sinais: { empurrar: { v: true, mod: T0 } } });
  assert.equal(a.fase, 'expulsiva');
  assert.deepEqual(a.aviso, { nivel: 'va', motivo: 'empurrar' });
});

test('5-1-1: só depois de 1 h', () => {
  assert.equal(olha(serie(7, 5, 60)).aviso, null);
  assert.deepEqual(olha(serie(13, 5, 60)).aviso, { nivel: 'va', motivo: 'regra' });
});

test('5-1-1 aguenta uma contração não anotada', () => {
  const s = serie(15, 4.5, 60);
  s.splice(7, 1);
  assert.equal(olha(s).aviso?.motivo, 'regra');
});

test('5-1-1 não conta a fase espaçada de antes', () => {
  const s = [...serie(4, 10, 60, T0 - 30 * L.MIN), ...serie(6, 5, 60)];
  assert.notEqual(olha(s).aviso?.motivo, 'regra');
});

test('regra de 7 min avisa antes', () => {
  assert.equal(olha(serie(10, 6.8, 60)).aviso, null);
  assert.equal(olha(serie(10, 6.8, 60), { regra: 7 }).aviso?.motivo, 'regra');
});

test('1 h a cada 6 min com 30 s: ligar', () => {
  assert.deepEqual(olha(serie(11, 6, 35)).aviso, { nivel: 'ligue', motivo: 'leve' });
});

test('bolsa rompida manda ir mesmo sem contração', () => {
  assert.equal(olha([], { sinais: { bolsa: { v: true, mod: T0 } } }).aviso.motivo, 'bolsa');
});

test('mais de 1 h sem nada: ritmo parado, sem aviso', () => {
  const a = olha(serie(13, 5, 60), { depois: 61 });
  assert.equal(a.fase, 'parou');
  assert.equal(a.aviso, null);
});

test('esqueci de parar não estraga a média', () => {
  const s = serie(5, 5, 60);
  s[2].fim = s[2].ini + 20 * L.MIN;
  const m = olha(s).medias;
  assert.equal(m.duracao, 60_000);
  assert.equal(m.n, 5);
});

test('apagada e repetida (dois celulares) ficam fora', () => {
  const s = serie(5, 5, 60);
  const repetida = { ...s[4], id: 'outro', ini: s[4].ini + 2000 };
  assert.equal(olha([...s, repetida]).lista.length, 5);
  s[4] = { ...s[4], del: true };
  assert.equal(olha(s).lista.length, 4);
});

test('juntar: vale a mudança mais nova, dos dois lados', () => {
  const [x, y, z] = serie(3, 5, 60);
  const a = { itens: [x, { ...y, del: true, mod: T0 + 9 }], sinais: { bolsa: { v: true, mod: 5 } } };
  const b = { itens: [y, z], sinais: { bolsa: { v: false, mod: 9 } } };
  const ab = L.juntar(a, b);
  assert.deepEqual(ab.itens.map((c) => !!c.del), [false, true, false]);
  assert.equal(ab.sinais.bolsa.v, false);
  assert.ok(L.iguais(ab, L.juntar(b, a)));
});

test('txt vai e volta igual', () => {
  const d = { v: 1, itens: serie(4, 5, 60), sinais: { bolsa: { v: true, mod: T0 } } };
  const txt = L.paraTxt(d, T0, 5);
  assert.match(txt, /22\/12\/2026 14:00 \| durou 1min00 \| intervalo 5min00/);
  assert.ok(L.iguais(L.deTxt(txt), d));
  assert.throws(() => L.deTxt('qualquer coisa'));
});

test('textos de tempo', () => {
  assert.equal(L.fmt(58_400), '58s');
  assert.equal(L.fmt(59_700), '1min00');
  assert.equal(L.fmt(292_000), '4min52');
  assert.equal(L.fmt(65 * L.MIN), '1h05');
  assert.equal(L.relogio(47_900), '0:47');
  assert.equal(L.relogio(3_729_000), '1:02:09');
});
