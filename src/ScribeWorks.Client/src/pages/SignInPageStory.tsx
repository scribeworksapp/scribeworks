import { Route, Routes } from 'react-router-dom';
import { AuthOptionsProvider } from '../AuthOptionsContext';
import { SignInPage } from './SignInPage';

// Mounts the sign-in page under the options provider, with a marker page for the redirect to /.
export function SignInPageStory() {
  return (
    <AuthOptionsProvider>
      <Routes>
        <Route path="/sign-in" element={<SignInPage />} />
        <Route path="/" element={<p>Home page</p>} />
      </Routes>
    </AuthOptionsProvider>
  );
}
