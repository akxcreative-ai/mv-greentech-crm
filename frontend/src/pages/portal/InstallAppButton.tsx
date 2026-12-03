import React, { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';

/** "Download Mobile App": triggers the browser's PWA install prompt, or shows how to add it manually. */
export const InstallAppButton: React.FC<{ className?: string; children?: React.ReactNode }> = ({ className, children }) => {
  const [deferred, setDeferred] = useState<any>(null);
  const [showHelp, setShowHelp] = useState(false);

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
    } else {
      setShowHelp((v) => !v);
    }
  };

  return (
    <div>
      <button type="button" onClick={click} className={className}>
        <Smartphone className="w-4 h-4" />
        {children ?? 'Download Mobile App'}
      </button>
      {showHelp && (
        <p className="mt-2 text-xs text-slate-600 bg-emerald-50 border border-emerald-100 rounded-lg p-3 leading-relaxed">
          <b>Android (Chrome):</b> tap the ⋮ menu → <i>Add to Home screen</i> / <i>Install app</i>.<br />
          <b>iPhone (Safari):</b> tap Share → <i>Add to Home Screen</i>.
        </p>
      )}
    </div>
  );
};
