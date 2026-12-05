import { Icon, type IconProps } from './Icon';

export function PlaudIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="6" y="3" width="12" height="18" rx="3" />
      <path d="m10 9 4 3-2 1.5V8.5l2 1.5-4 3" />
    </Icon>
  );
}
