import { useState } from 'react';

export function BtnSignalStory() {
  const [clicked, setClicked] = useState(false);
  return (
    <div data-testid="btn-signal-sample" className="panel inline-flex flex-col gap-3 p-4">
      <button type="button" className="btn-signal" disabled onClick={() => setClicked(true)}>
        Turn on
      </button>
      <button type="button" className="btn-signal">
        Turn on
      </button>
      {clicked ? <span data-testid="clicked">clicked</span> : null}
    </div>
  );
}
