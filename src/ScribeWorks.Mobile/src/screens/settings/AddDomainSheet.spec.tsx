import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AddDomainSheet, isHostName } from './AddDomainSheet';

describe('AddDomainSheet', () => {
  it('isHostName accepts host names and refuses the rest', () => {
    for (const ok of ['example.com', 'mail.example.co.uk', 'a-b.example.com']) {
      expect(isHostName(ok)).toBe(true);
    }
    for (const bad of ['', 'example', 'exa mple.com', '-a.com', 'a-.com', 'a..com', 'a@b.com']) {
      expect(isHostName(bad)).toBe(false);
    }
  });

  it('refuses a value that is not a host name before saving', async () => {
    const onSave = jest.fn();
    await render(<AddDomainSheet open onSave={onSave} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText('Domain'), 'not a domain');
    await fireEvent.press(screen.getByText('Add'));
    expect(
      screen.getByText('That is not a domain. Use a name like example.com.'),
    ).toBeOnTheScreen();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves the trimmed, lower-cased domain and closes', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();
    await render(<AddDomainSheet open onSave={onSave} onClose={onClose} />);
    await fireEvent.changeText(screen.getByLabelText('Domain'), '  Example.COM ');
    await fireEvent.press(screen.getByText('Add'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledWith('example.com');
  });

  it('keeps the sheet open and shows the failure under the field', async () => {
    const onSave = jest.fn().mockRejectedValue(new Error('Nope'));
    const onClose = jest.fn();
    await render(<AddDomainSheet open onSave={onSave} onClose={onClose} />);
    await fireEvent.changeText(screen.getByLabelText('Domain'), 'example.com');
    await fireEvent.press(screen.getByText('Add'));
    expect(await screen.findByText('Nope')).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
  });
});
