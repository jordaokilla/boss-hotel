// CÓPIA de appbossao (supabase/functions/_shared/establishment-core.ts, commit 61a0896). Não alterar aqui: mudar no BOSS e copiar de novo.
// Estabelecimentos: o que os documentos impressos (PDF A4 e talão) precisam de saber da casa que os emitiu.
// Lógica pura, partilhada entre a função generate-invoice-pdf e o ecrã (src/lib/establishments.ts reexporta-a) e
// testada em src/__tests__/estabelecimentos.test.ts.

/** Estabelecimento de um documento. */
export interface DocumentEstablishment {
  name?: string | null;
  address?: string | null;
  phone?: string | null;
  /** Logótipo próprio do estabelecimento; vazio = o da empresa. */
  logo_url?: string | null;
}

export interface IssuerContact {
  /** Morada que sai no documento. */
  address: string;
  /** Localidade da empresa; só acompanha a morada da empresa. */
  city: string;
  phone: string;
  /** Nome do estabelecimento, para sair por baixo do nome da empresa; nulo no documento da empresa. */
  establishmentName: string | null;
}

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/**
 * Morada e telefone que saem num documento. Num documento de um estabelecimento são os do estabelecimento (decisão
 * do Boss Jordão, 28/11/2026); o nome e o NIF continuam a ser os da empresa. Se o estabelecimento não tiver morada
 * (ou telefone), sai a da empresa. A localidade guardada na empresa só se junta à morada da empresa: a morada de
 * um estabelecimento diz a sua.
 */
export function documentIssuerContact(
  company: { address?: string | null } | null | undefined,
  settings: { city?: string | null; phone?: string | null } | null | undefined,
  establishment?: DocumentEstablishment | null,
): IssuerContact {
  const houseAddress = text(establishment?.address);
  return {
    address: houseAddress || text(company?.address),
    city: houseAddress ? "" : text(settings?.city),
    phone: text(establishment?.phone) || text(settings?.phone),
    establishmentName: text(establishment?.name) || null,
  };
}

/**
 * Logótipo que sai num documento (decisão do Boss Jordão, 21/12/2026): o do estabelecimento, quando o documento é
 * de uma casa que tem logótipo; senão, o da empresa. Nulo quando nenhum dos dois existe.
 */
export function documentLogoUrl(
  settings: { logo_url?: string | null } | null | undefined,
  establishment?: Pick<DocumentEstablishment, "logo_url"> | null,
): string | null {
  return text(establishment?.logo_url) || text(settings?.logo_url) || null;
}

/** Tipos fiscais licenciados, cujas séries se pedem à AGT (o recibo é «RG» na AGT). */
export const AGT_SERIES_TYPES = ["FT", "FR", "NC", "RC", "FA", "FG", "ND", "AF"] as const;

/**
 * Estabelecimento com que a série se pede à AGT. A série de um estabelecimento com «Código na AGT» pede-se com
 * esse código (tem de estar registado no portal da AGT para o NIF da empresa); as outras, e as da empresa, pedem-se
 * como «SEDE», que existe sempre.
 */
export function agtEstablishmentNumber(establishment?: { agt_establishment_code?: string | null } | null): string {
  return text(establishment?.agt_establishment_code) || "SEDE";
}

/** O que a base aceita no código do estabelecimento na AGT (o mesmo padrão da restrição da tabela). */
export const AGT_ESTABLISHMENT_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,39}$/;

/** Porque o código do estabelecimento na AGT não serve (nulo = serve; vazio é permitido). */
export function agtEstablishmentCodeError(input: string | null | undefined): string | null {
  const code = text(input);
  if (!code) return null;
  return AGT_ESTABLISHMENT_CODE_PATTERN.test(code)
    ? null
    : "O código na AGT só leva letras, algarismos, espaços, pontos, traços e barras (até 40 caracteres).";
}

/**
 * A série pede-se à AGT no primeiro documento? As séries de um estabelecimento nascem ao numerar o primeiro
 * documento de cada tipo, por isso pedem-se sempre nessa altura; as da empresa só nos tipos licenciados mais tarde
 * (os outros pedem-se ao activar e em «Sincronizar todas as séries»).
 */
export function seriesRegistersOnFirstUse(
  documentType: string,
  series: { establishment_id?: string | null } | null | undefined,
  firstUseTypes: readonly string[],
): boolean {
  return !!series?.establishment_id || firstUseTypes.includes(documentType);
}

/**
 * As séries que «Sincronizar» pede à AGT: as activas do ano, de tipos fiscais, ainda sem código. Com um
 * estabelecimento indicado, só as dele; sem nenhum, as da empresa e as de todos os estabelecimentos.
 */
export function seriesToRegister<T extends { document_type: string; series_year?: number | null; agt_series_code?: string | null; establishment_id?: string | null }>(
  series: readonly T[],
  year: number,
  establishmentId?: string | null,
): T[] {
  const fiscal = new Set<string>(AGT_SERIES_TYPES);
  return series.filter((s) =>
    fiscal.has(s.document_type) &&
    !(s.agt_series_code && s.series_year === year) &&
    (!establishmentId || s.establishment_id === establishmentId)
  );
}
