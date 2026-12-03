interface PaginacaoProps {
  pagina: number;
  totalPaginas: number;
  onPagina: (p: number) => void;
}

/** Anterior / Página X de Y / Próxima — some quando há uma página só. */
export function Paginacao({ pagina, totalPaginas, onPagina }: PaginacaoProps) {
  if (totalPaginas <= 1) return null;

  const botao =
    'px-2.5 py-1.5 bg-zinc-900/50 hover:bg-zinc-900 border border-zinc-900 rounded hover:text-white text-zinc-500 transition-colors cursor-pointer disabled:opacity-20 disabled:pointer-events-none';

  return (
    <div className="flex items-center justify-between pt-3 border-t border-zinc-900/60 text-[9px] uppercase tracking-wider font-semibold">
      <button onClick={() => onPagina(Math.max(1, pagina - 1))} disabled={pagina === 1} className={botao}>
        Anterior
      </button>

      <span className="text-zinc-500">
        Página <span className="text-zinc-300 font-mono">{pagina}</span> de{' '}
        <span className="text-zinc-300 font-mono">{totalPaginas}</span>
      </span>

      <button onClick={() => onPagina(Math.min(totalPaginas, pagina + 1))} disabled={pagina === totalPaginas} className={botao}>
        Próxima
      </button>
    </div>
  );
}
