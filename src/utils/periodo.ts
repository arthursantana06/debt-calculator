export interface Periodo {
  /** YYYY-MM-DD, inclusivo; vazio = sem limite. */
  de: string;
  ate: string;
}

export const PERIODO_VAZIO: Periodo = { de: '', ate: '' };

/** true se a data (YYYY-MM-DD) cai dentro do período. Comparação de string basta no formato ISO. */
export function dentroDoPeriodo(data: string, periodo: Periodo): boolean {
  if (periodo.de && data < periodo.de) return false;
  if (periodo.ate && data > periodo.ate) return false;
  return true;
}
