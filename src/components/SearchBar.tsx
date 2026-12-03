import { useState } from 'react';
import { Search, CalendarRange, X } from 'lucide-react';
import { PERIODO_VAZIO } from '../utils/periodo';
import type { Periodo } from '../utils/periodo';

const fmt = (d: string) => d.split('-').reverse().join('/');

interface SearchBarProps {
  termo: string;
  onTermo: (v: string) => void;
  periodo: Periodo;
  onPeriodo: (p: Periodo) => void;
  placeholder: string;
  /** Rótulo da data filtrada, ex.: "Data da dívida". */
  rotuloData: string;
}

/**
 * Pesquisa por nome com filtro de período escondido atrás da lupa: o painel
 * de datas só abre quando o usuário clica nela.
 */
export function SearchBar({ termo, onTermo, periodo, onPeriodo, placeholder, rotuloData }: SearchBarProps) {
  const [periodoAberto, setPeriodoAberto] = useState(false);
  const ativo = Boolean(periodo.de || periodo.ate);

  const resumo = periodo.de && periodo.ate
    ? `${fmt(periodo.de)} a ${fmt(periodo.ate)}`
    : periodo.de
      ? `a partir de ${fmt(periodo.de)}`
      : `até ${fmt(periodo.ate)}`;

  return (
    <div className="space-y-2">
      <div className="relative">
        <button
          type="button"
          onClick={() => setPeriodoAberto((v) => !v)}
          className={`absolute left-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md transition-colors cursor-pointer ${
            periodoAberto || ativo ? 'text-zinc-200 bg-zinc-900' : 'text-zinc-600 hover:text-zinc-300 hover:bg-zinc-900'
          }`}
          title="Pesquisar por período"
          aria-expanded={periodoAberto}
          aria-label="Pesquisar por período"
        >
          <Search className="w-3.5 h-3.5" />
        </button>
        <input
          type="text"
          value={termo}
          onChange={(e) => onTermo(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-zinc-950 border border-zinc-900 rounded-lg pl-10 pr-4 py-2 text-xs text-zinc-200 placeholder-zinc-700 focus-minimal font-normal"
        />
      </div>

      {periodoAberto && (
        <div className="rounded-lg border border-zinc-850 bg-zinc-900/20 p-3 space-y-2.5 animate-fadeIn">
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-1">
              <CalendarRange className="w-3 h-3" /> Período · {rotuloData}
            </span>
            <button
              type="button"
              onClick={() => setPeriodoAberto(false)}
              className="p-0.5 text-zinc-600 hover:text-zinc-300 cursor-pointer"
              aria-label="Fechar período"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['de', 'ate'] as const).map((campo) => (
              <label key={campo} className="space-y-1">
                <span className="block text-[9px] text-zinc-600 uppercase tracking-wider font-semibold">
                  {campo === 'de' ? 'De' : 'Até'}
                </span>
                <input
                  type="date"
                  value={periodo[campo]}
                  onChange={(e) => onPeriodo({ ...periodo, [campo]: e.target.value })}
                  className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus-minimal [color-scheme:dark]"
                />
              </label>
            ))}
          </div>
          {ativo && (
            <button
              type="button"
              onClick={() => onPeriodo(PERIODO_VAZIO)}
              className="text-[10px] text-zinc-500 hover:text-zinc-300 underline underline-offset-4 decoration-zinc-800 cursor-pointer"
            >
              Limpar período
            </button>
          )}
        </div>
      )}

      {/* Com o painel fechado, o filtro ativo continua visível */}
      {!periodoAberto && ativo && (
        <div className="flex items-center gap-1.5 text-[10px] text-zinc-400">
          <span className="inline-flex items-center gap-1 bg-zinc-900 border border-zinc-850 rounded px-2 py-0.5">
            <CalendarRange className="w-3 h-3 text-zinc-500" /> {resumo}
            <button
              type="button"
              onClick={() => onPeriodo(PERIODO_VAZIO)}
              className="ml-0.5 text-zinc-600 hover:text-zinc-300 cursor-pointer"
              aria-label="Remover filtro de período"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
