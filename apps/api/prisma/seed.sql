-- Invented data for local development. Never load it into a database with real data.
--
-- Marta has lost Toby in Triana. Javi saw a loose dog from his bike and Lucía took
-- one home and to the vet. Marta has not decided about Lucía's sighting yet, so
-- accepting it is the next thing to try. Pedro watches the neighbourhood.
--
-- Loading it again adds nothing. The contact bytes are placeholders that nothing can
-- decrypt: there is no encryption key in the repository.

-- People
INSERT INTO users (id, email, email_verified_at) VALUES
  ('5eed0000-0000-4000-8000-000000000001', 'marta@example.test', now()),
  ('5eed0000-0000-4000-8000-000000000002', 'pedro@example.test', now())
ON CONFLICT DO NOTHING;

INSERT INTO alert_zones (id, user_id, slot, name, lat, lng, radius_meters) VALUES
  ('5eed0000-0000-4000-8000-000000000011', '5eed0000-0000-4000-8000-000000000002', 1, 'Triana',
   37.3840, -6.0040, 2000)
ON CONFLICT DO NOTHING;

-- Toby and the report of his loss
INSERT INTO animals (id, species, name, breed_key, size, sex, colors, coat_length, collar,
                     collar_color, marks, marks_note, chip_number, status, updated_at) VALUES
  ('5eed0000-0000-4000-8000-000000000021', 'DOG', 'Toby', 'mixed', 'MEDIUM', 'MALE',
   '{BROWN,WHITE}', 'SHORT', 'YES', 'RED', '{LIMPS}', 'Cojea de la pata trasera izquierda.',
   '941000000000001', 'LOST', now())
ON CONFLICT DO NOTHING;

INSERT INTO animal_owners (animal_id, user_id) VALUES
  ('5eed0000-0000-4000-8000-000000000021', '5eed0000-0000-4000-8000-000000000001')
ON CONFLICT DO NOTHING;

INSERT INTO lost_reports (id, animal_id, owner_user_id, status, species, name, breed_key, size, sex,
                          colors, coat_length, collar, collar_color, marks, marks_note, chip_number,
                          lost_at, published_at, exact_lat, exact_lng, public_lat, public_lng,
                          location_source, area_label, updated_at) VALUES
  ('5eed0000-0000-4000-8000-000000000031', '5eed0000-0000-4000-8000-000000000021',
   '5eed0000-0000-4000-8000-000000000001', 'OPEN', 'DOG', 'Toby', 'mixed', 'MEDIUM', 'MALE',
   '{BROWN,WHITE}', 'SHORT', 'YES', 'RED', '{LIMPS}', 'Cojea de la pata trasera izquierda.',
   '941000000000001', now() - interval '2 days', now() - interval '47 hours',
   37.3836, -6.0021, 37.38656955597359, -6.0002252701195475, 'ADDRESS', 'Triana', now())
ON CONFLICT DO NOTHING;

INSERT INTO short_codes (code, animal_id) VALUES
  ('3QW7K', '5eed0000-0000-4000-8000-000000000021')
ON CONFLICT DO NOTHING;
INSERT INTO short_codes (code, lost_report_id) VALUES
  ('7K2QX', '5eed0000-0000-4000-8000-000000000031')
ON CONFLICT DO NOTHING;

-- Sightings: two older ones of other dogs, Javi's and Lucía's
INSERT INTO sightings (id, in_custody, current_location, species, occurred_at, published_at,
                       expiry_anchor_at, exact_lat, exact_lng, public_lat, public_lng,
                       location_source, area_label, colors, size, collar, collar_color, comment,
                       chip_number, updated_at) VALUES
  ('5eed0000-0000-4000-8000-000000000041', false, NULL, 'DOG',
   now() - interval '50 hours', now() - interval '49 hours', now() - interval '49 hours',
   37.3790, -5.9985, 37.3799645535186, -5.995137308873327, 'DEVICE', 'Los Remedios',
   '{BROWN}', 'MEDIUM', NULL, NULL, 'Perro marrón suelto junto al parque.', NULL, now()),
  ('5eed0000-0000-4000-8000-000000000042', false, NULL, 'DOG',
   now() - interval '49 hours', now() - interval '48 hours', now() - interval '48 hours',
   37.3755, -6.0010, 37.373160828569496, -5.99979173282415, 'DEVICE', 'Los Remedios',
   '{WHITE}', 'SMALL', 'NO', NULL, NULL, NULL, now()),
  ('5eed0000-0000-4000-8000-000000000043', false, NULL, 'DOG',
   now() - interval '46 hours', now() - interval '46 hours', now() - interval '46 hours',
   37.3834, -5.9862, 37.380162676255914, -5.985394923773709, 'DEVICE', 'Puente de San Telmo',
   '{}', NULL, NULL, NULL, 'Llevaba un collar rojo.', NULL, now()),
  ('5eed0000-0000-4000-8000-000000000044', true, 'VET', 'DOG',
   now() - interval '3 hours', now() - interval '2 hours', now() - interval '2 hours',
   37.3849, -6.0040, 37.38656955597359, -6.0002252701195475, 'ADDRESS', 'Triana',
   '{BROWN,WHITE}', 'MEDIUM', 'YES', 'RED', 'Estaba en mi portal. En el veterinario han leído el chip.',
   '941000000000001', now())
ON CONFLICT DO NOTHING;

-- Both left a way to reach them
INSERT INTO sighting_contacts (sighting_id, email_ciphertext, email_digest, key_version) VALUES
  ('5eed0000-0000-4000-8000-000000000043', '\x00', 'seed-javi', 1),
  ('5eed0000-0000-4000-8000-000000000044', '\x00', 'seed-lucia', 1)
ON CONFLICT DO NOTHING;

-- Marta's decisions so far. Lucía's sighting is still pending.
INSERT INTO matches (id, sighting_id, lost_report_id, origin, status, score, points_in_play,
                     endorsed_by_sighter_at, updated_at) VALUES
  ('5eed0000-0000-4000-8000-000000000051', '5eed0000-0000-4000-8000-000000000041',
   '5eed0000-0000-4000-8000-000000000031', 'SUGGESTED', 'UNSURE', 78, 45, NULL, now()),
  ('5eed0000-0000-4000-8000-000000000052', '5eed0000-0000-4000-8000-000000000042',
   '5eed0000-0000-4000-8000-000000000031', 'SUGGESTED', 'REJECTED', 44, 60, NULL, now()),
  ('5eed0000-0000-4000-8000-000000000053', '5eed0000-0000-4000-8000-000000000043',
   '5eed0000-0000-4000-8000-000000000031', 'PROPOSED_BY_SIGHTER', 'UNSURE', 45, 0,
   now() - interval '46 hours', now()),
  ('5eed0000-0000-4000-8000-000000000054', '5eed0000-0000-4000-8000-000000000044',
   '5eed0000-0000-4000-8000-000000000031', 'PROPOSED_BY_SIGHTER', 'PENDING', 100, 60,
   now() - interval '2 hours', now())
ON CONFLICT DO NOTHING;

INSERT INTO match_decisions (id, match_id, from_status, to_status, actor_kind, actor_user_id) VALUES
  ('5eed0000-0000-4000-8000-000000000061', '5eed0000-0000-4000-8000-000000000051',
   'PENDING', 'UNSURE', 'OWNER', '5eed0000-0000-4000-8000-000000000001'),
  ('5eed0000-0000-4000-8000-000000000062', '5eed0000-0000-4000-8000-000000000052',
   'PENDING', 'REJECTED', 'OWNER', '5eed0000-0000-4000-8000-000000000001'),
  ('5eed0000-0000-4000-8000-000000000063', '5eed0000-0000-4000-8000-000000000053',
   'PENDING', 'UNSURE', 'OWNER', '5eed0000-0000-4000-8000-000000000001')
ON CONFLICT DO NOTHING;
