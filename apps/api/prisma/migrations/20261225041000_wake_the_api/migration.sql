-- Whatever has to be done at some moment leaves a job for that moment, in the same
-- transaction: there is never something waiting that nobody will come back to. A job
-- carries nothing. It wakes the API, which looks at what is due.
--
-- One transaction for each table: the API before this one may be running, and holding
-- several of them could leave it and this waiting for each other.

BEGIN;

CREATE FUNCTION wake_for_message() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM queue.enqueue('messages.send', p_run_at => NEW.not_before);
  RETURN NULL;
END $$;

CREATE FUNCTION wake_for_fallback() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM queue.enqueue('messages.send', p_run_at => NEW.fallback_due_at);
  RETURN NULL;
END $$;

CREATE TRIGGER trg_notifications_wake_new AFTER INSERT ON notifications
  FOR EACH ROW WHEN (NEW.status = 'PENDING') EXECUTE FUNCTION wake_for_message();
CREATE TRIGGER trg_notifications_wake_later AFTER UPDATE ON notifications
  FOR EACH ROW WHEN (NEW.status = 'PENDING'
    AND (OLD.status <> 'PENDING' OR OLD.not_before <> NEW.not_before))
  EXECUTE FUNCTION wake_for_message();
CREATE TRIGGER trg_notifications_wake_fallback AFTER UPDATE ON notifications
  FOR EACH ROW WHEN (NEW.fallback_due_at IS NOT NULL
    AND OLD.fallback_due_at IS DISTINCT FROM NEW.fallback_due_at)
  EXECUTE FUNCTION wake_for_fallback();
CREATE TRIGGER trg_notifications_wake_new_fallback AFTER INSERT ON notifications
  FOR EACH ROW WHEN (NEW.fallback_due_at IS NOT NULL) EXECUTE FUNCTION wake_for_fallback();

COMMIT;

BEGIN;

CREATE FUNCTION wake_for_published() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM queue.enqueue('zones.alert');
  RETURN NULL;
END $$;

CREATE TRIGGER trg_zone_fanouts_wake AFTER INSERT ON zone_fanouts
  FOR EACH ROW EXECUTE FUNCTION wake_for_published();

COMMIT;

BEGIN;

CREATE FUNCTION wake_for_zone_alert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM queue.enqueue('zones.alert', p_run_at => NEW.due_at);
  RETURN NULL;
END $$;

CREATE TRIGGER trg_zone_alerts_wake AFTER UPDATE ON zone_alerts
  FOR EACH ROW WHEN (NEW.handled_at IS NULL AND NEW.due_at IS NOT NULL
    AND OLD.due_at IS DISTINCT FROM NEW.due_at)
  EXECUTE FUNCTION wake_for_zone_alert();

COMMIT;

-- What was already waiting.
SELECT queue.enqueue('messages.send', p_run_at => due) FROM (
  SELECT not_before AS due FROM notifications WHERE status = 'PENDING'
  UNION
  SELECT fallback_due_at FROM notifications
  WHERE fallback_due_at IS NOT NULL AND fallback_sent_at IS NULL AND delivered_at IS NULL
) AS waiting;
SELECT queue.enqueue('zones.alert', p_run_at => due) FROM (
  SELECT DISTINCT coalesce(due_at, now()) AS due FROM zone_alerts WHERE handled_at IS NULL
  UNION
  SELECT now() FROM zone_fanouts
) AS waiting;
