import { render } from '@testing-library/react-native';
import { createFakeHeadStartRunner } from '../core/headStart/fakeHeadStarts';
import { HeadStartHost } from './HeadStartHost';
import { ServicesProvider } from './ServicesProvider';

describe('HeadStartHost', () => {
  it('HeadStartHost_StartsOnce: two mounts and a re-render start the runner once', async () => {
    const headStarts = createFakeHeadStartRunner();
    const tree = (
      <ServicesProvider overrides={{ headStarts }}>
        <HeadStartHost />
        <HeadStartHost />
      </ServicesProvider>
    );

    const screen = await render(tree);
    await screen.rerender(tree);

    expect(headStarts.started).toHaveLength(1);
    expect(headStarts.started[0]?.platform).toMatch(/^(android|ios)$/);
  });

  it('starts a different runner on its own', async () => {
    const first = createFakeHeadStartRunner();
    const second = createFakeHeadStartRunner();

    await render(
      <ServicesProvider overrides={{ headStarts: first }}>
        <HeadStartHost />
      </ServicesProvider>,
    );
    await render(
      <ServicesProvider overrides={{ headStarts: second }}>
        <HeadStartHost />
      </ServicesProvider>,
    );

    expect(first.started).toHaveLength(1);
    expect(second.started).toHaveLength(1);
  });
});
