import { describe, it, expect, vi, beforeEach } from 'vitest';

const state = vi.hoisted(() => ({
  livekit: { apiKey: 'k', apiSecret: 'secret-secret-secret-secret-1234', url: 'ws://lk', roomPrefix: '' },
}));

vi.mock('../config.js', () => ({
  config: {
    get livekit() { return state.livekit; },
  },
}));
vi.mock('../utils/auth.js', () => ({ authenticate: async () => {} }));
vi.mock('../utils/permissions.js', () => ({
  getChannelSpaceId: vi.fn(),
  hasPermission: vi.fn(),
  computePermissions: vi.fn(),
  isDmMember: vi.fn(),
  PermissionBits: {},
}));
vi.mock('../db/index.js', () => ({ getDb: vi.fn(), schema: {} }));

const { livekitRoomName, generateFederatedCallToken } = await import('./livekit.js');

function grantedRoom(jwt: string): string {
  const payload = JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString('utf8'));
  return payload.video.room;
}

describe('LIVEKIT_ROOM_PREFIX', () => {
  beforeEach(() => {
    state.livekit = { ...state.livekit, roomPrefix: '' };
  });

  it('leaves room names unchanged without a prefix', async () => {
    expect(livekitRoomName('chan-1')).toBe('chan-1');
    expect(grantedRoom(await generateFederatedCallToken('fed-1', 'u1', 'Alice'))).toBe('fed-1');
  });

  it('prefixes room names so a staging instance never shares rooms with production', async () => {
    state.livekit = { ...state.livekit, roomPrefix: 'dev-' };
    expect(livekitRoomName('chan-1')).toBe('dev-chan-1');
    expect(grantedRoom(await generateFederatedCallToken('fed-1', 'u1', 'Alice'))).toBe('dev-fed-1');
  });
});
