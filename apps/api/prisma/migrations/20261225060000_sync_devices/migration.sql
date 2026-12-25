ALTER TABLE "device_sessions" ADD COLUMN "push_registered_at" TIMESTAMPTZ(3);

-- When what a person can be pushed to changes, a job tells the notification service, if
-- there is one. It names the person: the addresses of the devices are read when it runs.
CREATE FUNCTION sync_devices() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM queue.enqueue('devices.sync', jsonb_build_object('userId', OLD.user_id), p_max_attempts => 3000);
  RETURN NULL;
END $$;

CREATE TRIGGER trg_device_sessions_sync AFTER UPDATE ON device_sessions
  FOR EACH ROW WHEN ((OLD.push_channel <> 'NONE' OR NEW.push_channel <> 'NONE')
    AND (OLD.push_credential IS DISTINCT FROM NEW.push_credential
      OR OLD.push_registered_at IS DISTINCT FROM NEW.push_registered_at
      OR OLD.status <> NEW.status
      OR OLD.revoked_at IS DISTINCT FROM NEW.revoked_at))
  EXECUTE FUNCTION sync_devices();
CREATE TRIGGER trg_device_sessions_sync_deleted AFTER DELETE ON device_sessions
  FOR EACH ROW WHEN (OLD.push_channel <> 'NONE') EXECUTE FUNCTION sync_devices();
