import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, ChevronDown, Check } from 'lucide-react';
import type { Debt, Payment } from '../utils/calculations';
import { startOfDay, toDateKey } from '../utils/calculations';
import { buildPlannedEntries } from '../utils/simulation';
import type { SavedFlow } from '../utils/simulation';

interface ProximaMovimentacaoProps {
  flows: SavedFlow[];
  debts: Debt[];
  payments: Payment[];
}

/** Fluxo escolhido no balão — preferência deste aparelho, não do banco. */
const FLUXO_KEY = 'debt_calculator_fluxo_balao';

const formatCurrency = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

const formatDate = (d: string) => d.split('-').reverse().join('/');

/**
 * Balão da página principal: a próxima movimentação (de hoje em diante) do
 * fluxo salvo escolhido. Planejadas que já passaram não entram.
 */
export function ProximaMovimentacao({ flows, debts, payments }: ProximaMovimentacaoProps) {
  const [fluxoId, setFluxoId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(FLUXO_KEY);
    } catch {
      return null;
    }
  });
  const [escolhendo, setEscolhendo] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!escolhendo) return;
    const fora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setEscolhendo(false);
    };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [escolhendo]);

  // Fluxo excluído deixa o balão sem escolha, em vez de apontar para o vazio.
  const fluxo = flows.find((f) => f.id === fluxoId) ?? null;

  const hojeKey = toDateKey(startOfDay(new Date()));
  const doDia = useMemo(() => {
    if (!fluxo) return [];
    const futuras = buildPlannedEntries(fluxo, debts, payments).filter((e) => e.data >= hojeKey);
    if (futuras.length === 0) return [];
    return futuras.filter((e) => e.data === futuras[0].data);
  }, [fluxo, debts, payments, hojeKey]);

  if (flows.length === 0) return null;

  const escolher = (id: string) => {
    setFluxoId(id);
    setEscolhendo(false);
    try {
      localStorage.setItem(FLUXO_KEY, id);
    } catch {
      // Escolha apenas não persiste.
    }
  };

  const proxima = doDia[0];
  const hoje = proxima?.data === hojeKey;

  return (
    <div ref={ref} className="relative mt-3">
      <button
        onClick={() => setEscolhendo((v) => !v)}
        aria-expanded={escolhendo}
        className="w-full text-left rounded-xl border border-emerald-400/40 bg-emerald-400/10 hover:bg-emerald-400/15 px-4 py-3 transition-colors cursor-pointer"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5 min-w-0">
            <CalendarClock className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate">
              {fluxo ? `Próxima movimentação · fluxo ${fluxo.nome}` : 'Próxima movimentação'}
            </span>
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-emerald-400 flex-shrink-0 transition-transform ${escolhendo ? 'rotate-180' : ''}`}
          />
        </div>

        {!fluxo ? (
          <p className="mt-1.5 text-[11px] text-emerald-200/80">Toque para escolher o fluxo que o balão acompanha.</p>
        ) : !proxima ? (
          <p className="mt-1.5 text-[11px] text-emerald-200/80">Nenhuma movimentação futura neste fluxo.</p>
        ) : (
          <div className="mt-1.5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <span className="block text-xs font-semibold text-emerald-50 truncate">{proxima.descricao}</span>
              <span className="block text-[10px] text-emerald-300/90 mt-0.5">
                {hoje ? (
                  <strong className="font-bold uppercase tracking-wider text-emerald-300">Previsto para hoje</strong>
                ) : (
                  `Previsto para ${formatDate(proxima.data)}`
                )}
                {doDia.length > 1 && ` · +${doDia.length - 1} no mesmo dia`}
              </span>
            </div>
            <span className="text-sm font-semibold font-mono tabular-nums text-emerald-200 flex-shrink-0">
              {proxima.valor > 0 ? '+' : '-'}
              {formatCurrency(Math.abs(proxima.valor))}
            </span>
          </div>
        )}
      </button>

      {escolhendo && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1.5 z-30 p-1 rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl shadow-black/60 animate-fadeIn max-h-60 overflow-y-auto"
        >
          <span className="block px-3 pt-1.5 pb-1 text-[9px] font-bold uppercase tracking-wider text-zinc-500">
            Basear em qual fluxo?
          </span>
          {flows.map((f) => (
            <button
              key={f.id}
              role="option"
              aria-selected={f.id === fluxo?.id}
              onClick={() => escolher(f.id)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-left text-[11px] font-semibold text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
            >
              <span className="truncate">{f.nome}</span>
              {f.id === fluxo?.id && <Check className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
