import { Icon, type IconProps } from './Icon';

export function PlaudIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="6" y="2.5" width="12" height="19" rx="3" />
      <circle cx="12" cy="8" r="1.6" />
      <path d="M9.5 14h5M9.5 17h5" />
    </Icon>
  );
}
