import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { FeedbackRoot } from './FeedbackRoot';

describe('FeedbackRoot', () => {
  it('renders its children inside the gesture and sheet providers', async () => {
    await render(
      <FeedbackRoot>
        <Text>inside</Text>
      </FeedbackRoot>,
    );
    expect(screen.getByText('inside')).toBeTruthy();
  });
});
