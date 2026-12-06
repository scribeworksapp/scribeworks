import { useEffect, useState } from 'react';
import { SecretOnce } from './SecretOnce';

// Mounts the secret dialog; Done counts on window.dones.
export function SecretOnceStory() {
  const [dones, setDones] = useState(0);
  useEffect(() => {
    (window as unknown as { dones: number }).dones = dones;
  }, [dones]);
  return (
    <SecretOnce
      title="Webhook added. Copy its secret now."
      secret={{ id: 'wh_7Hc2Lq', secret: 'whsec_MfKQ9r1lN3Zx0vYc8pB2sH7tJ4eW6aGd' }}
      onDone={() => setDones((n) => n + 1)}
    />
  );
}
