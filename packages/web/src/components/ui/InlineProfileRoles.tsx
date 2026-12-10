import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getApiForOrigin, useSpaceStore } from '../../stores/spaceStore';
import type { ProfileMemberContext } from '../../stores/uiStore';
import { useUIStore } from '../../stores/uiStore';
import { describeError } from '../../i18n/errors';
import { viewerCanManageRoleAt, viewerHoldsEveryBit, viewerHeldPermissions } from '../../utils/roleHierarchy';
import { stringToPermissions } from '../../utils/permissions';

/** Single-role writes use the space host's own permission and hierarchy checks. */
export function InlineProfileRoles({ member }: { member: ProfileMemberContext }) {
  const { t } = useTranslation(['social', 'common']);
  const space = useSpaceStore(s => s.spaces.find(row => row.id === member.spaceId));
  const members = useSpaceStore(s => s.members);
  const roles = useSpaceStore(s => s.roles);
  const held = useSpaceStore(s => viewerHeldPermissions(s.spacePermissions, member.spaceId));
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const target = members.find(row => row.userId === member.userId);
  if (!space || !target) return null;
  const assigned = (target.roles ?? []).filter(role => role.id !== space.id);
  const available = roles.filter(role => role.spaceId === space.id && role.id !== space.id &&
    !assigned.some(r => r.id === role.id) && viewerCanManageRoleAt(space, members, role.position) &&
    viewerHoldsEveryBit(held, stringToPermissions(role.permissions)));
  const change = async (id: string, add: boolean) => {
    if (!id || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await getApiForOrigin(space._instanceOrigin ?? '').spaces.changeMemberRole(space.id, member.userId, id, add);
      const store = useSpaceStore.getState();
      if (store.currentSpaceId === space.id) await store.loadSpaceDetail(space.id, { quiet: true });
    } catch (error) {
      useUIStore.getState().addToast(describeError(error), 'warning');
    } finally { lock.current = false; setBusy(false); }
  };
  return <>
    {assigned.map(role => <li key={role.id} className="inline-flex max-w-full items-center gap-1 rounded-md bg-white/[0.06] px-2 py-1 text-xs">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: role.color || '#b9bbbe' }} /><span className="truncate">{role.name}</span>
      {viewerCanManageRoleAt(space, members, role.position) && <button type="button" disabled={busy} aria-label={`${t('common:actions.remove')}: ${role.name}`} onClick={() => void change(role.id, false)}>×</button>}
    </li>)}
    {available.length > 0 && <li className="relative inline-flex h-7 w-7 items-center justify-center rounded-md bg-white/[0.06] focus-within:ring-2">
      <span aria-hidden="true">+</span><select className="absolute inset-0 w-full cursor-pointer opacity-0" aria-label={`${t('common:actions.add')}: ${t('social:profile.roles')}`} disabled={busy} value="" onChange={event => void change(event.target.value, true)}>
        <option value="" disabled>{t('social:profile.roles')}</option>
        {available.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}
      </select>
    </li>}
  </>;
}
