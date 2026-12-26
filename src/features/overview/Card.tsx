import type { ReactNode } from 'react';

interface CardProps {
  title: string;
  note?: string;
  children: ReactNode;
}

export function Card({ title, note, children }: CardProps) {
  return (
    <section className="rounded-lg border border-stone-200 bg-white p-4 sm:p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {note !== undefined && <p className="mt-0.5 text-sm text-stone-600">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}
