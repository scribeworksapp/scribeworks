import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { createFakeSources } from '../core/sources/fakeSources';
import type { SourcesRegistry } from '../core/sources/types';
import { ServicesProvider, useServices } from './ServicesProvider';

function SourceNames() {
  const { sources } = useServices();
  return (
    <Text testID="names">
      {sources
        .list()
        .map((s) => s.name)
        .join(',')}
    </Text>
  );
}

describe('services', () => {
  it('overrides replace a service', async () => {
    const only: SourcesRegistry = {
      list: () => [{ kind: 'mic', name: 'Only mic', description: '', route: '/record' }],
    };

    await render(
      <ServicesProvider overrides={{ sources: only }}>
        <SourceNames />
      </ServicesProvider>,
    );

    expect(screen.getByTestId('names')).toHaveTextContent('Only mic');
  });

  it('no provider falls back to core fakes', async () => {
    await render(<SourceNames />);

    expect(screen.getByTestId('names')).toHaveTextContent(
      createFakeSources()
        .list()
        .map((s) => s.name)
        .join(','),
    );
  });
});

describe('speakers services', () => {
  it('no provider gives the two speakers fakes', async () => {
    let seen: ReturnType<typeof useServices> | undefined;
    function Probe() {
      seen = useServices();
      return <Text testID="probe">ok</Text>;
    }
    await render(<Probe />);

    expect((await seen!.speakers.get('x')).speakers.rows).toHaveLength(4);
    await seen!.pendingNames.add({ serverId: 'x', speakerId: 'a', name: 'N' });
    expect(await seen!.pendingNames.list()).toHaveLength(1);
  });
});
