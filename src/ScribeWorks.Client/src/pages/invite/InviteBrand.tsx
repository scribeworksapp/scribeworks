import type { ReactNode } from 'react';
import lockupDark from '../../assets/lockup-dark.svg';
import lockupLight from '../../assets/lockup-light.svg';

// The centred card both the sign-in and invite pages sit in.
export function InviteBrand({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center px-6">
      <div className="panel grid w-full max-w-[380px] justify-items-center gap-6 rounded-2xl p-8 text-center">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcSet={lockupDark} />
          <img src={lockupLight} alt="ScribeWorks" className="h-[30px] w-auto" />
        </picture>
        {children}
      </div>
    </div>
  );
}
