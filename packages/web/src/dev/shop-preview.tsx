// Dev-only workbench for Shwift Store (/shop) and ProfileInventorySection.
// Opened via /dev-shop.html?view=desktop|phone|account for Visual QA.
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { COSMETIC_CATALOG_COLLECTIONS, COSMETIC_CATALOG_ITEMS, NEON_REVENANT, type ShopInventoryResponse, type User } from '@backspace/shared';
import { ChannelSidebar } from '../components/layout/ChannelSidebar';
import { ShopPage } from '../components/shop/ShopPage';
import { MobileShopScreen } from '../components/layout/MobileShell';
import { AccountPanel } from '../components/modals/settingsPanels/AccountPanel';
import { useAuthStore } from '../stores/authStore';
import { useShopStore } from '../stores/shopStore';
import { useUIStore } from '../stores/uiStore';
import i18n, { initI18n } from '../i18n';
import { initializeInterfaceScale } from '../platform/interfaceScale';
import '../styles/globals.css';
import '../styles/appearance.css';
import '../styles/profileStudio.css';
import '../styles/profileCard.css';

type ViewMode = 'desktop' | 'phone' | 'account' | 'wardrobe';

const VIEW_USER: User = {
  id: 'workbench-user',
  username: 'allegnd',
  displayName: 'allegnd',
  avatar: null,
  banner: null,
  accentColor: '#7c6aff',
  avatarColor: 'lavender',
  bio: 'Любитель ночных созвонов и чистых профилей.',
  status: 'online',
  customStatus: 'Тестирую Shwift R1',
  isAdmin: false,
  createdAt: 1,
  homeInstance: null,
  homeUserId: null,
  replicatedInstances: [],
  cosmetics: {
    ...NEON_REVENANT,
    frame: 'observatory',
    sound: 'chime',
    games: ['Cyberpunk 2077', 'Portal 2'],
  },
};

const INVENTORY: ShopInventoryResponse = {
  claimedItemKeys: [
    'avatar:spectral-crown',
    'effect:neon-storm',
    'frame:observatory',
    'plate:ghostline',
    'name:chromatic',
    'avatar:frost-star-ring',
    'effect:midnight-snow',
    'sound:chime',
  ],
  grants: [
    { itemKey: 'avatar:spectral-crown', source: 'free_claim', grantedAt: 1 },
    { itemKey: 'effect:neon-storm', source: 'free_claim', grantedAt: 1 },
    { itemKey: 'frame:observatory', source: 'free_claim', grantedAt: 1 },
    { itemKey: 'plate:ghostline', source: 'free_claim', grantedAt: 1 },
    { itemKey: 'name:chromatic', source: 'free_claim', grantedAt: 1 },
    { itemKey: 'avatar:frost-star-ring', source: 'free_claim', grantedAt: 2 },
    { itemKey: 'effect:midnight-snow', source: 'free_claim', grantedAt: 2 },
    { itemKey: 'sound:chime', source: 'legacy_equipped', grantedAt: 1 },
  ],
};

function installMockFetch(): void {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
    const path = new URL(url, window.location.origin).pathname;
    if (path === '/api/shop/catalog') {
      return new Response(JSON.stringify({ version: 'workbench', updatedAt: 1, scope: 'user', collections: [...COSMETIC_CATALOG_COLLECTIONS], items: [...COSMETIC_CATALOG_ITEMS] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (path === '/api/shop/inventory') {
      return new Response(JSON.stringify(INVENTORY), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (path === '/api/shop/claim') {
      const body = init?.body ? JSON.parse(String(init.body)) as { itemKey?: string; collectionTheme?: string } : {};
      const next = new Set(INVENTORY.claimedItemKeys);
      if (body.itemKey) next.add(body.itemKey as typeof INVENTORY.claimedItemKeys[number]);
      if (body.collectionTheme) COSMETIC_CATALOG_COLLECTIONS.find(set => set.theme === body.collectionTheme)?.bundleItemKeys.forEach(key => next.add(key));
      INVENTORY.claimedItemKeys = [...next];
      INVENTORY.grants = [...next].map(itemKey => ({ itemKey, source: 'free_claim', grantedAt: Date.now() }));
      return new Response(JSON.stringify({
        claimedItemKeys: [...next],
        grants: [...next].map((itemKey) => ({ itemKey, source: 'free_claim', grantedAt: Date.now() })),
        newlyClaimed: [],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (path === '/api/users/@me') {
      const patch = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
      const current = useAuthStore.getState().user ?? VIEW_USER;
      return new Response(JSON.stringify({ ...current, ...patch }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (path === '/api/games/search') {
      return new Response(JSON.stringify({ games: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return realFetch(input, init);
  };
}

function readView(search: string): ViewMode {
  const value = new URLSearchParams(search).get('view');
  return value === 'phone' || value === 'account' || value === 'wardrobe' ? value : 'desktop';
}

async function start(): Promise<void> {
  const view = readView(window.location.search);
  const host = document.getElementById('root');
  if (!host) throw new Error('missing #root');
  initializeInterfaceScale();
  installMockFetch();
  await initI18n();
  await i18n.changeLanguage('ru');

  document.documentElement.dataset.viewport = view === 'phone' ? 'mobile' : 'desktop';
  useUIStore.setState({ isMobile: view === 'phone', showDms: true });
  useAuthStore.setState({ token: 'workbench-token', user: VIEW_USER });
  useShopStore.setState({
    claimedKeys: INVENTORY.claimedItemKeys,
    grants: INVENTORY.grants,
    loadedForUserId: VIEW_USER.id,
  });

  if (view === 'phone') {
    createRoot(host).render(
      <MemoryRouter initialEntries={['/shop']}>
        <div style={{ width: 390, height: 'calc(100 * var(--app-vh))' }} className="flex flex-col bg-surface-base overflow-hidden">
          <MobileShopScreen />
        </div>
      </MemoryRouter>,
    );
    return;
  }

  if (view === 'account') {
    createRoot(host).render(
      <MemoryRouter initialEntries={['/channels/@me']}>
        <div className="h-screen overflow-y-auto bg-surface-base p-6 flex justify-center items-start">
          <div className="w-full max-w-[780px] rounded-xl bg-surface-channel p-6 border border-white/10">
            <AccountPanel />
          </div>
        </div>
      </MemoryRouter>,
    );
    return;
  }

  createRoot(host).render(
    <MemoryRouter initialEntries={['/shop']}>
      <div className="h-screen flex bg-surface-base overflow-hidden">
        <div className="flex w-[312px] flex-shrink-0">
          <ChannelSidebar />
        </div>
        <div className="flex-1 min-w-0 flex overflow-hidden bg-surface-chat">
          <ShopPage initialTab={view === 'wardrobe' ? 'wardrobe' : 'collections'} />
        </div>
      </div>
    </MemoryRouter>,
  );
}

void start();
