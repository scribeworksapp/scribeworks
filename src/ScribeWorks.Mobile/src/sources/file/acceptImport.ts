// What the decoders read: Android MediaExtractor/MediaCodec and iOS AVAssetReader take m4a/AAC, mp3, wav, flac and the
// first audio track of an mp4; Ogg Opus goes through the platform on Android and libopus on iOS. Anything else
// (amr, wma, images, pdfs) is refused up front instead of failing later in the decoder.
export const IMPORT_REJECTED_MESSAGE =
  "ScribeWorks can't read that file. Pick an audio file: m4a, mp3, wav, ogg, opus, aac or flac (an mp4 video's sound works too).";

const mimeToCanonical: Record<string, string> = {
  'audio/mp4': 'audio/mp4',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'video/mp4': 'audio/mp4',
  'audio/aac': 'audio/aac',
  'audio/aacp': 'audio/aac',
  'audio/mpeg': 'audio/mpeg',
  'audio/mp3': 'audio/mpeg',
  'audio/wav': 'audio/wav',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
  'audio/ogg': 'audio/ogg',
  'audio/opus': 'audio/ogg',
  'application/ogg': 'audio/ogg',
  'audio/flac': 'audio/flac',
  'audio/x-flac': 'audio/flac',
};

const extensionToCanonical: Record<string, string> = {
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
};

export type ImportCheck = { accepted: true; mimeType: string } | { accepted: false };

// Accepts a picked or shared file when its MIME type or its extension is one the decoders read.
// application/octet-stream and an empty MIME type say nothing, so those go by extension alone.
export function acceptImport(name: string, mimeType: string | null | undefined): ImportCheck {
  const declared = mimeType?.split(';')[0].trim().toLowerCase() ?? '';
  const byMime = mimeToCanonical[declared];
  if (byMime) return { accepted: true, mimeType: byMime };
  const dot = name.lastIndexOf('.');
  const extension = dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
  const byExtension = extensionToCanonical[extension];
  return byExtension ? { accepted: true, mimeType: byExtension } : { accepted: false };
}
