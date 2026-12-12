// What the Shared with me list already knows about a row, passed to the shared recording page as route params so the
// page draws its title and the owner line in the first frame, before the recording loads (SCR-1204). The labels are
// the ones the server sent for the row.
export type SharedPreview = {
  id: string;
  title: string;
  ownerName: string;
  recordedLabel: string;
  lengthLabel: string;
};

export type SharedRecordingHref = { pathname: '/shared-recording/[id]'; params: SharedPreview };

export function sharedRecordingHref(p: SharedPreview): SharedRecordingHref {
  return { pathname: '/shared-recording/[id]', params: p };
}

type Params = Record<string, string | string[] | undefined>;

// The preview in the page's route params, or null when any field is missing (a deep link opens without one).
export function readSharedPreview(params: Params): SharedPreview | null {
  const { id, title, ownerName, recordedLabel, lengthLabel } = params;
  if (
    typeof id !== 'string' ||
    typeof title !== 'string' ||
    typeof ownerName !== 'string' ||
    typeof recordedLabel !== 'string' ||
    typeof lengthLabel !== 'string'
  ) {
    return null;
  }
  return { id, title, ownerName, recordedLabel, lengthLabel };
}
