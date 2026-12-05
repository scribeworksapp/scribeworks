import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ServicesProvider } from '../src/services/ServicesProvider';
import { scenarios } from './scenarios';

// ?screen=<scenario name>. The page sets data-ready on the phone once the screen has settled; the spec waits for it.
async function main() {
  const name = new URLSearchParams(location.search).get('screen') ?? '';
  const scenario = (scenarios as Record<string, (typeof scenarios)[keyof typeof scenarios]>)[name];
  const phone = document.getElementById('phone')!;
  if (!scenario) return void (phone.dataset.ready = `unknown screen ${name}`);
  const overrides = (await scenario.seed?.()) ?? {};
  const { Screen } = scenario;
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ServicesProvider overrides={overrides}>
        <Screen />
      </ServicesProvider>
    </StrictMode>,
  );
  await new Promise((resolve) => setTimeout(resolve, 300));
  await scenario.after?.();
  await document.fonts.ready;
  phone.dataset.ready = 'yes';
}

void main();
