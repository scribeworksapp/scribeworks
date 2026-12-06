import { Icon, type IconProps } from './Icon';

export function PersonIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <>
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" />
      </>
    </Icon>
  );
}
