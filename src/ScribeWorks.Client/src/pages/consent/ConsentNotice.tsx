import type { ReactNode } from 'react';
import { WarnIcon } from '../../components/icons';

// A notice with an icon and a bold line, so it never rests on colour alone. "wait" is S10, "danger" is S12.
export function ConsentNotice({
  tone,
  title,
  children,
}: {
  tone: 'wait' | 'danger';
  title: string;
  children?: ReactNode;
}) {
  const colours = tone === 'wait' ? 'bg-wait-soft text-wait' : 'bg-danger-soft text-danger';
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`grid gap-1 rounded-xl px-4 py-3 text-[14px] ${colours}`}
    >
      <p className="flex items-center gap-2 font-semibold">
        <WarnIcon size={18} />
        {title}
      </p>
      {children && <p className="pl-[26px]">{children}</p>}
    </div>
  );
}
