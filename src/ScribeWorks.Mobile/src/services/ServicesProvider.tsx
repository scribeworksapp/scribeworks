import { createContext, useContext, useState, type ReactNode } from 'react';
import { createCoreFakeServices } from './coreFakeServices';
import { getAppServices } from './appServices';
import type { Services } from './Services';

const ServicesContext = createContext<Services | null>(null);
let fallback: Services | null = null;

// Specs pass `overrides`; the rest come from the runtime's one services instance.
export function ServicesProvider({
  overrides,
  children,
}: {
  overrides?: Partial<Services>;
  children: ReactNode;
}) {
  const [services] = useState<Services>(() => ({ ...getAppServices(), ...overrides }));
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

// With no provider mounted this is the core fakes, so a screen renders in a spec without the root layout.
export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (services) return services;
  fallback ??= createCoreFakeServices();
  return fallback;
}
