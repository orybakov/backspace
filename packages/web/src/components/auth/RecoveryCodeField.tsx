import { useId } from 'react';
import { useTranslation } from 'react-i18next';

export const RECOVERY_CODE_LENGTH = 12;
export const RECOVERY_CODE_MINUTES = 15;

export function isRecoveryCode(code: string): boolean {
  return new RegExp(`^[0-9a-f]{${RECOVERY_CODE_LENGTH}}$`, 'i').test(code);
}

export function RecoveryCodeField({ value, onChange, settings = false, autoFocus = false }: {
  value: string;
  onChange: (value: string) => void;
  settings?: boolean;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation('auth');
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={settings ? 'block text-xs text-txt-secondary mb-1.5' : 'block text-xs font-bold text-txt-secondary uppercase mb-2'}>
        {t('recovery.code')}
      </label>
      <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)} required
        autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} autoFocus={autoFocus}
        className={`input-standard w-full font-mono ${settings ? '' : 'py-2.5'}`} aria-describedby={`${id}-hint`} />
      <p id={`${id}-hint`} className="mt-1.5 text-xs text-txt-secondary">
        {t('recovery.codeHint', { length: RECOVERY_CODE_LENGTH, minutes: RECOVERY_CODE_MINUTES })}
      </p>
    </div>
  );
}
