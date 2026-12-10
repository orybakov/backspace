import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useContactAliasStore } from '../../stores/contactAliasStore';
import { editableAliasTarget } from '../../utils/contactAlias';
import { useUIStore } from '../../stores/uiStore';
import { describeError } from '../../i18n/errors';
import type { IdentityFields } from '../../utils/identity';

export function ContactAliasEditor({ user, origin, startEditing = false }: { user: IdentityFields; origin: string; startEditing?: boolean }) {
  const { t } = useTranslation(['social', 'common', 'errors']);
  const generation = useContactAliasStore(s => s.generation);
  const ready = useContactAliasStore(s => s.ready);
  const id = ready ? editableAliasTarget(user, origin) : null;
  const alias = useContactAliasStore(s => id && Object.hasOwn(s.aliases, id) ? (s.aliases[id] ?? '') : '');
  if (!id) return null;
  return <AliasField key={`${generation}:${id}`} id={id} alias={alias} t={t} startEditing={startEditing} />;
}

function AliasField({ id, alias, t, startEditing }: { id: string; alias: string; startEditing: boolean; t: ReturnType<typeof useTranslation<readonly ['social', 'common', 'errors']>>['t'] }) {
  const [editing, setEditing] = useState(startEditing);
  const [value, setValue] = useState(alias);
  const [busy, setBusy] = useState(false);
  async function save(next: string) {
    setBusy(true);
    const generation = useContactAliasStore.getState().generation;
    try {
      const saved = await useContactAliasStore.getState().save(id, next);
      if (saved) setEditing(false);
      else if (generation === useContactAliasStore.getState().generation) useUIStore.getState().addToast(t('errors:generic'), 'warning');
    }
    catch (error) {
      if (generation === useContactAliasStore.getState().generation) useUIStore.getState().addToast(describeError(error), 'warning');
    }
    finally { setBusy(false); }
  }
  return <div className="mt-2 text-sm">
    {!editing ? <button className="text-txt-secondary hover:text-txt-primary underline" type="button" onClick={() => { setValue(alias); setEditing(true); }}>{t(alias ? 'social:contactAlias.edit' : 'social:contactAlias.add')}</button> : <form onSubmit={e => { e.preventDefault(); void save(value); }} className="space-y-1">
      <label className="block text-txt-secondary">{t('social:contactAlias.label')}
        <input className="block w-full rounded bg-surface-base px-2 py-1 text-txt-primary" value={value} maxLength={64} onChange={e => setValue(e.target.value)} disabled={busy} autoFocus />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="text-accent-primary">{t('common:actions.save')}</button>
        <button type="button" disabled={busy} onClick={() => { setEditing(false); setValue(alias); }}>{t('common:actions.cancel')}</button>
        {alias && <button type="button" disabled={busy} onClick={() => void save('')}>{t('common:actions.remove')}</button>}
      </div>
    </form>}
  </div>;
}
