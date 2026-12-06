import { Icon, type IconProps } from './Icon';

export function WarnIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 4 2.5 20h19L12 4ZM12 10v4.5M12 17.2v.01" />
    </Icon>
  );
}
