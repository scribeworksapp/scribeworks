import { Route, Routes } from 'react-router-dom';
import { SettingsPage } from './SettingsPage';

// Mounts the page at its two routes, so /settings/:section opens a section.
export function SettingsPageStory() {
  return (
    <Routes>
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="/settings/:section" element={<SettingsPage />} />
    </Routes>
  );
}
