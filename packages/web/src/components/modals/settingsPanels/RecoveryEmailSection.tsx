import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api, HttpError, RateLimitError } from '../../../api/client';
import { isRecoveryCode, RECOVERY_CODE_LENGTH, RecoveryCodeField } from '../../auth/RecoveryCodeField';

const fieldLabel = 'block text-xs text-txt-secondary mb-1.5';
const primaryButton = 'px-4 py-2 bg-accent-primary hover:bg-accent-primary/80 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50';
const textButton = 'py-1.5 text-sm text-accent-primary hover:underline disabled:opacity-50';

type RecoveryEmailProps = {
  username: string;
  prompt?: 'offer' | 'sent' | 'failed';
  onDismiss?: () => void;
};

export function RecoveryEmailSection({ username, prompt, onDismiss }: RecoveryEmailProps) {
  const { t } = useTranslation(['settings', 'auth', 'common']);
  const [email, setEmail] = useState<string | null | undefined>(prompt ? null : undefined);
  const [step, setStep] = useState<'idle' | 'bind' | 'verify' | 'remove'>(prompt === 'sent' ? 'verify' : 'idle');
  const [draftEmail, setDraftEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(prompt === 'failed' ? t('settings:account.recovery.bindFailed') : '');
  const [notice, setNotice] = useState(prompt === 'sent' ? t('settings:account.recovery.sent') : '');

  useEffect(() => {
    if (prompt) return;
    let active = true;
    api.recovery.status().then(async result => {
      if (!active || result.enabled !== true) return;
      const { email } = await api.recovery.email();
      if (active && (email === null || typeof email === 'string')) setEmail(email);
    }).catch(() => { /* Keep recovery hidden if unavailable on this instance. */ });
    return () => { active = false; };
  }, [prompt]);

  if (email === undefined) return null;

  const changeStep = (next: typeof step) => {
    setStep(next);
    setPassword('');
    setCode('');
    setError('');
    setNotice('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || step === 'idle') return;
    setError('');
    if (step === 'verify' && !isRecoveryCode(code.trim())) {
      setError(t('auth:recovery.invalidCodeFormat', { length: RECOVERY_CODE_LENGTH }));
      return;
    }

    setBusy(true);
    try {
      if (step === 'bind') {
        await api.recovery.bind({ currentPassword: password, email: draftEmail.trim() });
        changeStep('verify');
        setNotice(t('settings:account.recovery.sent'));
      } else if (step === 'verify') {
        const result = await api.recovery.verify({ code: code.trim().toLowerCase() });
        setEmail(result.email);
        setDraftEmail('');
        changeStep('idle');
        setNotice(t('settings:account.recovery.verified'));
      } else {
        await api.recovery.remove({ currentPassword: password });
        setEmail(null);
        setDraftEmail('');
        changeStep('idle');
        setNotice(t('settings:account.recovery.removed'));
      }
    } catch (err) {
      if (err instanceof RateLimitError) {
        setError(t('auth:recovery.rateLimited', { seconds: err.retryAfter }));
      } else if ((step === 'bind' || step === 'remove') && err instanceof HttpError && err.status === 403) {
        setError(t('settings:account.recovery.passwordFailed'));
      } else {
        setError(t(`settings:account.recovery.${step}Failed`));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="account-recovery-title">
      <h3 id="account-recovery-title" className="text-[11px] font-semibold text-txt-tertiary uppercase tracking-wider mb-1.5">
        {t('settings:account.recovery.title')}
      </h3>
      <div className="rounded-lg bg-white/[0.03] border border-white/[0.04] p-3.5 space-y-3">
        {(!prompt || (!email && step === 'idle')) && <p className="text-sm text-txt-secondary">{t('settings:account.recovery.description')}</p>}
        {!prompt && <p className="text-sm text-txt-primary break-all">{email || t('settings:account.recovery.none')}</p>}
        {prompt && step === 'idle' && error && <p role="alert" className="text-sm text-txt-danger">{error}</p>}
        {notice && <p role="status" className="text-sm text-txt-secondary">{notice}</p>}
        {prompt && email ? null : step === 'idle' ? (
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <button type="button" className={primaryButton} onClick={() => changeStep('bind')}>
              {t(email ? 'settings:account.recovery.change' : 'settings:account.recovery.add')}
            </button>
            <button type="button" className={textButton} onClick={() => changeStep('verify')}>{t('auth:recovery.haveCode')}</button>
            {email && <button type="button" className="py-1.5 text-sm text-txt-danger hover:underline" onClick={() => changeStep('remove')}>
              {t('settings:account.recovery.remove')}
            </button>}
          </div>
        ) : (
          <form onSubmit={submit}>
            <fieldset disabled={busy} className="space-y-3 min-w-0">
              {step !== 'verify' && <input type="text" autoComplete="username" value={username} readOnly tabIndex={-1} className="sr-only" aria-label={t('common:labels.username')} />}
              {step === 'bind' && <div>
                <label htmlFor="account-recovery-email" className={fieldLabel}>{t('auth:recovery.email')}</label>
                <input id="account-recovery-email" className="input-standard w-full" type="email" autoComplete="email" autoFocus required
                  value={draftEmail} onChange={(e) => setDraftEmail(e.target.value)} />
              </div>}
              {step !== 'verify' && <div>
                <label htmlFor="account-recovery-password" className={fieldLabel}>{t('settings:account.password.current.label')}</label>
                <input id="account-recovery-password" className="input-standard w-full" type="password" autoComplete="current-password" autoFocus={step === 'remove'} required
                  value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>}
              {step === 'verify' && <RecoveryCodeField value={code} onChange={setCode} settings autoFocus />}
              {error && <p role="alert" className="p-2 bg-accent-rose/10 border border-accent-rose/30 rounded text-txt-danger text-xs">{error}</p>}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button type="submit" className={step === 'remove' ? 'px-4 py-2 bg-accent-rose hover:bg-accent-rose/80 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50' : primaryButton}>
                  {busy ? t('auth:recovery.submitting') : t(`settings:account.recovery.${step}Submit`)}
                </button>
                {!prompt && <button type="button" className={textButton} onClick={() => { setDraftEmail(''); changeStep('idle'); }}>{t('common:actions.cancel')}</button>}
                {step === 'verify' && <button type="button" className={textButton} onClick={() => changeStep('bind')}>{t('auth:recovery.requestAnother')}</button>}
              </div>
            </fieldset>
          </form>
        )}
      </div>
      {onDismiss && <button type="button" className={textButton} onClick={onDismiss}>
        {t(email ? 'common:actions.close' : 'auth:recovery.later')}
      </button>}
    </section>
  );
}
