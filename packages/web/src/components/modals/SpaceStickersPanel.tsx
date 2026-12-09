import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_STICKER_BYTES, MAX_SPACE_STICKERS, normalizeStickerName, stickerUrl } from '@backspace/shared/src/stickers';
import { spaceStickerApi, useStickerStore } from '../../stores/stickerStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { describeError } from '../../i18n/errors';

export function SpaceStickersPanel({ spaceId }: { spaceId: string }) {
  const { t } = useTranslation(['spaces', 'common']);
  const stickers = useStickerStore(s => s.stickersBySpace[spaceId]);
  const status = useStickerStore(s => s.statusBySpace[spaceId]);
  const load = useStickerStore(s => s.load);
  useEffect(() => {
    if (useStickerStore.getState().stickersBySpace[spaceId] === undefined) void load(spaceId);
  }, [spaceId, load]);
  const members = useSpaceStore(s => s.members);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const report = (name: string, error: unknown) => setErrors(old => [...old, `${name}: ${describeError(error)}`]);
  const upload = async (files: File[]) => {
    setBusy(true);
    setErrors([]);
    for (const [index, file] of files.entries()) {
      if ((useStickerStore.getState().stickersBySpace[spaceId]?.length ?? 0) >= MAX_SPACE_STICKERS) {
        setErrors(old => [...old, t('spaces:stickers.limitSkipped', { max: MAX_SPACE_STICKERS, files: files.slice(index).map(file => file.name).join(', ') })]);
        break;
      }
      try {
        if (!file.size || file.size > MAX_STICKER_BYTES) throw new Error(t('spaces:stickers.size'));
        const name = normalizeStickerName(file.name.replace(/\.[^.]*$/, '').slice(0, 100));
        if (!name) throw new Error(t('spaces:stickers.invalidName'));
        if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) throw new Error(t('spaces:stickers.format'));
        const image = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1]!);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
        await spaceStickerApi(spaceId).upload(spaceId, name, image);
        await useStickerStore.getState().load(spaceId);
      } catch (error) { report(file.name, error); }
    }
    setBusy(false);
  };
  const rename = async (id: string, old: string, value: string) => {
    const name = normalizeStickerName(value);
    if (!name) { report(old, new Error(t('spaces:stickers.invalidName'))); return; }
    if (name === old) return;
    try { await spaceStickerApi(spaceId).rename(spaceId, id, name); await useStickerStore.getState().load(spaceId); }
    catch (error) { report(old, error); }
  };
  const remove = async (id: string, name: string) => {
    setPendingDelete(null);
    try { await spaceStickerApi(spaceId).remove(spaceId, id); await useStickerStore.getState().load(spaceId); }
    catch (error) { report(name, error); }
  };
  return <section className="space-y-4">
    <h2 className="text-xl font-semibold text-txt-primary">{t('spaces:stickers.title')}</h2>
    <p className="text-sm text-txt-secondary">{t('spaces:stickers.hint')}</p>
    <div className="flex items-center justify-between gap-3">
      <span>{stickers?.length ?? 0} / {MAX_SPACE_STICKERS}</span>
      <label className="glass-pill p-2 cursor-pointer focus-within:ring-2 focus-within:ring-accent-primary">{t('spaces:stickers.upload')}
        <input aria-label={t('spaces:stickers.upload')} className="sr-only" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy || (stickers?.length ?? 0) >= MAX_SPACE_STICKERS} onChange={e => { void upload(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      </label>
    </div>
    {errors.map((error, i) => <p key={i} role="alert" className="text-red-400">{error}</p>)}
    {status === 'error' ? <div role="alert">
      <p>{t('spaces:stickers.loadFailed')}</p>
      <button type="button" onClick={() => void load(spaceId)}>{t('spaces:stickers.retry')}</button>
    </div> : !stickers ? <p role="status">{t('spaces:stickers.loading')}</p> : stickers.length === 0 ? <p>{t('spaces:stickers.empty')}</p> : null}
    <div className="grid gap-2">
    {stickers?.map(sticker => {
      const url = stickerUrl(sticker.token);
      const user = members.find(m => m.userId === sticker.createdBy)?.user;
      return <div key={sticker.id} className="flex items-center gap-3 glass-bubble rounded-lg p-2">
        {url && <img src={url} alt={sticker.name} className="h-10 w-10 object-contain" />}
        <input key={sticker.name} aria-label={t('spaces:stickers.nameOf', { name: sticker.name })} maxLength={100} disabled={busy} defaultValue={sticker.name} className="min-w-0 flex-1 bg-surface-elevated rounded p-2" onBlur={e => { const value = e.target.value; e.target.value = sticker.name; void rename(sticker.id, sticker.name, value); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        <span className="text-sm truncate">{user?.displayName || user?.username || '—'}</span>
        <button type="button" aria-label={t('spaces:stickers.removeOf', { name: sticker.name })} disabled={busy} className="text-red-400" onClick={() => setPendingDelete(sticker)}>{t('spaces:stickers.remove')}</button>
      </div>;
    })}
    </div>
    <ConfirmDialog isOpen={!!pendingDelete} onClose={() => setPendingDelete(null)} onConfirm={() => pendingDelete ? remove(pendingDelete.id, pendingDelete.name) : undefined} title={t('spaces:stickers.remove')} description={t('spaces:stickers.confirm', { name: pendingDelete?.name })} />
  </section>;
}
