-- Notify participants when a new current draw is published, even while the
-- event remains open. No historical draws are backfilled.
DROP TRIGGER enqueue_draw_notifications;
-- statement-breakpoint
CREATE TRIGGER enqueue_draw_notifications AFTER UPDATE OF current_draw_id ON events
WHEN OLD.current_draw_id IS NOT NEW.current_draw_id AND NEW.current_draw_id IS NOT NULL BEGIN
  INSERT INTO draw_notifications (event_id, account_id, draw_id, created_at_ms, available_at_ms)
    SELECT NEW.id, p.member_id, NEW.current_draw_id, d.created_at_ms, d.created_at_ms
    FROM draw_participants p JOIN group_members m ON m.group_id = NEW.group_id AND m.account_id = p.member_id
    JOIN draws d ON d.id = NEW.current_draw_id
    WHERE p.draw_id = NEW.current_draw_id
    ON CONFLICT (event_id, account_id) DO UPDATE SET
      draw_id = excluded.draw_id,
      created_at_ms = excluded.created_at_ms,
      status = 'pending',
      failed_attempts = 0,
      available_at_ms = excluded.available_at_ms,
      lease_token = NULL,
      accepted_at_ms = NULL;
END;
