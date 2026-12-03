import React, { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';

/** "Download Mobile App": triggers the browser's PWA install prompt. */
export const InstallAppButton: React.FC<{ className?: string; children?: React.ReactNode }> = ({ className, children }) => {
  const [deferred, setDeferred] = useState<any>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const click = async () => {
    if (deferred) {
      deferred.prompt();
      await deferred.userChoice.catch(() => undefined);
      setDeferred(null);
    }
  };

  return (
    <div>
      <button type="button" onClick={click} className={className}>
        <Smartphone className="w-4 h-4" />
        {children ?? 'Download Mobile App'}
      </button>
    </div>
  );
};
