import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { db, generateUUID, isSupabaseConfigured } from './supabaseClient';
import type { Debt, Payment } from './utils/calculations';
import type { SavedFlow } from './utils/simulation';
import type { DadosTransformacao } from './components/TransformarDividas';
import { Dashboard } from './components/Dashboard';
import { DebtForm } from './components/DebtForm';
import { DebtList } from './components/DebtList';
import { PaymentModal } from './components/PaymentModal';
import { SetupInstructions } from './components/SetupInstructions';
import { NotesSection } from './components/NotesSection';
import { PaymentForm } from './components/PaymentForm';
import { GlobalPaymentsList } from './components/GlobalPaymentsList';
import { FlowSimulator } from './components/FlowSimulator';
import { SavedFlowsList } from './components/SavedFlowsList';
import { ProximaMovimentacao } from './components/ProximaMovimentacao';
import { Loader2, FlaskConical, ListOrdered, LineChart, Plus, Menu } from 'lucide-react';
import { runMathTests } from './utils/calculations.test';

// Os gráficos só são baixados quando o painel é aberto.
const RentabilidadePanel = lazy(() =>
  import('./components/RentabilidadePanel').then((m) => ({ default: m.RentabilidadePanel }))
);

function App() {
  const [debts, setDebts] = useState<Debt[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDebt, setSelectedDebt] = useState<Debt | null>(null);
  const [simulatorTab, setSimulatorTab] = useState<'calendario' | 'fluxo' | null>(null);
  /** Rentabilidade aberta: `fluxo` null = só dados reais; um fluxo = reais + planejado. */
  const [rentabilidade, setRentabilidade] = useState<{ fluxo: SavedFlow | null } | null>(null);
  const [menuAberto, setMenuAberto] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  /** Formulário aberto pelo cabeçalho — um por vez; clicar de novo fecha. */
  const [formAberto, setFormAberto] = useState<'divida' | 'abatimento' | null>(null);
  const alternarForm = (qual: 'divida' | 'abatimento') => setFormAberto((atual) => (atual === qual ? null : qual));
  const [flows, setFlows] = useState<SavedFlow[]>([]);
  const [flowsIndisponiveis, setFlowsIndisponiveis] = useState(false);
  /** Fluxo salvo aberto no simulador; null = simulação nova. */
  const [simulatorFlow, setSimulatorFlow] = useState<SavedFlow | null>(null);

  // Fecha o menu de seções ao clicar fora ou apertar Esc.
  useEffect(() => {
    if (!menuAberto) return;
    const fora = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenuAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [menuAberto]);

  // Executa testes matemáticos de comprovação no console para verificação
  useEffect(() => {
    runMathTests();
  }, []);

  // 1. Carrega dados iniciais do Supabase ou Mock Local
  const fetchData = async () => {
    setLoading(true);
    try {
      const [debtsRes, paymentsRes] = await Promise.all([
        db.from('dividas').select('*'),
        db.from('abatimentos').select('*'),
      ]);

      if (debtsRes.error) throw debtsRes.error;
      if (paymentsRes.error) throw paymentsRes.error;

      setDebts(debtsRes.data || []);
      setPayments(paymentsRes.data || []);
    } catch (err) {
      console.error('Erro ao carregar dados:', err);
    } finally {
      setLoading(false);
    }
  };

  /**
   * Carregado à parte: se a tabela `fluxos_salvos` ainda não existir no
   * Supabase, as dívidas e abatimentos continuam funcionando normalmente.
   */
  const fetchFlows = async () => {
    try {
      const { data, error } = await db.from('fluxos_salvos').select('*');
      if (error) throw error;
      const lista = (data || []) as SavedFlow[];
      lista.sort((a, b) => b.created_at.localeCompare(a.created_at));
      setFlows(lista);
      setFlowsIndisponiveis(false);
    } catch (err) {
      console.error('Erro ao carregar fluxos salvos:', err);
      setFlowsIndisponiveis(true);
    }
  };

  useEffect(() => {
    fetchData();
    fetchFlows();
  }, []);

  // 2. Configura Sincronização em Tempo Real (Realtime)
  useEffect(() => {
    // Subscreve a atualizações nas duas tabelas
    const debtsChannel = db
      .channel('realtime_debts')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'dividas' },
        (payload: any) => {
          const { eventType, new: newRecord, old: oldRecord } = payload;
          
          setDebts((prevDebts) => {
            if (eventType === 'INSERT') {
              // Adiciona se não existir
              if (prevDebts.some((d) => d.id === newRecord.id)) return prevDebts;
              return [newRecord as Debt, ...prevDebts];
            }
            if (eventType === 'UPDATE') {
              return prevDebts.map((d) => (d.id === newRecord.id ? (newRecord as Debt) : d));
            }
            if (eventType === 'DELETE') {
              return prevDebts.filter((d) => d.id !== oldRecord.id);
            }
            return prevDebts;
          });
        }
      )
      .subscribe();

    const paymentsChannel = db
      .channel('realtime_payments')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'abatimentos' },
        (payload: any) => {
          const { eventType, new: newRecord, old: oldRecord } = payload;

          setPayments((prevPayments) => {
            if (eventType === 'INSERT') {
              if (prevPayments.some((p) => p.id === newRecord.id)) return prevPayments;
              return [newRecord as Payment, ...prevPayments];
            }
            if (eventType === 'DELETE') {
              return prevPayments.filter((p) => p.id !== oldRecord.id);
            }
            return prevPayments;
          });
        }
      )
      .subscribe();

    return () => {
      debtsChannel.unsubscribe();
      paymentsChannel.unsubscribe();
    };
  }, []);

  // 3. Ações: Adicionar Dívida
  const handleAddDebt = async (newDebt: Omit<Debt, 'id' | 'created_at'>) => {
    try {
      const { data, error } = await db.from('dividas').insert(newDebt);
      if (error) throw error;
      
      // Se estiver rodando offline/mock, o trigger manual atualiza a UI local
      if (data && !isSupabaseConfigured) {
        setDebts((prev) => [data[0], ...prev]);
      }
      return true;
    } catch (err) {
      console.error('Erro ao adicionar dívida:', err);
      if (isSupabaseConfigured) {
        alert('Falha ao registrar dívida. Se você conectou o Supabase recentemente, certifique-se de executar o novo código SQL fornecido na aba de configurações (Modo Offline / Nuvem) no console do seu Supabase para criar as tabelas e a coluna "periodo_juros"!');
      } else {
        alert('Falha ao registrar dívida. Verifique o console de desenvolvimento do navegador.');
      }
      return false;
    }
  };

  // 4. Ações: Adicionar Abatimento com Alocações Específicas
  const handleAddAllocatedPayments = async (
    allocations: { id_divida: string; valor: number }[],
    data: string,
    descricao = ''
  ) => {
    try {
      const nome = descricao.trim();
      const newPayments = allocations.map((alloc) => ({
        valor: alloc.valor,
        data_pagamento: data,
        id_divida: alloc.id_divida,
        // Só vai no insert quando preenchida: sem a coluna no banco, o abatimento sem nome continua funcionando.
        ...(nome ? { descricao: nome } : {}),
      }));

      const { data: payData, error } = await db.from('abatimentos').insert(newPayments);
      if (error) {
        if (nome && /descricao/i.test(String(error.message ?? ''))) {
          alert('A coluna "descricao" ainda não existe na tabela abatimentos. Rode no SQL Editor do Supabase:\n\nalter table abatimentos add column if not exists descricao text;');
        }
        throw error;
      }

      if (payData && !isSupabaseConfigured) {
        const addedPayments = Array.isArray(payData) ? payData : [payData];
        // O mock também dispara o realtime: sem filtrar, o abatimento aparecia duplicado.
        setPayments((prev) => [...prev, ...addedPayments.filter((a) => !prev.some((p) => p.id === a.id))]);
      }
      return true;
    } catch (err) {
      console.error('Erro ao adicionar abatimento:', err);
      alert('Erro ao registrar abatimento.');
      return false;
    }
  };

  // 5. Ações: Remover Abatimento
  const handleDeletePayment = async (idPayment: string) => {
    try {
      const { error } = await db.from('abatimentos').delete().eq('id', idPayment);
      if (error) throw error;

      if (!isSupabaseConfigured) {
        setPayments((prev) => prev.filter((p) => p.id !== idPayment));
      }
    } catch (err) {
      console.error('Erro ao remover pagamento:', err);
    }
  };

  // 5b. Ações: Transformar dívidas (alterar uma ou juntar várias numa nova)
  const handleTransformar = async (dados: DadosTransformacao): Promise<boolean> => {
    const idTransformacao = generateUUID();
    const novaDivida = {
      id: generateUUID(),
      data_divida: dados.data,
      descricao: dados.nova.descricao,
      valor_inicial: dados.nova.valor_inicial,
      taxa_juros: dados.nova.taxa_juros,
      tipo_juros: 'Compostos' as const,
      periodo_juros: dados.nova.periodo_juros,
      status: 'Ativa' as const,
      id_transformacao: idTransformacao,
    };
    const avisoColuna = () =>
      alert(
        'A coluna "id_transformacao" ainda não existe no Supabase. Rode no SQL Editor:\n\n' +
          'alter table dividas add column if not exists id_transformacao uuid;\n' +
          'alter table abatimentos add column if not exists id_transformacao uuid;'
      );

    // 1. A dívida nova primeiro: se ela falhar, nada foi quitado.
    const { data: debtData, error: debtError } = await db.from('dividas').insert(novaDivida);
    if (debtError) {
      console.error('Erro ao criar a dívida da transformação:', debtError);
      if (/id_transformacao/i.test(String(debtError.message ?? ''))) avisoColuna();
      else alert('Falha ao transformar as dívidas.');
      return false;
    }

    // 2. As conversões: cada origem é quitada pelo saldo da data.
    const conversoes = dados.origens.map((o) => ({
      id_divida: o.id,
      valor: o.saldo,
      data_pagamento: dados.data,
      descricao: `Transformada em "${dados.nova.descricao}"`,
      id_transformacao: idTransformacao,
    }));
    const { data: payData, error: payError } = await db.from('abatimentos').insert(conversoes);
    if (payError) {
      // Sem as conversões a dívida nova duplicaria o saldo: desfaz.
      console.error('Erro ao quitar as dívidas de origem:', payError);
      await db.from('dividas').delete().eq('id', novaDivida.id);
      if (/id_transformacao/i.test(String(payError.message ?? ''))) avisoColuna();
      else alert('Falha ao transformar as dívidas. Nada foi alterado.');
      return false;
    }

    if (!isSupabaseConfigured) {
      const criada = (debtData?.[0] ?? novaDivida) as Debt;
      setDebts((prev) => (prev.some((d) => d.id === criada.id) ? prev : [criada, ...prev]));
      const novos = (Array.isArray(payData) ? payData : [payData]) as Payment[];
      setPayments((prev) => [...prev, ...novos.filter((a) => !prev.some((p) => p.id === a.id))]);
    }
    return true;
  };

  /** Desfaz: apaga as conversões (as origens voltam a correr) e a dívida nova. */
  const handleDesfazerTransformacao = async (idTransformacao: string) => {
    try {
      const { error: e1 } = await db.from('abatimentos').delete().eq('id_transformacao', idTransformacao);
      if (e1) throw e1;
      const { error: e2 } = await db.from('dividas').delete().eq('id_transformacao', idTransformacao);
      if (e2) throw e2;
      if (!isSupabaseConfigured) {
        const removidas = new Set(debts.filter((d) => d.id_transformacao === idTransformacao).map((d) => d.id));
        setPayments((prev) => prev.filter((p) => p.id_transformacao !== idTransformacao && !removidas.has(p.id_divida)));
        setDebts((prev) => prev.filter((d) => d.id_transformacao !== idTransformacao));
      }
    } catch (err) {
      console.error('Erro ao desfazer a transformação:', err);
      alert('Erro ao desfazer a transformação.');
    }
  };

  // 6. Ações: Excluir Dívida
  const handleDeleteDebt = async (idDivida: string) => {
    // A dívida nascida de uma transformação sai junto com as conversões.
    const alvo = debts.find((d) => d.id === idDivida);
    if (alvo?.id_transformacao) {
      await handleDesfazerTransformacao(alvo.id_transformacao);
      return;
    }
    try {
      const { error } = await db.from('dividas').delete().eq('id', idDivida);
      if (error) throw error;

      if (!isSupabaseConfigured) {
        setDebts((prev) => prev.filter((d) => d.id !== idDivida));
        setPayments((prev) => prev.filter((p) => p.id_divida !== idDivida));
      }
    } catch (err) {
      console.error('Erro ao excluir dívida:', err);
    }
  };

  // 7. Ações: Salvar Fluxo Simulado (com id, sobrescreve o existente)
  const handleSaveFlow = async (dados: {
    id?: string;
    nome: string;
    dividas: Debt[];
    abatimentos: Payment[];
  }): Promise<SavedFlow | null> => {
    const agora = new Date().toISOString();
    try {
      if (dados.id) {
        const changes = {
          nome: dados.nome,
          dividas: dados.dividas,
          abatimentos: dados.abatimentos,
          updated_at: agora,
        };
        const { error } = await db.from('fluxos_salvos').update(changes).eq('id', dados.id);
        if (error) throw error;

        const atual = flows.find((f) => f.id === dados.id);
        const salvo: SavedFlow = { ...(atual as SavedFlow), id: dados.id, ...changes };
        setFlows((prev) => prev.map((f) => (f.id === dados.id ? salvo : f)));
        return salvo;
      }

      // O id nasce no cliente para que o fluxo possa ser atualizado sem reler a tabela.
      const novo: SavedFlow = {
        id: generateUUID(),
        created_at: agora,
        updated_at: agora,
        nome: dados.nome,
        dividas: dados.dividas,
        abatimentos: dados.abatimentos,
      };
      const { error } = await db.from('fluxos_salvos').insert(novo);
      if (error) throw error;

      setFlows((prev) => [novo, ...prev]);
      setFlowsIndisponiveis(false);
      return novo;
    } catch (err) {
      console.error('Erro ao salvar fluxo:', err);
      alert(
        isSupabaseConfigured
          ? 'Falha ao salvar o fluxo. Confirme que a tabela "fluxos_salvos" foi criada no SQL Editor do Supabase.'
          : 'Falha ao salvar o fluxo. Verifique o console de desenvolvimento do navegador.'
      );
      return null;
    }
  };

  // 8. Ações: Excluir Fluxo Simulado
  const handleDeleteFlow = async (id: string) => {
    try {
      const { error } = await db.from('fluxos_salvos').delete().eq('id', id);
      if (error) throw error;
      setFlows((prev) => prev.filter((f) => f.id !== id));
    } catch (err) {
      console.error('Erro ao excluir fluxo:', err);
      alert('Erro ao excluir o fluxo.');
    }
  };

  const abrirSimulador = (tab: 'calendario' | 'fluxo', flow: SavedFlow | null = null) => {
    setSimulatorFlow(flow);
    setSimulatorTab(tab);
  };



  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-zinc-950 text-zinc-100 flex flex-col items-center overflow-x-hidden">
      {/* Header Container */}
      <header className="w-full max-w-[28rem] md:max-w-3xl lg:max-w-6xl px-4 pt-6 pb-3 flex items-center justify-between">
        {/* Menu de seções: simulador, fluxo simplificado e rentabilidade */}
        <div ref={menuRef} className="relative">
          <button
            onClick={() => setMenuAberto((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
              menuAberto
                ? 'bg-zinc-800 border-zinc-700 text-zinc-100'
                : 'bg-zinc-950 hover:bg-zinc-900 border-zinc-800 text-zinc-300'
            }`}
            aria-haspopup="menu"
            aria-expanded={menuAberto}
          >
            <Menu className="w-3.5 h-3.5" /> Menu
          </button>

          {menuAberto && (
            <div
              role="menu"
              className="absolute left-0 top-full mt-1.5 z-40 w-56 p-1 rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl shadow-black/60 animate-fadeIn"
            >
              {[
                { rotulo: 'Simular Fluxo', Icone: FlaskConical, acao: () => abrirSimulador('calendario') },
                { rotulo: 'Fluxo Simplificado', Icone: ListOrdered, acao: () => abrirSimulador('fluxo') },
                { rotulo: 'Rentabilidade Real', Icone: LineChart, acao: () => setRentabilidade({ fluxo: null }) },
              ].map(({ rotulo, Icone, acao }) => (
                <button
                  key={rotulo}
                  role="menuitem"
                  onClick={() => {
                    setMenuAberto(false);
                    acao();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                >
                  <Icone className="w-3.5 h-3.5 text-zinc-500" />
                  {rotulo}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Ações principais: registrar dívida e abatimento */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            onClick={() => alternarForm('divida')}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
              formAberto === 'divida'
                ? 'bg-zinc-300 text-zinc-950'
                : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-950'
            }`}
            aria-expanded={formAberto === 'divida'}
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" /> Dívida
          </button>
          <button
            onClick={() => alternarForm('abatimento')}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
              formAberto === 'abatimento'
                ? 'bg-zinc-800 border-zinc-700 text-zinc-100'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300'
            }`}
            aria-expanded={formAberto === 'abatimento'}
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" /> Abatimento
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="w-full max-w-[28rem] md:max-w-3xl lg:max-w-6xl flex-1 lg:min-h-0 flex flex-col py-2">
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center py-20 text-zinc-550 space-y-3">
            <Loader2 className="w-5 h-5 animate-spin text-zinc-500" />
            <p className="text-[11px] font-medium tracking-wide text-zinc-600">Sincronizando saldos...</p>
          </div>
        ) : (
          <>
            {/* PC: tela fixa em duas colunas — painel até as anotações à esquerda, listas à direita com
                rolagem própria. Celular e tablet: uma coluna, mesma ordem, a página rola inteira. */}
            <div className="lg:flex-1 lg:min-h-0 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-4">
            <div className="space-y-4 lg:space-y-0 lg:min-h-0 lg:overflow-y-auto">
            {/* Formulários abertos pelos botões do cabeçalho, logo abaixo dele */}
            {formAberto && (
              <div className="px-4 mb-4">
                <DebtForm
                  isOpen={formAberto === 'divida'}
                  onClose={() => setFormAberto(null)}
                  onAddDebt={handleAddDebt}
                  debts={debts}
                  payments={payments}
                  onTransformar={handleTransformar}
                />
                <PaymentForm
                  isOpen={formAberto === 'abatimento'}
                  onClose={() => setFormAberto(null)}
                  debts={debts}
                  payments={payments}
                  onAddPayment={handleAddAllocatedPayments}
                />
              </div>
            )}

            {/* Dashboard no topo */}
            <Dashboard debts={debts} payments={payments}>
              <ProximaMovimentacao flows={flows} debts={debts} payments={payments} />
            </Dashboard>

            {/* Banner de setup caso não esteja configurado */}
            {!isSupabaseConfigured && <SetupInstructions />}

            {/* Seção de Anotações */}
            <NotesSection />
            </div>

            {/* Listas: fluxos planejados, dívidas e abatimentos */}
            <div className="flex-1 space-y-4 mt-4 lg:mt-0 lg:min-h-0 lg:overflow-y-auto">
              <SavedFlowsList
                flows={flows}
                debts={debts}
                payments={payments}
                indisponivel={flowsIndisponiveis}
                onOpenFlow={(flow) => abrirSimulador('calendario', flow)}
                onOpenRentabilidade={(flow) => setRentabilidade({ fluxo: flow })}
                onDeleteFlow={handleDeleteFlow}
              />
              <DebtList
                debts={debts}
                payments={payments}
                onSelectDebt={(d) => setSelectedDebt(d)}
              />
              <GlobalPaymentsList
                debts={debts}
                payments={payments}
                onDeletePayment={handleDeletePayment}
                onDesfazerTransformacao={handleDesfazerTransformacao}
              />
            </div>
            </div>
          </>
        )}
      </main>

      {/* Simulador de Fluxo (calendário + fluxo simplificado) */}
      {simulatorTab && (
        <FlowSimulator
          key={simulatorFlow?.id ?? 'nova'}
          debts={debts}
          payments={payments}
          initialTab={simulatorTab}
          initialFlow={simulatorFlow}
          onSaveFlow={handleSaveFlow}
          onClose={() => {
            setSimulatorTab(null);
            setSimulatorFlow(null);
          }}
        />
      )}

      {/* Rentabilidade Real: indicadores e gráficos contra o IPCA */}
      {rentabilidade && (
        <Suspense fallback={null}>
          <RentabilidadePanel
            key={rentabilidade.fluxo?.id ?? 'real'}
            debts={debts}
            payments={payments}
            fluxo={rentabilidade.fluxo}
            onClose={() => setRentabilidade(null)}
          />
        </Suspense>
      )}

      {/* Modal de Abatimentos / Drawer */}
      {selectedDebt && (
        <PaymentModal
          debt={selectedDebt}
          payments={payments}
          onClose={() => setSelectedDebt(null)}
          onDeleteDebt={handleDeleteDebt}
        />
      )}
    </div>
  );
}

export default App;
