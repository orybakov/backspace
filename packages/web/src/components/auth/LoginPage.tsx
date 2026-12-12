import { WinterPostcard } from '../ui/WinterPostcard';
import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { useAuthStore } from '../../stores/authStore';
import { api, RateLimitError } from '../../api/client';
import type { InstanceInfoResponse } from '@backspace/shared';
import { BrandLockup } from '../brand/BrandLockup';
import { InstanceVersionText } from '../ui/InstanceVersionText';
import { SourceCodeLink } from '../ui/SourceCodeLink';
import { describeError } from '../../i18n/errors';
import { isElectron } from '../../platform/platform';
import { hasDesktopBuild } from '../../platform/desktopDownload';
import { safeRedirectPath } from '../../utils/safeRedirect';
import { LoginRecoveryForm } from './LoginRecoveryForm';

export function LoginPage() {
  const { t } = useTranslation(['auth', 'common']);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [retryAfter, setRetryAfter] = useState(0);
  const [recoveryEnabled, setRecoveryEnabled] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [passwordReset, setPasswordReset] = useState(false);

  useEffect(() => {
    let active = true;
    api.recovery.status().then(result => {
      if (active) setRecoveryEnabled(result.enabled === true);
    }).catch(() => { /* Keep recovery hidden on instances without it. */ });
    return () => { active = false; };
  }, []);
  const login = useAuthStore((s) => s.login);
  const isLoading = useAuthStore((s) => s.isLoading);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect');

  // AGPL § 13: anonymous users must be able to reach the source of the running
  // version. Fetched from the unauthenticated public info endpoint.
  const [instanceInfo, setInstanceInfo] = useState<InstanceInfoResponse | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.instance.info()
      .then((info) => { if (!cancelled) setInstanceInfo(info); })
      .catch(() => { /* Non-critical — link is simply omitted if unreachable. */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (retryAfter <= 0) return;
    const timer = setInterval(() => {
      setRetryAfter((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAfter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!username.trim()) {
      setError(t('auth:validation.usernameRequired'));
      return;
    }
    if (!password) {
      setError(t('auth:validation.passwordRequired'));
      return;
    }

    try {
      await login(username.trim(), password);
      navigate(safeRedirectPath(redirect));
    } catch (err) {
      if (err instanceof RateLimitError) {
        setRetryAfter(err.retryAfter);
        setError('');
      } else {
        setError(err instanceof Error ? describeError(err) : t('auth:login.failed'));
      }
    }
  };

  const isDisabled = isLoading || retryAfter > 0;

  return (
    <div className="winter-auth h-full overflow-y-auto flex flex-col items-center bg-surface-base relative">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgb(var(--accent-primary)/0.06)_0%,transparent_50%)]" />
      <div className="winter-auth-card my-auto flex-shrink-0 w-full max-w-[480px] bg-surface-elevated rounded-md p-8 shadow-elevation-high relative z-10">
        {!recovering && <WinterPostcard />}
        <div className="flex justify-center mb-5">
          <BrandLockup />
        </div>
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-txt-primary">{t(recovering ? 'auth:recovery.title' : 'auth:login.title')}</h1>
          <p className="text-txt-tertiary mt-1">{t(recovering ? 'auth:recovery.subtitle' : 'auth:login.subtitle')}</p>
        </div>

        {recovering ? (
          <LoginRecoveryForm initialUsername={username} onCancel={() => setRecovering(false)} onReset={(name) => {
            setUsername(name);
            setPasswordReset(true);
            setRecovering(false);
          }} />
        ) : <form onSubmit={handleSubmit}>
          {passwordReset && <p role="status" className="mb-4 text-sm text-txt-secondary">{t('auth:recovery.resetDone')}</p>}
          {retryAfter > 0 && (
            <div className="mb-4 p-3 bg-accent-amber/10 border border-accent-amber/30 rounded text-sm">
              <p className="font-medium text-accent-amber">{t('auth:login.rateLimited.title')}</p>
              <p className="text-txt-secondary mt-0.5">{t('auth:login.rateLimited.retryIn', { seconds: retryAfter })}</p>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 bg-accent-rose/10 border border-accent-rose/30 rounded text-txt-danger text-sm">
              {error}
            </div>
          )}

          <div className="mb-5">
            <label className="block text-xs font-bold text-txt-secondary uppercase mb-2">
              {t('common:labels.username')} <span className="text-txt-danger">*</span>
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="input-standard w-full py-2.5"
              autoFocus
              autoComplete="username"
            />
          </div>

          <div className="mb-5">
            <label className="block text-xs font-bold text-txt-secondary uppercase mb-2">
              {t('common:labels.password')} <span className="text-txt-danger">*</span>
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-standard w-full py-2.5"
              autoComplete="current-password"
            />
          </div>

          <button
            type="submit"
            disabled={isDisabled}
            className="w-full py-2.5 bg-accent-primary hover:bg-accent-primary/80 text-white font-medium rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {retryAfter > 0
              ? t('auth:login.rateLimited.retryIn', { seconds: retryAfter })
              : isLoading
                ? t('auth:login.submitting')
                : t('common:actions.logIn')}
          </button>

          {recoveryEnabled && (
            <button type="button" disabled={isLoading} className="mt-3 text-sm text-accent-primary hover:underline disabled:opacity-50" onClick={() => {
              setPassword('');
              setError('');
              setPasswordReset(false);
              setRecovering(true);
            }}>{t('auth:recovery.forgot')}</button>
          )}

          <p className="mt-3 text-sm text-txt-tertiary">
            <Trans
              t={t}
              i18nKey="auth:login.registerPrompt"
              components={{
                actionLink: <Link to={`/register${safeRedirectPath(redirect, '') ? `?redirect=${encodeURIComponent(safeRedirectPath(redirect, ''))}` : ''}`} className="text-accent-primary hover:underline" />,
              }}
            />
          </p>
          {!isElectron() && hasDesktopBuild(navigator) && (
            <p className="mt-2 text-sm">
              <a href="/download" className="text-accent-primary hover:underline">{t('auth:login.downloadApp')}</a>
            </p>
          )}
        </form>}

        {instanceInfo && (
          <div className="mt-6 pt-4 border-t border-white/[0.04] text-center">
            <details>
              <summary className="cursor-pointer text-sm text-txt-secondary">{t('common:sourceCode.aboutWithSource')}</summary>
              <div className="mt-2 space-y-2">
                <InstanceVersionText version={instanceInfo.version} shwiftVersion={instanceInfo.shwiftVersion} className="text-xs text-txt-secondary" />
                <SourceCodeLink sourceCodeUrl={instanceInfo.sourceCodeUrl} />
              </div>
            </details>
          </div>
        )}
      </div>
    </div>
  );
}
