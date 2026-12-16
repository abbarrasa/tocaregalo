-- Read-only aggregates across draw-ready, draw-unavailable and member-removal notices.
-- A sending row's available time is its lease expiry.
WITH clock AS (SELECT CAST(unixepoch('now') AS INTEGER) * 1000 AS now_ms),
notifications AS (
  SELECT status, available_at_ms, failed_attempts, created_at_ms FROM draw_notifications
  UNION ALL
  SELECT status, available_at_ms, failed_attempts, created_at_ms FROM draw_unavailable_notifications
  UNION ALL
  SELECT status, available_at_ms, failed_attempts, created_at_ms FROM member_removal_notifications
)
SELECT status, count(*) AS total,
  sum(CASE WHEN status = 'pending' AND available_at_ms <= now_ms THEN 1 ELSE 0 END) AS due,
  sum(CASE WHEN status = 'sending' AND available_at_ms <= now_ms THEN 1 ELSE 0 END) AS expired_leases,
  max(failed_attempts) AS maximum_known_failures,
  max(CASE WHEN status IN ('pending', 'sending') THEN max(0, now_ms - created_at_ms) ELSE NULL END) AS oldest_unsettled_age_ms
FROM notifications CROSS JOIN clock GROUP BY status ORDER BY status;
