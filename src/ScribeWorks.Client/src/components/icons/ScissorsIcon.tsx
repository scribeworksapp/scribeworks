import { Icon, type IconProps } from './Icon';

export function ScissorsIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="6" cy="6" r="2.6" />
      <circle cx="6" cy="18" r="2.6" />
      <path d="M8.2 7.5 20 17M8.2 16.5 20 7" />
    </Icon>
  );
}
