import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { User } from '@backspace/shared';
import type { AnchorRect, Placement } from '../hooks/useFloatingPosition';

type ModalType =
  | 'createSpace'
  | 'joinSpace'
  | 'createChannel'
  | 'createCategory'
  | 'invite'
  | 'userSettings'
  | 'spaceSettings'
  | 'channelSettings'
  | 'categorySettings'
  | 'imagePreview'
  | 'newDm'
  | 'addDmMember'
  | 'groupDmSettings'
  | 'userProfile'
  | 'connectAndJoin'
  | 'memberRoles'
  | null;

/**
 * The space member a profile was opened for: the space, and that member's user
 * id on the space's instance (a federated member's local replicated id there,
 * not their home id). Surfaces that know they are showing a space member pass
 * it so the profile can show the member's roles; everywhere else leaves it out.
 */
export interface ProfileMemberContext {
  spaceId: string;
  userId: string;
}

interface MobileStackEntry {
  screen: string;
  params?: Record<string, string>;
}

// Browser history belongs to individual stack entries, not screen names (the
// same screen can occur twice). Keep this metadata out of the persisted store.
const mobileHistoryKeys = new WeakMap<MobileStackEntry, string>();
const mobileHistoryStacks = new Map<string, Pick<UIState, 'mobileStack' | 'mobileScreen'>>();
let pendingMobileBack: MobileStackEntry | undefined;
let mobileOverlaySequence = 0;

export function mobileHistoryKey(): string {
  // React Router uses 'default' for the initial, keyless browser entry.
  return window.history.state?.key ?? 'default';
}

function cloneMobileStack(stack: MobileStackEntry[]): MobileStackEntry[] {
  return stack.map(entry => {
    const clone = { ...entry, ...(entry.params && { params: { ...entry.params } }) };
    const key = mobileHistoryKeys.get(entry);
    if (key !== undefined) mobileHistoryKeys.set(clone, key);
    return clone;
  });
}

export function recordMobileHistory(key: string, replacedKey?: string): void {
  if (replacedKey !== undefined && replacedKey !== key) mobileHistoryStacks.delete(replacedKey);
  const { mobileScreen, mobileStack } = useUIStore.getState();
  mobileHistoryStacks.set(key, { mobileScreen, mobileStack: cloneMobileStack(mobileStack) });
}

function normalizeMobilePath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}

export function bindMobileShopHistory(key: string): void {
  const entry = useUIStore.getState().mobileStack.at(-1);
  const state = window.history.state;
  // The shortcut owns a router entry even if the mobile shell was remounted.
  // Direct links have no known predecessor and keep the replace-to-root fallback.
  if (entry?.screen === 'shop' && state?.key === key && state.usr?.shopShortcut && state.idx > 0) {
    mobileHistoryKeys.set(entry, key);
  }
}

export function bindMobileChatHistory(pathname: string, key: string, previousPathname: string | undefined): void {
  const { mobileStack } = useUIStore.getState();
  const entry = mobileStack.at(-1);
  if (entry?.screen !== 'channel-chat' || !entry.params || window.history.state?.key !== key) return;
  const { spaceId, channelId } = entry.params;
  if (normalizeMobilePath(pathname) !== `/channels/${spaceId}/${channelId}`) return;
  // Back can traverse to this chat's root or a prior chat. A deep link or a
  // first chat opened from another tab uses the replace-to-root fallback.
  const prevPath = previousPathname ? normalizeMobilePath(previousPathname) : undefined;
  if (prevPath === `/channels/${spaceId}` || mobileStack.slice(0, -1).some(item => item.screen === 'channel-chat')) {
    mobileHistoryKeys.set(entry, key);
  }
}

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface Toast {
  id: string;
  message: string;
  type: 'info' | 'warning' | 'success';
  action?: ToastAction;
}

interface UIState {
  sidebarOpen: boolean;
  memberListOpen: boolean;
  activeModal: ModalType;
  modalData: Record<string, unknown>;
  isMobile: boolean;
  showDms: boolean;
  imagePreviewUrl: string | null;
  userProfilePopout: {
    user: User | null;
    /** The instance that issued `user` ('' = the page's own). */
    origin: string;
    /** Rect of the element the card was opened from. The card places itself off
     *  this rect once it knows its own measured size — callers never compute
     *  coordinates, so no surface can drift by re-anchoring to itself. */
    anchor: AnchorRect | null;
    placement: Placement;
    member: ProfileMemberContext | null;
  };
  toasts: Toast[];
  toggleSidebar: () => void;
  toggleMemberList: () => void;
  openModal: (modal: ModalType, data?: Record<string, unknown>) => void;
  closeModal: () => void;
  setIsMobile: (isMobile: boolean) => void;
  setShowDms: (show: boolean) => void;
  openImagePreview: (url: string) => void;
  closeImagePreview: () => void;
  /**
   * Show `user`'s profile: `origin` is the instance that issued the row, which
   * every lookup and request the profile makes goes to or is keyed by.
   */
  openUserProfile: (user: User, origin: string, anchor: AnchorRect, placement?: Placement, member?: ProfileMemberContext) => void;
  closeUserProfile: () => void;
  addToast: (message: string, type?: 'info' | 'warning' | 'success', duration?: number, action?: ToastAction) => void;
  removeToast: (id: string) => void;
  lastChannelPerSpace: Record<string, string>;
  setLastChannel: (spaceId: string, channelId: string) => void;
  voiceChatOpen: boolean;
  voiceFullscreen: boolean;
  pipCollapsed: boolean;
  toggleVoiceChat: () => void;
  toggleVoiceFullscreen: () => void;
  setVoiceFullscreen: (fullscreen: boolean) => void;
  setPipCollapsed: (collapsed: boolean) => void;
  floatingPanelHeight: number;
  setFloatingPanelHeight: (height: number) => void;

  // Mobile navigation
  mobileScreen: 'spaces' | 'dms' | 'you';
  mobileStack: MobileStackEntry[];
  setMobileTab: (tab: 'spaces' | 'dms' | 'you') => void;
  pushMobileScreen: (screen: string, params?: Record<string, string>, options?: { skipHistory?: boolean }) => void;
  popMobileScreen: () => void;
  restoreMobileScreenFromHistory: (key: string) => boolean;

  // Federation approval-count badge (surfaced by MobileInstancePanel; kept fresh
  // by the FederationPanel via `onApprovalCountChange` whenever an admin
  // approves/denies a request from inside the panel)
  federationApprovalCount: number;
  setFederationApprovalCount: (count: number) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set, get) => ({
      sidebarOpen: true,
      memberListOpen: true,
      activeModal: null,
      modalData: {},
      isMobile: false,
      showDms: false,
      imagePreviewUrl: null,
      userProfilePopout: {
        user: null,
        origin: '',
        anchor: null,
        placement: 'right',
        member: null,
      },
      toasts: [],

      toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
      toggleMemberList: () => set((state) => ({ memberListOpen: !state.memberListOpen })),

      openModal: (modal, data = {}) => set({ activeModal: modal, modalData: data }),
      closeModal: () => set({ activeModal: null, modalData: {} }),

      setIsMobile: (isMobile) => {
        const prev = get().isMobile;
        if (prev === isMobile) return;
        if (isMobile) {
          set({ isMobile, sidebarOpen: false, memberListOpen: false });
        } else {
          // On desktop transition: restore sidebar, clear mobile nav state
          // memberListOpen is NOT reset here — it keeps its persisted/toggled value
          set({ isMobile, sidebarOpen: true, mobileScreen: 'spaces' as const, mobileStack: [] });
        }
      },

      setShowDms: (show) => set({ showDms: show }),

      openImagePreview: (url) => set({ activeModal: 'imagePreview', imagePreviewUrl: url }),
      closeImagePreview: () => set({ activeModal: null, imagePreviewUrl: null }),

      openUserProfile: (user, origin, anchor, placement = 'right', member) => {
        if (get().isMobile) {
          // On mobile, push a full-screen user profile instead of a positioned popout
          const params: Record<string, string> = { userId: user.id, origin };
          if (member) {
            params.spaceId = member.spaceId;
            params.memberUserId = member.userId;
          }
          get().pushMobileScreen('user-profile', params);
        } else {
          set({ userProfilePopout: { user, origin, anchor, placement, member: member ?? null } });
        }
      },
      closeUserProfile: () => set({
        userProfilePopout: { user: null, origin: '', anchor: null, placement: 'right', member: null }
      }),

      addToast: (message, type = 'info', duration = 5000, action) => {
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
        set((state) => ({ toasts: [...state.toasts, { id, message, type, action }] }));
        // A duration of 0 means the toast stays until the viewer dismisses it.
        // An actionable toast that vanishes on a timer is worse than none: the
        // action is the whole point, and five seconds is not enough to notice a
        // toast, read it, and decide to click it.
        if (duration > 0) {
          setTimeout(() => {
            set((state) => ({ toasts: state.toasts.filter(t => t.id !== id) }));
          }, duration);
        }
      },
      removeToast: (id) => set((state) => ({ toasts: state.toasts.filter(t => t.id !== id) })),

      lastChannelPerSpace: {},
      setLastChannel: (spaceId, channelId) => set((state) => ({
        lastChannelPerSpace: { ...state.lastChannelPerSpace, [spaceId]: channelId },
      })),

      voiceChatOpen: false,
      voiceFullscreen: false,
      pipCollapsed: false,
      toggleVoiceChat: () => set((state) => ({ voiceChatOpen: !state.voiceChatOpen })),
      toggleVoiceFullscreen: () => set((state) => ({ voiceFullscreen: !state.voiceFullscreen })),
      setVoiceFullscreen: (fullscreen) => set({ voiceFullscreen: fullscreen }),
      setPipCollapsed: (collapsed) => set({ pipCollapsed: collapsed }),
      floatingPanelHeight: 140,
      setFloatingPanelHeight: (height) => set({ floatingPanelHeight: height }),

      mobileScreen: 'spaces',
      mobileStack: [],

      setMobileTab: (tab) => {
        set({ mobileScreen: tab, mobileStack: [] });
        recordMobileHistory(mobileHistoryKey());
      },

      pushMobileScreen: (screen, params, options) => {
        const entry = { screen, params };
        if (!options?.skipHistory) {
          const state = window.history.state;
          const uniqueId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now().toString(36)}-${++mobileOverlaySequence}`;
          const key = `mobile-${uniqueId}`;
          recordMobileHistory(mobileHistoryKey());
          // Keep the index and location state BrowserRouter uses for POP.
          window.history.pushState({ ...state, idx: (state?.idx ?? 0) + 1, key, mobileScreen: screen }, '');
          mobileHistoryKeys.set(entry, key);
          set({ mobileStack: [...get().mobileStack, entry] });
          recordMobileHistory(key);
          return;
        }
        set((state) => ({ mobileStack: [...state.mobileStack, entry] }));
      },

      popMobileScreen: () => {
        const { mobileStack } = get();
        const entry = mobileStack.at(-1);
        if (!entry) return;
        const key = mobileHistoryKeys.get(entry);
        if (key !== undefined && key === window.history.state?.key) {
          // POP will update the stack, so a second tap cannot step back twice.
          if (pendingMobileBack !== entry) {
            pendingMobileBack = entry;
            window.history.back();
          }
          return;
        }
        set({ mobileStack: mobileStack.slice(0, -1) });
      },

      restoreMobileScreenFromHistory: key => {
        const { mobileStack } = get();
        const pending = pendingMobileBack;
        pendingMobileBack = undefined;
        const snapshot = mobileHistoryStacks.get(key);
        if (snapshot !== undefined) {
          set({ mobileScreen: snapshot.mobileScreen, mobileStack: cloneMobileStack(snapshot.mobileStack) });
          return true;
        }
        // A reload inside the shop drops the in-memory snapshots, not history.state.
        const tab = window.history.state?.shopReturnTab;
        if (!window.history.state?.mobileScreen && (tab === 'spaces' || tab === 'dms' || tab === 'you')) {
          set({ mobileScreen: tab, mobileStack: [] });
          return true;
        }
        if (mobileStack.length > 0 && (!pending || mobileStack.at(-1) === pending)) {
          set({ mobileStack: mobileStack.slice(0, -1) });
        }
        return false;
      },

      federationApprovalCount: 0,
      setFederationApprovalCount: (count) => set({ federationApprovalCount: count }),
    }),
    {
      name: 'backspace-ui-settings',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        memberListOpen: state.memberListOpen,
        lastChannelPerSpace: state.lastChannelPerSpace,
      }),
    }
  )
);
