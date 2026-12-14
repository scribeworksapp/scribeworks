import { Icon, type IconProps } from './Icon';

export function WaveformIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 12v0M8 8v8M12 4v16M16 8v8M20 12v0" />
    </Icon>
  );
}
