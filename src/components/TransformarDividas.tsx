import { useMemo, useState } from 'react';
import { Calendar, CheckSquare, Square, ChevronDown, Shuffle, Info } from 'lucide-react';
import { calculateDebtDetails, parseLocalDate } from '../utils/calculations';
import type { Debt, Payment } from '../utils/calculations';

export interface DadosTransformacao {
  data: string;
  /** Dívidas de origem e o saldo de cada uma na data — vira o abatimento de conversão. */
  origens: { id: string; saldo: number }[];
  nova: {
    descricao: string;
    valor_inicial: number;
    taxa_juros: number;
    periodo_juros: 'Dia' | 'Mês' | 'Ano';
  };
}

interface TransformarDividasProps {
  debts: Debt[];
  payments: Payment[];
  onTransformar: (dados: DadosTransformacao) => Promise<boolean>;
  onDone: () => void;
  /**
   * Simulador: a data é o dia selecionado no calendário (pode ser futura) e não
   * há diálogo de confirmação — nada é gravado no banco.
   */
  dataFixa?: string;
}

const formatCurrency = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

const formatDate = (d: string) => d.split('-').reverse().join('/');

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Transformar dívidas: escolhe uma ou mais dívidas em aberto, quita cada uma
 * pelo saldo da data e cria uma dívida nova com valor e juros renegociados.
 * Uma só = alterar (novos juros dali em diante); várias = juntar.
 */
export function TransformarDividas({ debts, payments, onTransformar, onDone, dataFixa }: TransformarDividasProps) {
  const hoje = new Date().toLocaleDateString('en-CA');
  const [dataEscolhida, setData] = useState(hoje);
  const data = dataFixa ?? dataEscolhida;
  const simulada = dataFixa !== undefined;
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [descricao, setDescricao] = useState('');
  const [valorEditado, setValorEditado] = useState<string | null>(null);
  const [taxa, setTaxa] = useState('0');
  const [periodo, setPeriodo] = useState<'Dia' | 'Mês' | 'Ano'>('Mês');
  const [salvando, setSalvando] = useState(false);

  // Dívidas candidatas: já existem na data e têm saldo nela.
  const candidatas = useMemo(() => {
    const ref = parseLocalDate(data);
    return debts
      .filter((d) => d.data_divida <= data)
      .map((debt) => {
        const det = calculateDebtDetails(debt, payments, ref);
        const ultimoAbatimento = payments
          .filter((p) => p.id_divida === debt.id)
          .reduce((max, p) => (p.data_pagamento > max ? p.data_pagamento : max), '');
        return {
          debt,
          saldo: round2(det.saldoAtual),
          // Um abatimento depois da data cairia numa dívida já zerada: bloqueia.
          bloqueioAte: ultimoAbatimento > data ? ultimoAbatimento : null,
        };
      })
      .filter((c) => c.saldo > 0.01)
      .sort((a, b) => a.debt.data_divida.localeCompare(b.debt.data_divida));
  }, [debts, payments, data]);

  const escolhidas = candidatas.filter((c) => selecionadas.includes(c.debt.id) && !c.bloqueioAte);
  const soma = round2(escolhidas.reduce((s, c) => s + c.saldo, 0));
  const valor = valorEditado === null ? soma : parseFloat(valorEditado) || 0;
  const diferenca = round2(valor - soma);

  const alternar = (id: string) =>
    setSelecionadas((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  // Sugestão de nome: a própria dívida quando é uma só; "Renegociação" quando junta.
  const nomeSugerido =
    escolhidas.length === 1 ? escolhidas[0].debt.descricao : escolhidas.length > 1 ? 'Renegociação' : '';

  const podeSalvar = escolhidas.length > 0 && valor > 0 && !salvando;

  const confirmar = async () => {
    if (!podeSalvar) return;
    const nome = (descricao.trim() || nomeSugerido).trim();
    const resumo =
      escolhidas.length === 1
        ? `"${escolhidas[0].debt.descricao}" será quitada em ${formatDate(data)} e substituída por "${nome}".`
        : `${escolhidas.length} dívidas serão quitadas em ${formatDate(data)} e juntadas em "${nome}".`;
    if (!simulada && !window.confirm(`${resumo}\n\nNovo valor: ${formatCurrency(valor)} a ${taxa || 0}% ao ${periodo.toLowerCase()}.\nDá para desfazer pelo histórico de abatimentos.`)) {
      return;
    }

    setSalvando(true);
    try {
      const ok = await onTransformar({
        data,
        origens: escolhidas.map((c) => ({ id: c.debt.id, saldo: c.saldo })),
        nova: { descricao: nome, valor_inicial: round2(valor), taxa_juros: parseFloat(taxa) || 0, periodo_juros: periodo },
      });
      if (ok) onDone();
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-[10px] text-zinc-500 leading-relaxed flex gap-1.5">
        <Info className="w-3 h-3 mt-0.5 flex-shrink-0 text-zinc-600" />
        <span>
          {simulada
            ? 'Hipotético: as dívidas escolhidas (reais ou simuladas) são quitadas pelo saldo deste dia e substituídas por uma nova. Nada vai para o banco; entra no fluxo como as outras mutações.'
            : 'As dívidas escolhidas são quitadas pelo saldo da data e vão para o arquivo, com o histórico intacto. No lugar delas nasce uma dívida nova com o valor e os juros abaixo. Uma só = alterar os juros dali em diante; várias = juntar tudo em uma.'}
        </span>
      </p>

      {/* Data da transformação (no simulador, é o dia selecionado) */}
      {!simulada && (
      <div className="space-y-1.5">
        <label className="text-[10px] font-semibold text-zinc-500 flex items-center gap-1 uppercase tracking-wider">
          <Calendar className="w-3 h-3 text-zinc-650" /> Data da transformação
        </label>
        <input
          type="date"
          value={data}
          max={hoje}
          onChange={(e) => {
            setData(e.target.value || hoje);
            setValorEditado(null);
          }}
          className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-200 focus-minimal [color-scheme:dark]"
        />
      </div>
      )}

      {/* Dívidas de origem */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-wider">Dívidas a transformar</span>
          {escolhidas.length > 0 && (
            <span className="text-[9px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-850">
              Saldo somado: {formatCurrency(soma)}
            </span>
          )}
        </div>

        {candidatas.length > 0 ? (
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {candidatas.map(({ debt, saldo, bloqueioAte }) => {
              const marcada = selecionadas.includes(debt.id) && !bloqueioAte;
              return (
                <div
                  key={debt.id}
                  onClick={() => {
                    if (bloqueioAte) return;
                    alternar(debt.id);
                    setValorEditado(null);
                  }}
                  className={`flex items-start justify-between gap-2 p-2.5 rounded-lg border text-[11px] select-none transition-subtle ${
                    bloqueioAte
                      ? 'border-zinc-900/40 opacity-40 cursor-not-allowed text-zinc-600'
                      : marcada
                      ? 'border-zinc-700 bg-zinc-900/40 text-zinc-200 cursor-pointer'
                      : 'border-zinc-900 bg-zinc-950 text-zinc-400 hover:border-zinc-800 cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex-shrink-0">
                      {marcada ? (
                        <CheckSquare className="w-3.5 h-3.5 text-zinc-400" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-zinc-700" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <span className="font-semibold block truncate">{debt.descricao}</span>
                      <span className="text-[9px] text-zinc-550 block">
                        {bloqueioAte
                          ? `Tem abatimento em ${formatDate(bloqueioAte)} — escolha uma data a partir dele`
                          : `${debt.taxa_juros}% ao ${(debt.periodo_juros ?? 'Mês').toLowerCase()} · desde ${formatDate(debt.data_divida)}`}
                      </span>
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-zinc-300 flex-shrink-0">{formatCurrency(saldo)}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-4 bg-zinc-950/40 rounded-lg border border-zinc-900 text-[10px] text-zinc-650 italic">
            Nenhuma dívida com saldo nesta data.
          </div>
        )}
      </div>

      {/* A dívida nova */}
      {escolhidas.length > 0 && (
        <div className="space-y-3 border-t border-zinc-900 pt-3 animate-fadeIn">
          <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-wider block">Dívida nova</span>

          <input
            type="text"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder={nomeSugerido}
            className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-200 placeholder-zinc-600 focus-minimal"
          />

          <div className="space-y-1">
            <label className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider block">Novo valor</label>
            <div className="relative">
              <span className="absolute left-3 top-2 text-zinc-600 text-xs font-mono">R$</span>
              <input
                type="number"
                value={valorEditado ?? soma.toFixed(2)}
                onChange={(e) => setValorEditado(e.target.value)}
                step="0.01"
                min="0.01"
                className="w-full bg-zinc-950 border border-zinc-900 rounded-lg pl-8 pr-3 py-2 text-xs text-zinc-200 focus-minimal font-mono"
              />
            </div>
            <span className="text-[9px] text-zinc-550 block">
              {Math.abs(diferenca) < 0.01
                ? 'Igual ao saldo somado.'
                : diferenca < 0
                ? `Desconto de ${formatCurrency(-diferenca)} sobre o saldo.`
                : `Acréscimo de ${formatCurrency(diferenca)} sobre o saldo (multa, tarifa).`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider block">Novos juros (%)</label>
              <input
                type="number"
                value={taxa}
                onChange={(e) => setTaxa(e.target.value)}
                step="0.01"
                min="0"
                className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-200 focus-minimal font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider block">Período</label>
              <div className="relative">
                <select
                  value={periodo}
                  onChange={(e) => setPeriodo(e.target.value as 'Dia' | 'Mês' | 'Ano')}
                  className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-200 focus-minimal appearance-none cursor-pointer"
                >
                  <option value="Dia" className="bg-zinc-900">Por Dia</option>
                  <option value="Mês" className="bg-zinc-900">Por Mês</option>
                  <option value="Ano" className="bg-zinc-900">Por Ano</option>
                </select>
                <ChevronDown className="absolute right-3 top-2.5 w-3.5 h-3.5 text-zinc-500 pointer-events-none" />
              </div>
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={confirmar}
        disabled={!podeSalvar}
        className="w-full py-2.5 mt-1 bg-white hover:bg-zinc-200 text-zinc-950 font-bold rounded-lg active:scale-[0.98] transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer flex items-center justify-center gap-1.5 text-xs uppercase tracking-wider"
      >
        {salvando ? (
          <div className="w-4 h-4 border-2 border-zinc-950 border-t-transparent rounded-full animate-spin" />
        ) : (
          <>
            <Shuffle className="w-3.5 h-3.5" />
            {escolhidas.length > 1 ? `Juntar ${escolhidas.length} dívidas em 1` : 'Transformar dívida'}
          </>
        )}
      </button>
    </div>
  );
}
