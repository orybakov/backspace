import { useContactAliasStore } from '../stores/contactAliasStore';
import { useAuthStore } from '../stores/authStore';
import { homeHostOf, deliveringHost, homeIdentityOf, isMine, selfIdentityOf, userDisplayName, type IdentityFields } from './identity';

// The API accepts row ids from the session's instance, never foreign row ids.
export function aliasTargetId(row: IdentityFields | null | undefined, origin: string): string | null {
  if (!row?.id) return null;
  if (origin === '') return row.id;
  const home = homeIdentityOf(row, origin);
  return home && homeHostOf(home.host) === homeHostOf(deliveringHost('')) ? home.userId : null;
}

export function aliasName(aliases: Record<string, string>, row: IdentityFields | null | undefined, origin: string, name: string): string {
  const id = aliasTargetId(row, origin);
  const alias = id && Object.hasOwn(aliases, id) ? aliases[id] : null;
  return alias ? `${name} (${alias})` : name;
}

export function useContactName(row: (IdentityFields & { username: string; displayName?: string | null }) | null | undefined, origin: string, name = row ? userDisplayName(row) : ''): string {
  return useContactAliasStore(s => aliasName(s.aliases, row, origin, name));
}

export function editableAliasTarget(row: IdentityFields, origin: string): string | null {
  const auth = useAuthStore.getState();
  if (!auth.user || !auth.token || !useContactAliasStore.getState().ready || isMine(row, origin, selfIdentityOf(auth.user, auth.myRowIds))) return null;
  return aliasTargetId(row, origin);
}
