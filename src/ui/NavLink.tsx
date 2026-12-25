import type { ReactNode } from 'react';

interface NavLinkProps {
  href: string;
  isCurrent: boolean;
  children: ReactNode;
}

export function NavLink({ href, isCurrent, children }: NavLinkProps) {
  return (
    <a
      href={href}
      aria-current={isCurrent ? 'page' : undefined}
      className="inline-flex min-h-9 items-center border-b-2 border-transparent px-3 text-sm font-medium text-slate-700 hover:text-slate-950 aria-[current=page]:border-brand aria-[current=page]:text-brand"
    >
      {children}
    </a>
  );
}
