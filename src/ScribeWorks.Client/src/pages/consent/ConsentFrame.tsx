import type { ReactNode } from 'react';
import lockupDark from '../../assets/lockup-dark.svg';
import lockupLight from '../../assets/lockup-light.svg';

// The centred card every consent state sits in. It is not inside the app shell. Below 480 px
// the card loses its margin and padding so the page reads as P11 on a phone.
export function ConsentFrame({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-start px-3 py-8 sm:place-items-center sm:px-6">
      <div className="panel grid w-full max-w-[440px] gap-5 rounded-2xl p-5 sm:p-8">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcSet={lockupDark} />
          <img src={lockupLight} alt="ScribeWorks" className="h-[30px] w-auto" />
        </picture>
        {children}
      </div>
    </main>
  );
}
