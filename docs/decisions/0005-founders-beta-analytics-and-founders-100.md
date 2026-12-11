# ADR 0005: Founders Beta badges and analytics

| | |
|---|---|
| Status | Proposed |
| Date | 2026-12-11 |

## Summary

**EXTEND** the existing SQLite database and `ProfileBadges` component rather than introducing an analytics service or a general achievement system. Award an instance-local numbered badge to the first 100 eligible local accounts and measure beta onboarding and meaningful engagement from minimal metadata.

## Context

Profile badges already have a place in the profile popout and full profile. Cosmetic ownership (ADR 0003) is a separate concept: founder recognition is permanent, not an equipped item, purchasable entitlement, or privilege. The small beta cohort does not justify another database, a telemetry pipeline, or additional infrastructure. Federation and account deletion complicate counting: a replica is not a local signup, and removing an account must not make its previously issued number available to somebody else.

## Decision

- Store the badge in nullable `users.founder_number` and enforce uniqueness for non-null numbers with `idx_users_founder_number`. Display it through the existing `ProfileBadges` component using the optional read-only shared `User.founderNumber` field; older producers may omit it. Numbers are local to an instance, not globally unique or federation-authoritative.
- Allocate slots 1–100 to live local accounts, transactionally, in ascending `created_at, id` order for the initial backfill. Existing numbers are not reassigned. Account tombstones retain their number, so a deleted founder still occupies its slot and the supply does not increase. Deleted or replicated accounts without numbers do not receive one. The badge is server-managed and not editable through profile or shop requests.
- Introduce `user_activation_milestones` (one row per user) for signup and first-known invite redemption, space join, user message, voice join and cosmetic claim timestamps. Introduce `user_daily_activity` (one row per user and UTC day) with boolean-like integer flags for message, voice and shop activity. Both reference `users` with cascading deletion. Activity recording is idempotent per day; recorded first milestones are retained on subsequent events and backfills.
- Migration `0041_founders_beta` is additive. Following migration, an idempotent startup backfill assigns unallocated founder slots and reconstructs milestones where historical timestamps exist: signup from user creation, invite redemption from the redemption metadata, space joins from membership timestamps, user messages from author/type/timestamp metadata, and claims from entitlement metadata. Unknown events (e.g. historical voice joins with no recorded timestamp) stay null; do not infer them from online presence. Do not fabricate historical activity from missing data.
- Serve admin-only aggregate `FoundersBetaSummary`: founder capacity and usage, onboarding funnel including 24-hour activation, meaningful daily and weekly active users, active spaces over seven days, and D1/D7 retention with eligible counts and nullable rates when there is no eligible cohort. Day boundaries are UTC. For activation and retention, meaningful activity is a user message (space or DM) or voice token issuance, not a login or shop action alone. Daily flags start with live recording; historical milestone backfill uses existing space message metadata but does not reconstruct historical daily retention. Metrics describe local activity, not a federation-wide user count.
- Privacy: analytics stores no private message or DM content, audio, channel names, IP addresses, attachments, recipient lists, or invite tokens. No external tracking or reporting is introduced. Historical queries read only event metadata needed for timestamps and eligibility. The summary exposes aggregate counts, not an individual timeline. Keep this data in the existing SQLite backup and deletion lifecycle; remove personal activity/milestone data when tombstoning and retain only the founder slot required to prevent reuse.

## Alternatives considered

- A standalone analytics database or external event collector adds infrastructure and privacy obligations without a proportionate benefit for this cohort.
- A generalized badge or entitlement engine mixes permanent founder recognition with cosmetic grants and revocation. It introduces a larger migration and unnecessarily broad write surface.
- Deriving the founder badge on each read from current signup rank would shift numbers on deletion or federation changes and cannot guarantee permanent allocation.

## Consequences and rollback

A small number of indexed SQLite rows per active user and day is enough to report the beta funnel. The migration does not rewrite existing profile or cosmetic data. Historic metrics are necessarily limited to available metadata; missing events must not be reported as observed events. D1/D7 eligibility is based on signup day as specified for this beta, so cohorts whose return day predates live collection will depress the initial rates. Voice token issuance is a proxy for participation, not proof of a successful audio connection. Free claims made via the shop endpoint are recorded live; historical entitlement metadata may cover a wider set of claim paths.

Take the existing consistent SQLite backup before rollout and verify `0041` and the backfill on a copy. To roll back behavior, revert application code and leave the additive tables, index, and column in place; do not recycle founder slots. For an exact schema rollback, restore the pre-migration backup together with the matching application version (this discards subsequent writes, so coordinate downtime and backup/export of intervening changes). Do not delete migration journal records alone or clear the founder numbers as a rollback strategy.
