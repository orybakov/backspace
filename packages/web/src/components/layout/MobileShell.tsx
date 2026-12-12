import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { bindMobileChatHistory, bindMobileShopHistory, mobileHistoryKey, recordMobileHistory, useUIStore } from '../../stores/uiStore';
import { useVoiceStore } from '../../stores/voiceStore';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { useMobileRouteSync } from '../../hooks/useMobileRouteSync';
import { MobileScreenStack } from './MobileScreenStack';
import { MobileBottomNav } from './MobileBottomNav';
import { useSwipeGesture } from '../../hooks/useSwipeGesture';
import { useVisualViewportInset } from '../../hooks/useVisualViewportInset';

import { MobileSpacesScreen } from './MobileSpacesScreen';
import { MobileDmsScreen } from './MobileDmsScreen';
import { MobileYouScreen } from './MobileYouScreen';
import { MobileChatScreen } from './MobileChatScreen';
import { MobileSettingsScreen } from './MobileSettingsScreen';
import { MobileInstancePanel } from './MobileInstancePanel';
import { MobileScreenHeader } from './MobileScreenHeader';
import { TransferIndicator } from './TransferIndicator';
import { MobileVoiceMiniBar } from './MobileVoiceMiniBar';
import { MobileVoiceFullScreen } from './MobileVoiceFullScreen';
import { MobileMembersScreen } from './MobileMembersScreen';
import { MobileGroupDmInfo } from './MobileGroupDmInfo';
import { FriendsPage } from '../chat/FriendsPage';
import { ProjectHubPage } from '../projectHub/ProjectHubPage';
import type { ProjectLinks } from '../../utils/projectLinks';
import { ShopPage } from '../shop/ShopPage';
import { ExplorePage } from '../chat/ExplorePage';
import { UserProfileModal } from '../modals/UserProfileModal';
import {
  GeneralPanel,
  UpdatesPanel,
  TelemetryPanel,
  RegistrationPanel,
  FederationPanel,
  StreamingPanel,
  StoragePanel,
  UsersPanel,
  SettingsPanelSuspense,
} from '../modals/lazySettingsPanels';

/**
 * Wrapper for the Federation sub-panel that forwards FederationPanel's
 * approval-count callback into the shared uiStore slot read by
 * MobileInstancePanel — this keeps the badge live while the admin is inside
 * the panel approving/denying requests.
 */
function MobileFederationPanelWrapper() {
  const { t } = useTranslation('settings');
  const setApprovalCount = useUIStore((s) => s.setFederationApprovalCount);
  return (
    <div className="flex flex-col h-full bg-surface-base">
      <MobileScreenHeader title={t('instance.tabs.federation')} rightActions={<TransferIndicator />} />
      <div className="flex-1 overflow-y-auto p-4">
        <SettingsPanelSuspense><FederationPanel onApprovalCountChange={setApprovalCount} /></SettingsPanelSuspense>
      </div>
    </div>
  );
}

/**
 * The Backspace page as a pushed screen: the screen header in place of the
 * page's own top bar. `links` defaults to the real constant, as on the page;
 * the design workbench passes filled-in values.
 */
export function MobileBackspaceScreen({ links }: { links?: ProjectLinks }) {
  const { t } = useTranslation('project');
  return (
    <div className="flex flex-col h-full bg-surface-base">
      <MobileScreenHeader title={t('nav.label')} />
      {/* min-h-0 lets this fill only what the header leaves: the page's root
          is h-full, which as a direct flex item would floor its height at the
          whole screen and push its last 48px under the stack's clip. */}
      <div className="flex-1 min-h-0 flex flex-col"><ProjectHubPage links={links} showTopBar={false} /></div>
    </div>
  );
}

export function MobileShopScreen() {
  const { t } = useTranslation('settings');
  return <div className="flex flex-col h-full bg-surface-base">
    <MobileScreenHeader title={t('shop.title')} />
    <div className="flex-1 min-h-0 overflow-y-auto"><ShopPage mobile /></div>
  </div>;
}

export const mobileScreenMap: Readonly<Record<string, (params?: Record<string, string>) => React.ReactNode>> = {
  'channel-chat': (params) => <MobileChatScreen params={params} />,
  'friends': () => <FriendsPage mobile />,
  'settings': () => <MobileSettingsScreen />,
  'settings-account': () => <MobileSettingsScreen initialPanel="account" />,
  'settings-appearance': () => <MobileSettingsScreen initialPanel="appearance" />,
  'settings-voice': () => <MobileSettingsScreen initialPanel="voice" />,
  'settings-privacy': () => <MobileSettingsScreen initialPanel="privacy" />,
  'settings-connections': () => <MobileSettingsScreen initialPanel="connections" />,
  'settings-keybinds': () => <MobileSettingsScreen initialPanel="keybinds" />,
  'settings-about': () => <MobileSettingsScreen initialPanel="about" />,
  'settings-desktop': () => <MobileSettingsScreen initialPanel="desktop" />,
  'settings-instance': () => <MobileInstancePanel />,
  'settings-instance-general': () => (
    <div className="flex flex-col h-full bg-surface-base">
      <MobileScreenHeader title={i18n.t('settings:instance.tabs.general')} rightActions={<TransferIndicator />} />
      <div className="flex-1 overflow-y-auto p-4"><SettingsPanelSuspense><GeneralPanel /></SettingsPanelSuspense></div>
    </div>
  ),
  'settings-instance-registration': () => (
    <div className="flex flex-col h-full bg-surface-base">
      <MobileScreenHeader title={i18n.t('settings:instance.tabs.registration')} rightActions={<TransferIndicator />} />
      <div className="flex-1 overflow-y-auto p-4"><SettingsPanelSuspense><RegistrationPanel /></SettingsPanelSuspense></div>
    </div>
  ),
  'settings-instance-federation': () => <MobileFederationPanelWrapper />,
  'settings-instance-streaming': () => (
    <div className="flex flex-col h-full bg-surface-base">
      <MobileScreenHeader title={i18n.t('settings:instance.tabs.streaming')} rightActions={<TransferIndicator />} />
      <div className="flex-1 overflow-y-auto p-4"><SettingsPanelSuspense><StreamingPanel /></SettingsPanelSuspense></div>
    </div>
  ),
  'settings-instance-storage': () => (
    <div className="flex flex-col h-full bg-surface-base">
      <MobileScreenHeader title={i18n.t('settings:instance.tabs.storage')} rightActions={<TransferIndicator />} />
      <div className="flex-1 overflow-y-auto p-4"><SettingsPanelSuspense><StoragePanel /></SettingsPanelSuspense></div>
    </div>
  ),
  'settings-instance-updates': () => (
    <div className="flex flex-col h-full bg-surface-base">
      <MobileScreenHeader title={i18n.t('settings:instance.tabs.updates')} rightActions={<TransferIndicator />} />
      <div className="flex-1 overflow-y-auto p-4"><SettingsPanelSuspense><UpdatesPanel /></SettingsPanelSuspense></div>
    </div>
  ),
  'settings-instance-users': () => (
    <div className="flex flex-col h-full bg-surface-base">
      <MobileScreenHeader title={i18n.t('settings:instance.tabs.users')} rightActions={<TransferIndicator />} />
      <div className="flex-1 overflow-y-auto p-4"><SettingsPanelSuspense><UsersPanel /></SettingsPanelSuspense></div>
    </div>
  ),
  'settings-instance-telemetry': () => (
    <div className="flex flex-col h-full bg-surface-base">
      <MobileScreenHeader title={i18n.t('settings:instance.tabs.telemetry')} rightActions={<TransferIndicator />} />
      <div className="flex-1 overflow-y-auto p-4"><SettingsPanelSuspense><TelemetryPanel /></SettingsPanelSuspense></div>
    </div>
  ),
  'members': (params) => <MobileMembersScreen params={params} />,
  'group-dm-info': (params) => <MobileGroupDmInfo params={params} />,
  'voice-full': () => <MobileVoiceFullScreen />,
  'explore': () => <ExplorePage />,
  'shop': () => <MobileShopScreen />,
  'backspace': () => <MobileBackspaceScreen />,
  'user-profile': (params) => {
    // Open the user profile modal with the userId from params
    if (params?.userId) {
      // Set modalData so UserProfileModal can read it. `origin` is the
      // instance whose id `userId` is. A profile opened for a space member
      // carries that member, so the modal can show their roles and read their
      // user from the space rather than the home instance.
      const member = params.spaceId && params.memberUserId
        ? { spaceId: params.spaceId, userId: params.memberUserId }
        : null;
      useUIStore.getState().openModal('userProfile', { userId: params.userId, origin: params.origin ?? '', member, editContactAlias: params.editContactAlias === 'true' });
    }
    return <UserProfileModal />;
  },
};

export function MobileShell() {
  const mobileScreen = useUIStore((s) => s.mobileScreen);
  const popMobileScreen = useUIStore((s) => s.popMobileScreen);
  const mobileStack = useUIStore((s) => s.mobileStack);
  const currentVoiceChannelId = useVoiceStore((s) => s.currentVoiceChannelId);
  const activeDmCall = useVoiceStore((s) => s.activeDmCall);
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const wasOnMobileShop = useRef(false);
  const wasInMobileChat = useRef<string | null>(null);
  const previousLocation = useRef<typeof location>();
  const browserPop = useRef<{ key: string; restored: boolean; pending: boolean } | null>(null);

  useSwipeGesture({ onSwipeRight: popMobileScreen, enabled: mobileStack.length > 0 });

  // A restored stack already includes the routed screen, possibly below an
  // overlay. Don't append a second chat when POP changes the pathname.
  const pop = browserPop.current;
  const waitingForPop = pop?.pending && pop.key !== location.key;
  const restoredByPop = navigationType === 'POP' && pop?.key === location.key && pop.restored;
  useMobileRouteSync(waitingForPop || restoredByPop ? '' : location.pathname, location.key);

  useEffect(() => {
    const previous = previousLocation.current;
    if (previous === location) return;
    previousLocation.current = location;
    if (location.pathname === '/shop') bindMobileShopHistory(location.key);
    if (navigationType === 'PUSH') bindMobileChatHistory(location.pathname, location.key, previous?.pathname);
    // Route sync has run by now, so this also records initial deep links.
    recordMobileHistory(location.key, navigationType === 'REPLACE' ? previous?.key : undefined);
  }, [navigationType, location]);

  useEffect(() => {
    const hasShopOnStack = mobileStack.some((entry) => entry.screen === 'shop');
    if (hasShopOnStack) {
      wasOnMobileShop.current = true;
      return;
    }
    const closedShop = wasOnMobileShop.current;
    wasOnMobileShop.current = false;
    if (closedShop && location.pathname === '/shop' && !browserPop.current?.pending) {
      navigate('/channels/@me', { replace: true });
    }
  }, [mobileStack, location.pathname, navigate]);

  useEffect(() => {
    const previousSpaceId = wasInMobileChat.current;
    const chat = [...mobileStack].reverse().find(entry => entry.screen === 'channel-chat');
    const route = location.pathname.match(/^\/channels\/([^/]+)\/([^/]+)$/);
    wasInMobileChat.current = chat ? chat.params?.spaceId || route?.[1] || '' : null;
    const pop = browserPop.current;
    const pendingPop = pop?.pending;
    if (pop?.key === location.key) pop.pending = false;
    // POP can update the store before the Router location commits. Never
    // replace the browser's destination, including POPs with the same URL.
    if (pendingPop || previousSpaceId === null || chat || !route || useUIStore.getState().mobileStack.some(entry => entry.screen === 'channel-chat')) return;
    // If a chat had no owned history entry, in-app Back only pops the store.
    // Replace its stale URL so the root stays open even after a reload.
    const spaceId = previousSpaceId || route[1];
    navigate(spaceId === '@me' ? '/channels/@me' : `/channels/${spaceId}`, { replace: true });
  }, [mobileStack, location.pathname, location.key, navigate]);

  useEffect(() => {
    const handlePopState = () => {
      const key = mobileHistoryKey();
      const pop = { key, restored: true, pending: true };
      browserPop.current = pop;
      pop.restored = useUIStore.getState().restoreMobileScreenFromHistory(key);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const rootScreens: Record<string, React.ReactNode> = {
    spaces: <MobileSpacesScreen />, // i18n-check: allow-literal (object keys, not JSX text)
    dms: <MobileDmsScreen />, // i18n-check: allow-literal (object keys, not JSX text)
    you: <MobileYouScreen />,
  };

  // Size the shell to the visual viewport when the iOS soft keyboard is open
  // so a `position: absolute; bottom: 0` child (the chat composer) lands on
  // the keyboard's top edge — independent of how reliably the
  // `visualViewport.resize` event fires in standalone PWA mode. When the
  // keyboard is closed we use `100dvh` so the shell extends through the
  // home-indicator safe area as designed. See `useVisualViewportInset` for
  // the iOS-PWA-specific fallback (focusin polling) that updates `height`
  // even when no `resize` event ever lands.
  const { keyboardOpen, height: vvHeight, offsetTop: vvOffsetTop } = useVisualViewportInset();
  const shellHeight = keyboardOpen && vvHeight !== null ? `${vvHeight}px` : 'calc(100*var(--app-dvh))';
  const shellTransform = keyboardOpen && vvHeight !== null && vvOffsetTop ? `translateY(${vvOffsetTop}px)` : undefined;

  return (
    <div className="flex flex-col bg-surface-base" style={{ height: shellHeight, paddingTop: 'var(--safe-top)', transform: shellTransform }}>
      <MobileScreenStack
        rootScreen={rootScreens[mobileScreen]}
        screenMap={mobileScreenMap}
      />

      {/* Voice mini-bar: shown in a voice channel or a DM call */}
      {(currentVoiceChannelId || activeDmCall) && <MobileVoiceMiniBar />}

      {/* Bottom nav — MobileBottomNav hides itself when stack is non-empty */}
      <MobileBottomNav />
    </div>
  );
}
