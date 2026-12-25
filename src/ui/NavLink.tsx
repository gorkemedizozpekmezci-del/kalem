import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

interface NavLinkProps {
  href: string;
  isCurrent: boolean;
  icon: IconName;
  children: ReactNode;
}

export function NavLink({ href, isCurrent, icon, children }: NavLinkProps) {
  return (
    <a
      href={href}
      aria-current={isCurrent ? 'page' : undefined}
      className="inline-flex min-h-9 items-center gap-1.5 border-b-2 border-transparent px-3 text-sm font-medium text-stone-700 hover:text-stone-950 aria-[current=page]:border-brand aria-[current=page]:font-semibold aria-[current=page]:text-brand"
    >
      <Icon name={icon} />
      {children}
    </a>
  );
}
