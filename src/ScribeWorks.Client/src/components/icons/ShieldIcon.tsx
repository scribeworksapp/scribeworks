import { Icon, type IconProps } from './Icon';

export function ShieldIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3 5 5.8v5.4c0 4.4 2.8 8.1 7 9.8 4.2-1.7 7-5.4 7-9.8V5.8z" />
      <path d="m9 12 2.2 2.2L15 10.4" />
    </Icon>
  );
}
