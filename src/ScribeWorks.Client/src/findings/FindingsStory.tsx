import { useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { FindingsSection } from '../pages/settings/findings/FindingsSection';
import { MeProvider } from '../SignInGate';
import { FindingsHost } from './FindingsHost';
import { FindingsNotice } from './FindingsNotice';
import { track } from './track';

// The notice and the settings section inside the real host, with every request left to the spec. The button stands in for
// any feature that is counted.
export function FindingsStory() {
  const [uses, setUses] = useState(0);
  return (
    <MeProvider>
      <FindingsHost>
        <FindingsNotice />
        <Routes>
          <Route path="/" element={<Link to="/settings/feature-counts">Settings</Link>} />
          <Route path="/settings/feature-counts" element={<FindingsSection />} />
        </Routes>
        <button
          type="button"
          onClick={() => {
            track('recordings.searched');
            setUses(uses + 1);
          }}
        >
          Use a feature ({uses})
        </button>
      </FindingsHost>
    </MeProvider>
  );
}
