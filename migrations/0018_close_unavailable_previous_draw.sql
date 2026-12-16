DROP TRIGGER enqueue_draw_unavailable_on_close;
-- statement-breakpoint
CREATE TRIGGER enqueue_draw_unavailable_on_close AFTER UPDATE OF closed_at_ms ON events
WHEN OLD.closed_at_ms IS NULL AND NEW.closed_at_ms IS NOT NULL AND OLD.current_draw_id IS NOT NULL BEGIN
  INSERT INTO draw_unavailable_notifications (event_id, account_id, draw_id, created_at_ms, available_at_ms)
    SELECT NEW.id, p.member_id, OLD.current_draw_id, NEW.closed_at_ms, NEW.closed_at_ms
    FROM draw_participants p JOIN group_members m ON m.group_id = NEW.group_id AND m.account_id = p.member_id
    WHERE p.draw_id = OLD.current_draw_id
    ON CONFLICT (event_id, account_id, draw_id) DO NOTHING;
END;
