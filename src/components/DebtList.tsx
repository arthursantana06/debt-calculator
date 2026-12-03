import { useState } from 'react';
import { FolderKanban, Archive } from 'lucide-react';
import { calculateDebtDetails } from '../utils/calculations';
import type { Debt, Payment } from '../utils/calculations';
import { DebtItem } from './DebtItem';
import { SearchBar } from './SearchBar';
import { PERIODO_VAZIO, dentroDoPeriodo } from '../utils/periodo';
import type { Periodo } from '../utils/periodo';
import { Paginacao } from './Paginacao';

interface DebtListProps {
  debts: Debt[];
  payments: Payment[];
  onSelectDebt: (debt: Debt) => void;
}

export function DebtList({ debts, payments, onSelectDebt }: DebtListProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [periodo, setPeriodo] = useState<Periodo>(PERIODO_VAZIO);
  const [currentPage, setCurrentPage] = useState(1);
  const [mostrarArquivadas, setMostrarArquivadas] = useState(false);
  const ITEMS_PER_PAGE = 5;

  // Filtra as dívidas
  const filteredDebts = debts.filter((debt) => {
    // Busca por descrição/motivo e, se definido, pela data da dívida
    return (
      debt.descricao.toLowerCase().includes(searchTerm.toLowerCase()) && dentroDoPeriodo(debt.data_divida, periodo)
    );
  });

  /**
   * Arquivada = saldo zerado (ou marcada como quitada à mão). Uma dívida que
   * ainda não começou também tem saldo zero, mas não está quitada — por isso o
   * `vigente` na condição.
   */
  const arquivadas: Debt[] = [];
  const ativas: Debt[] = [];
  filteredDebts.forEach((debt) => {
    const d = calculateDebtDetails(debt, payments);
    (d.vigente && d.statusCalculado === 'Quitada' ? arquivadas : ativas).push(debt);
  });

  const handleSearchChange = (v: string) => {
    setSearchTerm(v);
    setCurrentPage(1); // Reseta a página ao realizar pesquisa
  };
  const handlePeriodoChange = (p: Periodo) => {
    setPeriodo(p);
    setCurrentPage(1);
  };
  const filtrando = Boolean(searchTerm || periodo.de || periodo.ate);

  // Lógica de Paginação — só as dívidas em aberto entram na paginação
  const totalItems = ativas.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / ITEMS_PER_PAGE));
  const paginaAtual = Math.min(currentPage, totalPages);
  const startIndex = (paginaAtual - 1) * ITEMS_PER_PAGE;
  const paginatedDebts = ativas.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  return (
    <div className="w-full px-4 space-y-4">
      {/* Busca por motivo; a lupa abre o filtro por período */}
      <SearchBar
        termo={searchTerm}
        onTermo={handleSearchChange}
        periodo={periodo}
        onPeriodo={handlePeriodoChange}
        placeholder="Pesquisar por motivo..."
        rotuloData="data da dívida"
      />

      {/* Lista de Cards */}
      <div className="space-y-3.5 pb-2">
        {paginatedDebts.length > 0 ? (
          paginatedDebts.map((debt) => (
            <DebtItem
              key={debt.id}
              debt={debt}
              payments={payments}
              onClick={onSelectDebt}
            />
          ))
        ) : (
          <div className="text-center py-12 px-4 rounded-xl border border-dashed border-zinc-900 bg-zinc-900/5">
            <FolderKanban className="w-10 h-10 text-zinc-700 mx-auto mb-3 stroke-[1.2]" />
            <h5 className="font-semibold text-zinc-400 text-xs uppercase tracking-wider">Nenhuma dívida em aberto</h5>
            <p className="text-[11px] text-zinc-650 mt-1 max-w-xs mx-auto leading-relaxed">
              {filtrando
                ? 'Nenhum resultado corresponde à sua pesquisa.'
                : arquivadas.length > 0
                  ? 'Tudo quitado. As dívidas encerradas ficam no arquivo abaixo.'
                  : 'Cadastre uma nova dívida acima para começar a controlar os saldos.'}
            </p>
          </div>
        )}
      </div>

      <Paginacao pagina={paginaAtual} totalPaginas={totalPages} onPagina={setCurrentPage} />

      {/* Dívidas arquivadas — fora do fluxo principal, atrás de um link */}
      {arquivadas.length > 0 && (
        <div className="pt-1 pb-8 space-y-3.5">
          <div className="flex justify-center">
            <button
              onClick={() => setMostrarArquivadas((v) => !v)}
              className="flex items-center gap-1.5 text-[10px] text-zinc-650 hover:text-zinc-400 transition-colors cursor-pointer underline underline-offset-4 decoration-zinc-800 hover:decoration-zinc-600"
            >
              <Archive className="w-3 h-3" />
              {mostrarArquivadas ? 'Ocultar' : 'Ver'} dívidas arquivadas ({arquivadas.length})
            </button>
          </div>

          {mostrarArquivadas &&
            arquivadas.map((debt) => (
              <div key={debt.id} className="opacity-60 hover:opacity-100 transition-opacity">
                <DebtItem debt={debt} payments={payments} onClick={onSelectDebt} />
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
