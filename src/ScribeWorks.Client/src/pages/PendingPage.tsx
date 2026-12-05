import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMe, useSignOut } from '../SignInGate';

// S8: a person Google signed in whom no admin has approved yet. LiveProvider re-reads me when an admin approves them
// (accountChanged), and the page then moves on by itself.
export function PendingPage() {
  const me = useMe();
  const signOut = useSignOut();
  const navigate = useNavigate();
  const approved = me?.state === 'approved';

  useEffect(() => {
    if (approved) navigate('/', { replace: true });
  }, [approved, navigate]);

  const onSignOut = async () => {
    await signOut();
    navigate('/sign-in');
  };

  return (
    <div className="grid min-h-screen place-items-center px-6">
      <div className="panel grid w-full max-w-[380px] justify-items-center gap-4 rounded-2xl p-8 text-center">
        <h1 className="text-lg font-bold text-ink">Waiting for approval</h1>
        <p className="text-[13.5px] text-ink-muted">
          An admin hasn&apos;t approved this account yet.
          {me?.email ? ` You are signed in as ${me.email}.` : ''}
        </p>
        <button type="button" className="btn-ghost" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}
