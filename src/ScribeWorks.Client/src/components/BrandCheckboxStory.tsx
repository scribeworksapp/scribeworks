export function BrandCheckboxStory() {
  return (
    <div
      data-testid="brand-checkbox-sample"
      className="panel inline-grid gap-2 p-4 text-meta text-ink-dim"
    >
      <label className="flex items-start gap-2">
        <input type="checkbox" className="brand-checkbox" aria-label="Empty" />
        <span>Unchecked</span>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="brand-checkbox" defaultChecked aria-label="Ticked" />
        <span>Checked</span>
      </label>
    </div>
  );
}
