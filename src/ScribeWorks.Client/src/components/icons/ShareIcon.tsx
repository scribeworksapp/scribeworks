import { Icon, type IconProps } from './Icon';

export function ShareIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 15V4M8 8l4-4 4 4M5 13v7h14v-7" />
    </Icon>
  );
}
