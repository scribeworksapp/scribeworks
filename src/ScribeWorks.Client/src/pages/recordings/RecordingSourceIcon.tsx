import { FileIcon, MicIcon, PlaudIcon, type IconProps } from '../../components/icons';
import type { SourceKind } from '../../api/recordingsTypes';

export function RecordingSourceIcon({ kind, ...rest }: IconProps & { kind: SourceKind }) {
  if (kind === 'plaud') return <PlaudIcon {...rest} />;
  if (kind === 'mic') return <MicIcon {...rest} />;
  return <FileIcon {...rest} />;
}
