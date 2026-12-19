import { render, screen } from '@testing-library/react-native';
import { tagShades } from '@scribeworks/core';
import { useColorScheme } from 'react-native';
import { TagRow } from './TagRow';

jest.mock('react-native/Libraries/Utilities/useColorScheme');

const tags = [
  { id: 't1', name: 'Acme rollout', colour: '#1d76db' },
  { id: 't2', name: 'Budget', colour: '#5b6b1a' },
];

describe('TagRow', () => {
  it.each(['light', 'dark'] as const)(
    'shows each tag in its colour for light and dark (%s)',
    async (scheme) => {
      jest.mocked(useColorScheme).mockReturnValue(scheme);
      await render(<TagRow tags={tags} />);
      for (const tag of tags) {
        const shade = tagShades(tag.colour)[scheme];
        const name = screen.getByText(tag.name);
        expect(name).toHaveStyle({ color: shade.text });
        expect(name.parent).toHaveStyle({
          backgroundColor: shade.background,
          borderColor: shade.border,
          borderWidth: 1,
        });
      }
    },
  );

  it('reads as one line to a screen reader', async () => {
    await render(<TagRow tags={tags} />);
    expect(screen.getByLabelText('Tags: Acme rollout, Budget')).toBeOnTheScreen();
  });
});
