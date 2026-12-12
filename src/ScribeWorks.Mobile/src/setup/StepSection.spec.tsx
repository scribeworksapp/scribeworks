import { fireEvent, render, screen } from '@testing-library/react-native';
import type { StepContext } from '../settings/types';
import { StepSection } from './StepSection';

const mockSeen: (StepContext | undefined)[] = [];
jest.mock('../settings/registry', () => ({
  settingsSections: {
    languages: {
      Component: ({ step }: { step?: StepContext }) => {
        mockSeen.push(step);
        const { Text: Label } = jest.requireActual('react-native');
        return <Label onPress={() => step?.next()}>languages section</Label>;
      },
    },
  },
}));

const step: StepContext = { mode: 'first', next: jest.fn(), setPrimary: jest.fn() };

describe('StepSection', () => {
  beforeEach(() => mockSeen.splice(0));

  it('StepSectionPassesTheStepAndDrawsTheHeader', async () => {
    await render(<StepSection id="languages" step={step} header="Speech model for these" />);

    expect(screen.getByRole('header', { name: 'SPEECH MODEL FOR THESE' })).toBeOnTheScreen();
    expect(mockSeen).toEqual([step]);
    await fireEvent.press(screen.getByText('languages section'));
    expect(step.next).toHaveBeenCalledTimes(1);
  });

  it('draws no header when none is given', async () => {
    await render(<StepSection id="languages" step={step} />);

    expect(screen.queryAllByRole('header')).toEqual([]);
    expect(screen.getByText('languages section')).toBeOnTheScreen();
  });
});
