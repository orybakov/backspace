import type Database from 'better-sqlite3';
import type { FoundersBetaSummary } from '@backspace/shared';
import { addDays, utcDay } from '../telemetry/day.js';

export const FOUNDERS_LIMIT = 100;

function localUserWhere(alias = ''): string {
  const p = alias ? `${alias}.` : '';
  return `${p}home_instance IS NULL AND ${p}detached_home_instance IS NULL AND COALESCE(${p}federation_home_orphaned, 0) = 0 AND COALESCE(${p}is_deleted, 0) = 0`;
}

/** Run inside the account creation transaction. Tombstones participate in MAX. */
export function assignFounderNumber(sqlite: Database.Database, userId: string): void {
  sqlite.prepare(`
    UPDATE users SET founder_number = (SELECT COALESCE(MAX(founder_number), 0) + 1 FROM users)
    WHERE id = ? AND ${localUserWhere()}
      AND founder_number IS NULL
      AND (SELECT COALESCE(MAX(founder_number), 0) FROM users) < ?
  `).run(userId, FOUNDERS_LIMIT);
}

/** Historical milestones use existing metadata only; no historical daily/voice activity is inferred. */
export function backfillFoundersAndMilestones(sqlite: Database.Database): void {
  sqlite.transaction(() => {
    const { max } = sqlite.prepare('SELECT COALESCE(MAX(founder_number), 0) AS max FROM users').get() as { max: number };
    const candidates = sqlite.prepare(`
      SELECT id FROM users WHERE ${localUserWhere()}
        AND founder_number IS NULL
      ORDER BY created_at ASC, id ASC LIMIT ?
    `).all(Math.max(0, FOUNDERS_LIMIT - max)) as { id: string }[];
    for (const { id } of candidates) assignFounderNumber(sqlite, id);

    sqlite.prepare(`
      INSERT OR IGNORE INTO user_activation_milestones
        (user_id, signed_up_at, invite_redeemed_at, first_space_join_at, first_message_at, first_shop_claim_at)
      SELECT u.id, u.created_at,
        (SELECT MIN(redeemed_at) FROM invite_redemptions WHERE user_id = u.id),
        (SELECT MIN(joined_at) FROM space_members WHERE user_id = u.id),
        (SELECT MIN(created_at) FROM messages WHERE user_id = u.id AND type = 'user'),
        (SELECT MIN(granted_at) FROM cosmetic_entitlements
          WHERE subject_type = 'user' AND subject_id = u.id AND source = 'free_claim')
      FROM users u WHERE ${localUserWhere('u')}
        AND NOT EXISTS (SELECT 1 FROM user_activation_milestones WHERE user_id = u.id)
    `).run();

    sqlite.prepare(`
      UPDATE user_activation_milestones
      SET
        invite_redeemed_at = COALESCE(invite_redeemed_at, (SELECT MIN(redeemed_at) FROM invite_redemptions WHERE user_id = user_activation_milestones.user_id)),
        first_space_join_at = COALESCE(first_space_join_at, (SELECT MIN(joined_at) FROM space_members WHERE user_id = user_activation_milestones.user_id)),
        first_message_at = COALESCE(first_message_at, (SELECT MIN(created_at) FROM messages WHERE user_id = user_activation_milestones.user_id AND type = 'user')),
        first_shop_claim_at = COALESCE(first_shop_claim_at, (
          SELECT MIN(granted_at) FROM cosmetic_entitlements
          WHERE subject_type = 'user' AND subject_id = user_activation_milestones.user_id AND source = 'free_claim'
        ))
      WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = user_activation_milestones.user_id AND ${localUserWhere('u')})
        AND (invite_redeemed_at IS NULL OR first_space_join_at IS NULL OR first_message_at IS NULL OR first_shop_claim_at IS NULL)
    `).run();
  })();
}

export function recordUserSignup(
  sqlite: Database.Database,
  userId: string,
  { createdAt, inviteRedeemed }: { createdAt: number; inviteRedeemed: boolean },
): void {
  sqlite.prepare(`
    INSERT OR IGNORE INTO user_activation_milestones (user_id, signed_up_at, invite_redeemed_at)
    SELECT id, ?, ? FROM users WHERE id = ? AND ${localUserWhere()}
  `).run(createdAt, inviteRedeemed ? createdAt : null, userId);
}

type ActivityKind = 'message' | 'voice' | 'space_join' | 'shop_claim';
const milestoneColumn = {
  message: 'first_message_at',
  voice: 'first_voice_at',
  space_join: 'first_space_join_at',
  shop_claim: 'first_shop_claim_at',
} as const satisfies Record<ActivityKind, string>;

/** Best effort: analytics must never make message delivery, voice or a claim fail. */
export function recordMeaningfulActivity(
  sqlite: Database.Database,
  userId: string,
  kind: ActivityKind,
  now = Date.now(),
): void {
  try {
    sqlite.transaction(() => {
      const user = sqlite.prepare(`
        SELECT created_at FROM users WHERE id = ? AND ${localUserWhere()}
      `).get(userId) as { created_at: number } | undefined;
      if (!user) return;
      recordUserSignup(sqlite, userId, { createdAt: user.created_at, inviteRedeemed: false });
      const column = milestoneColumn[kind];
      sqlite.prepare(`UPDATE user_activation_milestones SET ${column} = COALESCE(${column}, ?) WHERE user_id = ?`)
        .run(now, userId);
      if (kind === 'space_join') return;
      sqlite.prepare(`
        INSERT INTO user_daily_activity (user_id, day, sent_message, joined_voice, shop_action)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (user_id, day) DO UPDATE SET
          sent_message = MAX(sent_message, excluded.sent_message),
          joined_voice = MAX(joined_voice, excluded.joined_voice),
          shop_action = MAX(shop_action, excluded.shop_action)
      `).run(userId, utcDay(new Date(now)), Number(kind === 'message'), Number(kind === 'voice'), Number(kind === 'shop_claim'));
    })();
  } catch {
    // Isolated fixtures or a failed analytics write must not affect the primary action.
  }
}

export function getFoundersBetaSummary(sqlite: Database.Database, today = utcDay(new Date())): FoundersBetaSummary {
  const { claimed, maxNumber } = sqlite.prepare(`
    SELECT COUNT(*) AS claimed, COALESCE(MAX(founder_number), 0) AS maxNumber
    FROM users WHERE founder_number IS NOT NULL AND founder_number <= ?
  `).get(FOUNDERS_LIMIT) as { claimed: number; maxNumber: number };
  const funnel = sqlite.prepare(`
    SELECT COUNT(*) AS signedUp, COUNT(m.invite_redeemed_at) AS inviteRedeemed,
      COUNT(m.first_space_join_at) AS joinedSpace, COUNT(m.first_message_at) AS sentMessage,
      COUNT(m.first_voice_at) AS joinedVoice, COUNT(m.first_shop_claim_at) AS claimedCosmetic,
      COUNT(CASE WHEN m.first_message_at <= m.signed_up_at + 86400000
        OR m.first_voice_at <= m.signed_up_at + 86400000 THEN 1 END) AS activated24h
    FROM user_activation_milestones m JOIN users u ON u.id = m.user_id
    WHERE ${localUserWhere('u')}
  `).get() as FoundersBetaSummary['funnel'];
  const weekStart = addDays(today, -6);
  const { dauMeaningful, wauMeaningful } = sqlite.prepare(`
    SELECT COUNT(DISTINCT CASE WHEN a.day = ? THEN a.user_id END) AS dauMeaningful,
      COUNT(DISTINCT a.user_id) AS wauMeaningful
    FROM user_daily_activity a JOIN users u ON u.id = a.user_id
    WHERE ${localUserWhere('u')}
      AND a.day BETWEEN ? AND ? AND (a.sent_message = 1 OR a.joined_voice = 1)
  `).get(today, weekStart, today) as Pick<FoundersBetaSummary['engagement'], 'dauMeaningful' | 'wauMeaningful'>;
  const { activeSpaces7d } = sqlite.prepare(`
    SELECT COUNT(*) AS activeSpaces7d FROM (
      SELECT c.space_id FROM messages m JOIN channels c ON c.id = m.channel_id
      JOIN spaces s ON s.id = c.space_id JOIN users u ON u.id = m.user_id
      WHERE ${localUserWhere('u')}
        AND m.type = 'user' AND m.created_at >= ? AND m.created_at < ?
      GROUP BY c.space_id HAVING COUNT(DISTINCT m.user_id) >= 2
    )
  `).get(Date.parse(`${weekStart}T00:00:00Z`), Date.parse(`${addDays(today, 1)}T00:00:00Z`)) as { activeSpaces7d: number };

  const retention = sqlite.prepare(`
    WITH cohort AS (
      SELECT m.user_id, date(m.signed_up_at / 1000.0, 'unixepoch') AS signup_day
      FROM user_activation_milestones m JOIN users u ON u.id = m.user_id
      WHERE ${localUserWhere('u')}
    )
    SELECT COUNT(CASE WHEN signup_day <= @d1Cutoff THEN 1 END) AS d1Eligible,
      COUNT(CASE WHEN signup_day <= @d1Cutoff AND EXISTS (
        SELECT 1 FROM user_daily_activity a WHERE a.user_id = cohort.user_id
          AND a.day = date(cohort.signup_day, '+1 day') AND (a.sent_message = 1 OR a.joined_voice = 1)
      ) THEN 1 END) AS d1Retained,
      COUNT(CASE WHEN signup_day <= @d7Cutoff THEN 1 END) AS d7Eligible,
      COUNT(CASE WHEN signup_day <= @d7Cutoff AND EXISTS (
        SELECT 1 FROM user_daily_activity a WHERE a.user_id = cohort.user_id
          AND a.day = date(cohort.signup_day, '+7 day') AND (a.sent_message = 1 OR a.joined_voice = 1)
      ) THEN 1 END) AS d7Retained
    FROM cohort
  `).get({ d1Cutoff: addDays(today, -1), d7Cutoff: addDays(today, -7) }) as Omit<FoundersBetaSummary['retention'], 'd1Rate' | 'd7Rate'>;
  return {
    generatedAt: Date.now(), today,
    founders: { limit: FOUNDERS_LIMIT, claimed, remaining: Math.max(0, FOUNDERS_LIMIT - maxNumber) },
    funnel,
    engagement: { dauMeaningful, wauMeaningful, activeSpaces7d },
    retention: {
      ...retention,
      d1Rate: retention.d1Eligible === 0 ? null : retention.d1Retained / retention.d1Eligible,
      d7Rate: retention.d7Eligible === 0 ? null : retention.d7Retained / retention.d7Eligible,
    },
  };
}
