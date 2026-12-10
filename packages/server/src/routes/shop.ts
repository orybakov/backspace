import type { ShopClaimRequest } from '@backspace/shared';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../db/index.js';
import { authenticate } from '../utils/auth.js';
import { sendError } from '../utils/httpErrors.js';
import { listUserInventory, claimFreeCosmetics } from '../utils/shopEntitlements.js';

export async function shopRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/shop/inventory', { preHandler: [authenticate] }, async (request, reply) => {
    const db = getDb();
    const user = db.select().from(schema.users).where(eq(schema.users.id, request.userId)).get();
    if (!user) return sendError(reply, 404, 'user_not_found');
    if (user.isDeleted) return sendError(reply, 401, 'account_deleted');
    const isManagedReplica = Boolean(user.homeInstance && user.federationHomeOrphaned !== 1);
    return reply.code(200).send(listUserInventory(user.id, isManagedReplica ? null : user.cosmetics));
  });

  app.post('/api/shop/claim', { preHandler: [authenticate] }, async (request, reply) => {
    const db = getDb();
    const user = db.select().from(schema.users).where(eq(schema.users.id, request.userId)).get();
    if (!user) return sendError(reply, 404, 'user_not_found');
    if (user.isDeleted) return sendError(reply, 401, 'account_deleted');
    if (user.homeInstance && user.federationHomeOrphaned !== 1) return sendError(reply, 403, 'profile_managed_by_home');
    const result = claimFreeCosmetics(user.id, request.body as ShopClaimRequest);
    if (result === 'validation_failed') return sendError(reply, 400, result);
    if (result === 'cosmetic_claim_not_free') return sendError(reply, 403, result);
    return reply.code(200).send(result);
  });
}
