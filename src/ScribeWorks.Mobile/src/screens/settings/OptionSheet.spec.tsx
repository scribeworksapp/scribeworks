import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { OptionSheet } from './OptionSheet';

const options = [
  { key: 'en', label: 'English' },
  { key: 'vi', label: 'Vietnamese', detail: 'Whisper' },
];

function Harness({ onPicked }: { onPicked?: (key: string) => void }) {
  const [open, setOpen] = useState(true);
  const [selected, setSelected] = useState('en');
  return (
    <OptionSheet
      open={open}
      title="Language"
      options={options}
      selectedKey={selected}
      onPick={(key) => {
        setSelected(key);
        onPicked?.(key);
      }}
      onClose={() => setOpen(false)}
    />
  );
}

// SCR-1133: the Modal and its own scroll view are gone (BottomSheet owns the bottom inset, covered in
// src/theme/BottomSheet.spec.tsx), so the two SCR-318 padding specs that read the old scroll view are replaced by these.
describe('OptionSheet', () => {
  it('OptionSheet: picking an option ticks it and closes', async () => {
    const onPicked = jest.fn();
    await render(<Harness onPicked={onPicked} />);
    expect(screen.getByRole('radio', { name: 'English', selected: true })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: 'Vietnamese' }));

    expect(onPicked).toHaveBeenCalledWith('vi');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });

  it('OptionSheet: shows its title and one row for each option', async () => {
    await render(<Harness />);
    expect(screen.getByText('Language')).toBeOnTheScreen();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByText('Whisper')).toBeOnTheScreen();
  });
});
