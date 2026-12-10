import type { User } from '@backspace/shared';
import i18n from '../../i18n';
import { editableAliasTarget } from '../../utils/contactAlias';
import { useContactAliasStore } from '../../stores/contactAliasStore';
import { useUIStore } from '../../stores/uiStore';
import type { ContextMenuAction } from '../../stores/contextMenuStore';

export function contactAliasMenuItems(user: User, origin: string): ContextMenuAction[] {
  const id = editableAliasTarget(user, origin);
  if (!id) return [];
  const alias = useContactAliasStore.getState().aliases[id];
  return [{ type: 'action', key: 'contact-alias', label: i18n.t(alias ? 'social:contactAlias.edit' : 'social:contactAlias.add'), onClick: () => {
    const ui = useUIStore.getState();
    if (ui.isMobile) ui.pushMobileScreen('user-profile', { userId: user.id, origin, editContactAlias: 'true' });
    else ui.openModal('userProfile', { userId: user.id, user, origin, editContactAlias: true });
  } }];
}
