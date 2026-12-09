import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_EMOJI_BYTES, MAX_SPACE_EMOJIS, normalizeEmojiName, parseCustomEmojiTokens } from '@backspace/shared/src/emojis';
import { spaceEmojiApi, useEmojiStore } from '../../stores/emojiStore';
import { useSpaceStore } from '../../stores/spaceStore';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CustomEmoji } from '../chat/CustomEmoji';

export function SpaceEmojisPanel({ spaceId }: { spaceId: string }) {
  const { t } = useTranslation(['spaces', 'common']);
  const emojis = useEmojiStore(s => s.emojisBySpace[spaceId]);
  const members = useSpaceStore(s => s.members);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const report = (name: string, error: unknown) => setErrors(old => [...old, `${name}: ${error instanceof Error ? error.message : String(error)}`]);
  const upload = async (files: File[]) => {
    setBusy(true);
    setErrors([]);
    for (const file of files) {
      try {
        if (!file.size || file.size > MAX_EMOJI_BYTES) throw new Error(t('spaces:emojis.size'));
        const name = file.name.replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9_]/g, '_').slice(0, 32).padEnd(2, '_');
        const image = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1]!);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
        await spaceEmojiApi(spaceId).upload(spaceId, name, image);
        await useEmojiStore.getState().load(spaceId);
      } catch (error) { report(file.name, error); }
    }
    setBusy(false);
  };
  const rename = async (id: string, old: string, value: string) => {
    const name = normalizeEmojiName(value);
    if (!name) { report(old, t('spaces:emojis.invalidName')); return; }
    if (name === old) return;
    try { await spaceEmojiApi(spaceId).rename(spaceId, id, name); await useEmojiStore.getState().load(spaceId); }
    catch (error) { report(old, error); }
  };
  const remove = async (id: string, name: string) => {
    setPendingDelete(null);
    try { await spaceEmojiApi(spaceId).remove(spaceId, id); await useEmojiStore.getState().load(spaceId); }
    catch (error) { report(name, error); }
  };
  return <section className="space-y-4">
    <h2 className="text-xl font-semibold text-txt-primary">{t('spaces:emojis.title')}</h2>
    <p className="text-sm text-txt-secondary">{t('spaces:emojis.hint')}</p>
    <div className="flex items-center justify-between gap-3">
      <span>{emojis?.length ?? 0} / {MAX_SPACE_EMOJIS}</span>
      <label className="glass-pill p-2 cursor-pointer">{t('spaces:emojis.upload')}
        <input aria-label={t('spaces:emojis.upload')} className="sr-only" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy || (emojis?.length ?? 0) >= MAX_SPACE_EMOJIS} onChange={e => { void upload(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      </label>
    </div>
    {errors.map((error, i) => <p key={i} role="alert" className="text-red-400">{error}</p>)}
    <div className="grid gap-2">
    {emojis?.map(emoji => {
      const part = parseCustomEmojiTokens(emoji.token)[0];
      const user = members.find(m => m.userId === emoji.createdBy)?.user;
      return <div key={emoji.id} className="flex items-center gap-3 glass-bubble rounded-lg p-2">
        {part?.type === 'emoji' && <CustomEmoji name={part.name} url={part.url} size={40} />}
        <input key={emoji.name} aria-label={t('spaces:emojis.name')} defaultValue={emoji.name} className="min-w-0 flex-1 bg-surface-elevated rounded p-2" onBlur={e => { const value = e.target.value; e.target.value = emoji.name; void rename(emoji.id, emoji.name, value); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        <span className="text-sm truncate">{user?.displayName || user?.username || '—'}</span>
        <button type="button" className="text-red-400" onClick={() => setPendingDelete(emoji)}>{t('spaces:emojis.remove')}</button>
      </div>;
    })}
    </div>
    <ConfirmDialog isOpen={!!pendingDelete} onClose={() => setPendingDelete(null)} onConfirm={() => pendingDelete ? remove(pendingDelete.id, pendingDelete.name) : undefined} title={t('spaces:emojis.remove')} description={t('spaces:emojis.confirm', { name: pendingDelete?.name })} />
  </section>;
}
