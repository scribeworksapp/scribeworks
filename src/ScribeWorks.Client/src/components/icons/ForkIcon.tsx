import { Icon, type IconProps } from './Icon';

// Two lines running into one: the merge mark of the speakers mock-ups (i-merge).
export function ForkIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 3v4c0 4 6 5 6 9v5" />
      <path d="M18 3v4c0 4-6 5-6 9" />
      <path d="m9 18 3 3 3-3" />
    </Icon>
  );
}
