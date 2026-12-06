import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { ServicesProvider } from '../../services/ServicesProvider';
import { CleanupSection } from './CleanupSection';

async function setup() {
  const api = createFakeRecordingsApi();
  await render(
    <ServicesProvider overrides={{ api }}>
      <CleanupSection />
    </ServicesProvider>,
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
    const toggle = await screen.findByLabelText('Clean up new recordings');
    await fireEvent(toggle, 'valueChange', false);
    await waitFor(() => expect(put).toHaveBeenCalledWith({ autoCleanUp: false }));
    expect(screen.getByLabelText('Clean up new recordings').props.value).toBe(false);
  });

  it('a failed save puts the switch back', async () => {
    const api = await setup();
    api.putCleanupSettings = async () => {
      throw new Error('offline');
    };
    const toggle = await screen.findByLabelText('Clean up new recordings');
    await fireEvent(toggle, 'valueChange', false);
    expect(await screen.findByText(/Couldn't save that/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Clean up new recordings').props.value).toBe(true);
  });

  it('picks a default mode', async () => {
    const api = await setup();
    const put = jest.spyOn(api, 'putCleanupSettings');
    await fireEvent.press(await screen.findByText('Default mode'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Polished' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith({ defaultMode: 'polished' }));
  });
});
