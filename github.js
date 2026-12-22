// Guarda uma cópia no repo privado. O celular é sempre a fonte: sem internet, sobe depois.
import { juntar, iguais, paraTxt, deTxt } from './logica.js';

const API = 'https://api.github.com';
const ARQUIVO = 'contracoes.txt';

const praBase64 = (txt) => {
  let bin = '';
  for (const b of new TextEncoder().encode(txt)) bin += String.fromCharCode(b);
  return btoa(bin);
};
const deBase64 = (b64) =>
  new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

class ErroGithub extends Error {
  constructor(status, msg) {
    super(msg);
    this.status = status;
  }
}

async function chamar(cfg, caminho, opcoes = {}) {
  const r = await fetch(`${API}/repos/${cfg.repo}${caminho}`, {
    ...opcoes,
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (r.ok) return r.json();
  const motivo = {
    401: 'O token não vale mais. Crie outro.',
    403: 'O token não tem permissão de escrita (Contents: Read and write).',
    404: 'Não achei o repo. Confira o nome e se o token tem acesso a ele.',
  }[r.status];
  throw new ErroGithub(r.status, motivo || `O GitHub respondeu com erro ${r.status}.`);
}

/** Na hora de ligar: o repo existe, o token entra nele e ele é privado mesmo. */
export async function conferirRepo(cfg) {
  const repo = await chamar(cfg, '');
  if (!repo.private) throw new Error('Esse repo é público. Use um privado.');
}

/** Baixa, junta com o que tem aqui e sobe se mudou. `ler` devolve o estado do momento. */
export async function sincronizar(cfg, ler, regraMin) {
  for (let tentativa = 0; ; tentativa++) {
    let sha;
    let remoto = { v: 1, itens: [], sinais: {} };
    try {
      const f = await chamar(cfg, `/contents/${ARQUIVO}`);
      sha = f.sha;
      remoto = deTxt(deBase64(f.content));
    } catch (e) {
      if (e.status !== 404) throw e;
      await chamar(cfg, ''); // 404 do arquivo é normal na 1ª vez; do repo, não
    }
    const tudo = juntar(remoto, ler());
    if (iguais(tudo, remoto)) return tudo;
    try {
      await chamar(cfg, `/contents/${ARQUIVO}`, {
        method: 'PUT',
        body: JSON.stringify({
          message: 'Atualiza contrações',
          content: praBase64(paraTxt(tudo, Date.now(), regraMin)),
          ...(sha && { sha }),
        }),
      });
      return tudo;
    } catch (e) {
      // Outro aparelho gravou no meio: baixa de novo e tenta outra vez.
      if (![409, 422].includes(e.status) || tentativa >= 3) throw e;
      await new Promise((ok) => setTimeout(ok, 400 * (tentativa + 1)));
    }
  }
}
