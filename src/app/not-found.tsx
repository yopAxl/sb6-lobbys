import Link from 'next/link';
import { ArrowLeft, SearchX } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center px-4 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--enemy-border)] bg-[var(--enemy-bg)] text-[var(--enemy-fg)]">
        <SearchX className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
        Participante no encontrado
      </h1>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">
        El streamer o enlace que buscas no figura en el listado oficial de SoloBoom 2026 (#SB6).
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex items-center gap-2 rounded-md bg-[var(--accent-gold)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-gold-fg)] hover:bg-[var(--accent-gold-hover)]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Volver al buscador
      </Link>
    </div>
  );
}
