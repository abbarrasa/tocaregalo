CREATE TABLE draw_unavailable_notifications (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  draw_id TEXT NOT NULL REFERENCES draws(id) ON DELETE CASCADE,
  created_at_ms INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'accepted', 'failed', 'cancelled')),
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 6),
  available_at_ms INTEGER NOT NULL,
  lease_token TEXT,
  accepted_at_ms INTEGER,
  CHECK ((status = 'sending' AND lease_token IS NOT NULL) OR (status <> 'sending' AND lease_token IS NULL)),
  PRIMARY KEY (event_id, account_id, draw_id),
  FOREIGN KEY (draw_id, account_id) REFERENCES draw_participants(draw_id, member_id) ON DELETE CASCADE
) STRICT;
-- statement-breakpoint
CREATE INDEX draw_unavailable_notifications_due
  ON draw_unavailable_notifications(available_at_ms, event_id, account_id, draw_id)
  WHERE status IN ('pending', 'sending');
-- statement-breakpoint
CREATE TABLE member_removal_notifications (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  membership_revision INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'accepted', 'failed', 'cancelled')),
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 6),
  available_at_ms INTEGER NOT NULL,
  lease_token TEXT,
  accepted_at_ms INTEGER,
  CHECK ((status = 'sending' AND lease_token IS NOT NULL) OR (status <> 'sending' AND lease_token IS NULL)),
  PRIMARY KEY (group_id, account_id, membership_revision)
) STRICT;
-- statement-breakpoint
CREATE INDEX member_removal_notifications_due
  ON member_removal_notifications(available_at_ms, group_id, account_id, membership_revision)
  WHERE status IN ('pending', 'sending');
-- statement-breakpoint
-- A membership change invalidates a previously current open draw. Notify only
-- participants who remain members; the removed person receives their own notice.
DROP TRIGGER membership_added;
-- statement-breakpoint
CREATE TRIGGER membership_added AFTER INSERT ON group_members BEGIN
  INSERT INTO draw_unavailable_notifications (event_id, account_id, draw_id, created_at_ms, available_at_ms)
    SELECT e.id, p.member_id, e.current_draw_id, d.created_at_ms, d.created_at_ms
    FROM events e JOIN groups g ON g.id = e.group_id
    JOIN draw_participants p ON p.draw_id = e.current_draw_id
    JOIN draws d ON d.id = e.current_draw_id
    JOIN group_members m ON m.group_id = e.group_id AND m.account_id = p.member_id
    WHERE e.group_id = NEW.group_id AND e.closed_at_ms IS NULL AND e.current_draw_id IS NOT NULL
      AND e.draw_membership_revision = g.membership_revision
    ON CONFLICT (event_id, account_id, draw_id) DO NOTHING;
  UPDATE groups SET membership_revision = membership_revision + 1 WHERE id = NEW.group_id;
  UPDATE draw_notifications SET status = 'cancelled', lease_token = NULL
    WHERE status IN ('pending', 'sending') AND event_id IN
      (SELECT id FROM events WHERE group_id = NEW.group_id AND closed_at_ms IS NULL);
END;
-- statement-breakpoint
DROP TRIGGER membership_removed;
-- statement-breakpoint
CREATE TRIGGER membership_removed AFTER DELETE ON group_members BEGIN
  INSERT INTO draw_unavailable_notifications (event_id, account_id, draw_id, created_at_ms, available_at_ms)
    SELECT e.id, p.member_id, e.current_draw_id, d.created_at_ms, d.created_at_ms
    FROM events e JOIN groups g ON g.id = e.group_id
    JOIN draw_participants p ON p.draw_id = e.current_draw_id
    JOIN draws d ON d.id = e.current_draw_id
    JOIN group_members m ON m.group_id = e.group_id AND m.account_id = p.member_id
    WHERE e.group_id = OLD.group_id AND e.closed_at_ms IS NULL AND e.current_draw_id IS NOT NULL
      AND e.draw_membership_revision = g.membership_revision
    ON CONFLICT (event_id, account_id, draw_id) DO NOTHING;
  UPDATE groups SET membership_revision = membership_revision + 1 WHERE id = OLD.group_id;
  INSERT INTO member_removal_notifications (group_id, account_id, membership_revision, created_at_ms, available_at_ms)
    SELECT id, OLD.account_id, membership_revision,
      CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER),
      0
    FROM groups WHERE id = OLD.group_id;
  UPDATE events SET redraw_required = 1 WHERE group_id = OLD.group_id AND closed_at_ms IS NULL;
  UPDATE draw_notifications SET status = 'cancelled', lease_token = NULL
    WHERE status IN ('pending', 'sending') AND event_id IN
      (SELECT id FROM events WHERE group_id = OLD.group_id
        AND (closed_at_ms IS NULL OR draw_notifications.account_id = OLD.account_id));
  UPDATE draw_unavailable_notifications SET status = 'cancelled', lease_token = NULL
    WHERE account_id = OLD.account_id AND status IN ('pending', 'sending') AND event_id IN
      (SELECT id FROM events WHERE group_id = OLD.group_id);
END;
-- statement-breakpoint
DROP TRIGGER cancel_removed_draw_notifications;
-- statement-breakpoint
CREATE TRIGGER enqueue_draw_unavailable_on_close AFTER UPDATE OF closed_at_ms ON events
WHEN OLD.closed_at_ms IS NULL AND NEW.closed_at_ms IS NOT NULL AND NEW.current_draw_id IS NOT NULL BEGIN
  INSERT INTO draw_unavailable_notifications (event_id, account_id, draw_id, created_at_ms, available_at_ms)
    SELECT NEW.id, p.member_id, NEW.current_draw_id, NEW.closed_at_ms, NEW.closed_at_ms
    FROM draw_participants p JOIN group_members m ON m.group_id = NEW.group_id AND m.account_id = p.member_id
    WHERE p.draw_id = NEW.current_draw_id
    ON CONFLICT (event_id, account_id, draw_id) DO NOTHING;
END;
