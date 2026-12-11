import { Icon, type IconProps } from './Icon';

export function UsersIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <>
        <circle cx="9" cy="8" r="3.2" />
        <path d="M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5" />
        <path d="M15.5 5.2a3 3 0 0 1 0 5.6M17.5 14.3c1.8.6 3 2.2 3.5 4.7" />
      </>
    </Icon>
  );
}
