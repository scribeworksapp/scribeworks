import type { ReactNode } from 'react';
import { Icon } from '../../components/icons';

// A danger notice: an icon, a bold line, and optional detail, so it never rests on colour alone.
export function AlertNotice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div
      role="alert"
      className="grid w-full gap-1 rounded-xl bg-danger-soft px-4 py-3 text-left text-[14px] text-danger"
    >
      <p className="flex items-center gap-2 font-semibold">
        <Icon size={18}>
          <path d="M12 4 3 20h18L12 4ZM12 10v4M12 17h.01" />
        </Icon>
        {title}
      </p>
      {children && <p className="pl-[26px]">{children}</p>}
    </div>
  );
}
