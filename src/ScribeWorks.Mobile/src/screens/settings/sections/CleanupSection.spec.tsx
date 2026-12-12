import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeRecordingsApi } from '../../../core/upload/fakeUpload';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { ToastProvider } from '../../../theme';
import { CleanupSection } from './CleanupSection';

async function setup() {
  const api = createFakeRecordingsApi();
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ api }}>
        <CleanupSection />
      </ServicesProvider>
    </ToastProvider>,
  );
  return api;
}

describe('clean-up settings', () => {
  it('shows the three rows from the server', async () => {
    await setup();
    expect(await screen.findByText('Clean up new recordings')).toBeOnTheScreen();
    expect(screen.getByText('Light')).toBeOnTheScreen();
    expect(screen.getByText('Clean')).toBeOnTheScreen();
  });

  it('turning off clean-up saves autoCleanUp false', async () => {
    const api = await setup();
    const put = jest.spyOn(api, 'putCleanupSettings');
    await fireEvent.press(await screen.findByRole('switch', { name: 'Clean up new recordings' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith({ autoCleanUp: false }));
    expect(screen.getByRole('switch', { name: 'Clean up new recordings' })).not.toBeChecked();
  });

  it('a failed save puts the switch back', async () => {
    const api = await setup();
    api.putCleanupSettings = async () => {
      throw new Error('offline');
    };
    await fireEvent.press(await screen.findByRole('switch', { name: 'Clean up new recordings' }));
    expect(await screen.findByText(/Couldn't save that/)).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Clean up new recordings' })).toBeChecked();
  });

  it('picks a default mode', async () => {
    const api = await setup();
    const put = jest.spyOn(api, 'putCleanupSettings');
    await fireEvent.press(await screen.findByText('Default mode'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Polished' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith({ defaultMode: 'polished' }));
  });
});
