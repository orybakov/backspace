import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { PASSWORD_MIN_LENGTH } from '@backspace/shared/src/constants';
import { api, RateLimitError } from '../../api/client';
import { isRecoveryCode, RECOVERY_CODE_LENGTH, RecoveryCodeField } from './RecoveryCodeField';

const fieldLabel = 'block text-xs font-bold text-txt-secondary uppercase mb-2';
const fieldInput = 'input-standard w-full py-2.5';
const textButton = 'text-sm text-accent-primary hover:underline disabled:opacity-50';

export function LoginRecoveryForm({ initialUsername, onCancel, onReset }: {
  initialUsername: string;
  onCancel: () => void;
  onReset: (username: string) => void;
}) {
  const { t } = useTranslation(['auth', 'common']);
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [username, setUsername] = useState(initialUsername);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [requested, setRequested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const changeStep = (next: typeof step) => {
    setStep(next);
    setError('');
    setRequested(false);
    setCode('');
    setPassword('');
    setConfirm('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    const name = username.trim();
    const address = email.trim();
    if (!name) return setError(t('auth:validation.usernameRequired'));
    if (step === 'reset') {
      if (!isRecoveryCode(code.trim())) return setError(t('auth:recovery.invalidCodeFormat', { length: RECOVERY_CODE_LENGTH }));
      if (password.length < PASSWORD_MIN_LENGTH) return setError(t('auth:validation.passwordMinLength', { min: PASSWORD_MIN_LENGTH }));
      if (password !== confirm) return setError(t('auth:validation.passwordMismatch'));
    }

    setBusy(true);
    try {
      if (step === 'request') {
        await api.recovery.request({ username: name, email: address });
        changeStep('reset');
        setRequested(true);
      } else {
        await api.recovery.reset({ username: name, email: address, code: code.trim().toLowerCase(), newPassword: password });
        onReset(name);
      }
    } catch (err) {
      setError(err instanceof RateLimitError
        ? t('auth:recovery.rateLimited', { seconds: err.retryAfter })
        : t(step === 'request' ? 'auth:recovery.requestFailed' : 'auth:recovery.resetFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      {requested && <p role="status" className="mb-4 text-sm text-txt-secondary">{t('auth:recovery.requested')}</p>}
      {error && <p role="alert" className="mb-4 p-3 bg-accent-rose/10 border border-accent-rose/30 rounded text-txt-danger text-sm">{error}</p>}
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div>
          <label htmlFor="recovery-username" className={fieldLabel}>{t('common:labels.username')}</label>
          <input id="recovery-username" className={fieldInput} value={username} onChange={(e) => setUsername(e.target.value)}
            type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus={!initialUsername} />
        </div>
        <div>
          <label htmlFor="recovery-email" className={fieldLabel}>{t('auth:recovery.email')}</label>
          <input id="recovery-email" className={fieldInput} value={email} onChange={(e) => setEmail(e.target.value)}
            type="email" autoComplete="email" required autoFocus={!!initialUsername} />
        </div>
        {step === 'reset' && <>
          <RecoveryCodeField value={code} onChange={setCode} autoFocus={!!username.trim() && !!email.trim()} />
          <div>
            <label htmlFor="recovery-new-password" className={fieldLabel}>{t('auth:recovery.newPassword')}</label>
            <input id="recovery-new-password" className={fieldInput} type="password" autoComplete="new-password" required
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div>
            <label htmlFor="recovery-confirm-password" className={fieldLabel}>{t('auth:fields.confirmPassword')}</label>
            <input id="recovery-confirm-password" className={fieldInput} type="password" autoComplete="new-password" required
              value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
        </>}
        <button type="submit" className="w-full py-2.5 bg-accent-primary hover:bg-accent-primary/80 text-white font-medium rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
          {busy ? t('auth:recovery.submitting') : t(step === 'request' ? 'auth:recovery.request' : 'auth:recovery.reset')}
        </button>
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-2">
          <button type="button" className={textButton} onClick={onCancel}>{t('auth:recovery.backToLogin')}</button>
          <button type="button" className={textButton} onClick={() => changeStep(step === 'request' ? 'reset' : 'request')}>
            {t(step === 'request' ? 'auth:recovery.haveCode' : 'auth:recovery.requestAnother')}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
