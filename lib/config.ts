// Base a que a aplicação se liga. Por omissão é a BASE DE TESTES (réplica mínima do BOSS).
// Em produção, estas duas variáveis apontam para o projecto Supabase do BOSS, onde o login é o do BOSS.
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://zryznrmlesjlgufqykye.supabase.co";

export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_kxatOvwVp-Noxn-D5WRjWA_-b5OXNrX";

const BOSS_URL = "https://dobrnawzvftlquhyonkn.supabase.co";

/** Onde a empresa muda de plano ou renova a subscrição. */
export const PLANOS_DO_BOSS = "https://app.boss.ao/plans";

/** O Painel do BOSS: o botão «BOSS» do cabeçalho volta para lá (e o BOSS tem o atalho para aqui, em Operações). */
export const PAINEL_DO_BOSS = "https://app.boss.ao/dashboard";

/** A aplicação está ligada à base de testes, e não à do BOSS. */
export const BASE_DE_TESTES = SUPABASE_URL !== BOSS_URL;

/**
 * Endereço público da aplicação em produção. O link da reserva online e o código para incorporar no website do hotel
 * levam sempre este endereço, seja qual for o domínio de onde o gerente os copiou. Na base de testes usa-se o do navegador.
 */
export const ENDERECO_PUBLICO = BASE_DE_TESTES ? null : "https://hotel.boss.ao";

/** O endereço público de um caminho: o de produção, ou o do navegador nos testes. */
export function enderecoPublico(caminho: string): string {
  const base = ENDERECO_PUBLICO ?? (typeof window !== "undefined" ? window.location.origin : "");
  return `${base}${caminho}`;
}

/**
 * Progressier (notificações push e instalação da aplicação). Vazio = a aplicação usa o manifesto e o service worker
 * próprios (`/manifest.webmanifest`, `/progressier.js`). Com o código da aplicação do BOSS Hotel no painel do
 * Progressier (variável NEXT_PUBLIC_PROGRESSIER_ID na Vercel), o manifesto e o script passam a ser os dele — só pode
 * haver um manifesto — e o service worker importa o dele. Cada módulo tem a sua aplicação no Progressier.
 */
export const PROGRESSIER_ID = process.env.NEXT_PUBLIC_PROGRESSIER_ID?.trim() || null;
export const PROGRESSIER = PROGRESSIER_ID
  ? {
      manifesto: `https://progressier.app/${PROGRESSIER_ID}/progressier.json`,
      script: `https://progressier.app/${PROGRESSIER_ID}/script.js`,
      sw: `https://progressier.app/${PROGRESSIER_ID}/sw.js`,
    }
  : null;
