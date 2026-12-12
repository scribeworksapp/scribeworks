import { render, screen } from '@testing-library/react-native';
import { LanguageTag } from './LanguageTag';

describe('LanguageTag', () => {
  it('LanguageTag: shows the short tag labelled with the language name', async () => {
    await render(<LanguageTag code="th" />);

    expect(screen.getByText('TH')).toBeOnTheScreen();
    expect(screen.getByLabelText('Thai')).toBeOnTheScreen();
  });
});
