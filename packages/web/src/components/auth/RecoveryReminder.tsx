import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useUIStore } from '../../stores/uiStore';
import { RecoveryEmailSection } from '../modals/settingsPanels/RecoveryEmailSection';
import { clearSignupResult, postponeRecovery, reminderDue, signupResult } from './recoverySchedule';

export function RecoveryReminder({ id, username }: { id: string; username: string }) {
  const modal = useUIStore(s => s.activeModal);
  const [prompt, setPrompt] = useState<'offer' | 'sent' | 'failed'>();
  const blocked = Boolean(modal);

  useEffect(() => {
    if (prompt || blocked) return;
    let active = true;
    const signup = signupResult(id);
    if (signup) {
      void signup.then(sent => {
        if (!active) return;
        clearSignupResult(id);
        setPrompt(sent ? 'sent' : 'failed');
      });
    } else {
      const check = async () => {
        if (!reminderDue(id)) return;
        try {
          if (!(await api.recovery.status()).enabled || !active) return;
          const { email } = await api.recovery.email();
          if (active && email === null && reminderDue(id)) {
            setPrompt('offer');
          }
        } catch { /* No prompt when the server cannot confirm eligibility. */ }
      };
      const timer = window.setTimeout(check, 15_000);
      const daily = window.setInterval(check, 86_400_000);
      return () => {
        active = false;
        window.clearTimeout(timer);
        window.clearInterval(daily);
      };
    }
    return () => { active = false; };
  }, [id, blocked, prompt]);

  useEffect(() => {
    if (prompt && !blocked) postponeRecovery(id);
  }, [id, prompt, blocked]);

  if (!prompt) return null;
  return (
    <aside hidden={blocked} className="fixed z-40 right-3 bottom-[max(1rem,env(safe-area-inset-bottom))] w-[min(24rem,calc(100vw-1.5rem))] max-h-[85dvh] overflow-y-auto rounded-xl border border-border-hard bg-surface-base p-4 shadow-xl">
      <RecoveryEmailSection username={username} prompt={prompt} onDismiss={() => {
        postponeRecovery(id);
        setPrompt(undefined);
      }} />
    </aside>
  );
}
