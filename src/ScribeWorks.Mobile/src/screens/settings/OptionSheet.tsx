import { BottomSheet, SheetOption as OptionRow } from '../../theme';

export type SheetOption = { key: string; label: string; detail?: string };

// S2: the picker for one setting. The current option shows a tick; picking one calls onPick and closes the sheet.
export function OptionSheet({
  open = true,
  title,
  options,
  selectedKey,
  onPick,
  onClose,
}: {
  // Sections that mount the sheet only while picking leave this out.
  open?: boolean;
  title: string;
  options: SheetOption[];
  selectedKey: string;
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet open={open} onClose={onClose} title={title} scroll testID="option-sheet">
      {options.map((option) => (
        <OptionRow
          key={option.key}
          label={option.label}
          detail={option.detail}
          selected={option.key === selectedKey}
          onPress={() => {
            onPick(option.key);
            onClose();
          }}
        />
      ))}
    </BottomSheet>
  );
}
