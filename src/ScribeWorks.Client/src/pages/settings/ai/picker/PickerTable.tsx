import type { ModelRefView, PickerView } from '../../../../api/aiTypes';
import { refKey } from './pickerKey';

export function PickerTable({
  groups,
  selected,
  canTest,
  onSelect,
  onTest,
}: {
  groups: PickerView['groups'];
  selected: ModelRefView | null;
  canTest: boolean;
  onSelect: (ref: ModelRefView) => void;
  onTest: (ref: ModelRefView) => void;
}) {
  return (
    <table className="w-full text-left" data-testid="picker-table">
      <thead>
        <tr>
          <th scope="col">Model</th>
          <th scope="col">Provider</th>
          <th scope="col">Where</th>
          <th scope="col">Context</th>
          <th scope="col">In / M</th>
          <th scope="col">Out / M</th>
          <th scope="col">≈ per hour</th>
          <th scope="col" />
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody key={group.title}>
          <tr>
            <th colSpan={8} scope="colgroup" className="text-xs uppercase">
              {group.title}
            </th>
          </tr>
          {group.rows.map((row) => {
            const isSelected = selected !== null && refKey(selected) === refKey(row.ref);
            return (
              <tr key={refKey(row.ref)} className={isSelected ? 'bg-signal-50' : undefined}>
                <td>
                  <button
                    type="button"
                    data-testid={`picker-row-${refKey(row.ref)}`}
                    aria-pressed={isSelected}
                    onClick={() => onSelect(row.ref)}
                  >
                    <b>{row.name}</b>
                    {row.slug !== row.name && <code className="ml-2 text-xs">{row.slug}</code>}
                  </button>
                </td>
                <td>{row.provider}</td>
                <td>{row.where === 'local' ? 'Local' : 'Cloud'}</td>
                <td>
                  {row.contextLabel}
                  {row.splits && <span className="pill ml-1">Splits</span>}
                </td>
                <td>{row.inLabel}</td>
                <td>{row.outLabel}</td>
                <td>{row.perHourLabel}</td>
                <td>
                  {canTest && (
                    <button
                      type="button"
                      className="btn-ghost"
                      data-testid={`picker-test-${refKey(row.ref)}`}
                      onClick={() => onTest(row.ref)}
                    >
                      Test
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}
