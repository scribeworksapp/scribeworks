import { Icon, type IconProps } from './Icon';

export function SwapIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 8h14l-4-4M20 16H6l4 4" />
    </Icon>
  );
}
