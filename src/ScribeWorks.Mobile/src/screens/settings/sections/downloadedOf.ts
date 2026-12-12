// "23 of 375 MB": how much of a download is done, worked out from the catalog's size label ("375 MB") and the progress
// (0 to 1). The unit is the label's, the done part never passes the total, and a label that can't be read is shown alone.
const sizeLabel = /^(\d+(?:\.\d+)?)\s*([KMGT]?B)$/;

export function downloadedOf(label: string, progress: number): string {
  const match = sizeLabel.exec(label.trim());
  if (!match) return label;
  const total = Number(match[1]);
  const decimals = match[1].split('.')[1]?.length ?? 0;
  const share = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
  // Round down, so 99.96% of a file is never shown as all of it and the done part never passes the total.
  const scale = 10 ** decimals;
  const done = Math.min(total, Math.floor(total * share * scale + 1e-9) / scale);
  return `${done.toFixed(decimals)} of ${match[1]} ${match[2]}`;
}

// The longest the line can be: everything done.
export const downloadedOfWidest = (label: string) => downloadedOf(label, 1);
