import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Proof that the database refuses what it must and lets the legitimate flows
// through. Everything runs on one connection inside one transaction that is rolled
// back, with the privileges of the role the API uses. Cases build on each other,
// so they run in the order written.

const sql = String.raw;
// A database of its own: the fixtures expect it empty, and truncating locks tables.
const client = new pg.Client({ connectionString: process.env.CONSTRAINTS_DATABASE_URL });
const provoked = new Set<string>();

beforeAll(async () => {
  await client.connect();
  await client.query('BEGIN');
  await client.query('SET ROLE huellas_app');
  // Short identifiers: pg_temp.id(1) is 00000000-0000-0000-0000-000000000001.
  await client.query(sql`
    CREATE FUNCTION pg_temp.id(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
      SELECT ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
    $$`);
  await client.query(sql`INSERT INTO users (id, email, is_admin) VALUES
  (pg_temp.id(1), 'owner.a@example.test', false),
  (pg_temp.id(2), 'owner.b@example.test', false),
  (pg_temp.id(3), 'finder@example.test', false),
  (pg_temp.id(4), 'admin@example.test', true),
  (pg_temp.id(5), 'member@example.test', false);

INSERT INTO animals (id, species, name, status, chip_number, updated_at) VALUES
  (pg_temp.id(11), 'DOG', 'Toby', 'LOST', '941000000000001', now()),
  (pg_temp.id(12), 'DOG', 'Nala', 'LOST', NULL, now()),
  (pg_temp.id(13), 'CAT', 'Misu', 'LOST', NULL, now()),
  (pg_temp.id(14), 'DOG', 'Draft', 'AT_HOME', NULL, now()),
  (pg_temp.id(15), 'DOG', 'Own', 'LOST', NULL, now());

INSERT INTO lost_reports (id, animal_id, owner_user_id, status, species, lost_at, published_at,
                          exact_lat, exact_lng, public_lat, public_lng, updated_at) VALUES
  (pg_temp.id(21), pg_temp.id(11), pg_temp.id(1), 'OPEN', 'DOG', now() - interval '1 day', now(),
   37.3850, -6.0030, 37.3860, -6.0040, now()),
  (pg_temp.id(22), pg_temp.id(12), pg_temp.id(2), 'OPEN', 'DOG', now() - interval '2 day', now(),
   37.3800, -6.0000, 37.3810, -6.0010, now()),
  (pg_temp.id(23), pg_temp.id(13), pg_temp.id(2), 'OPEN', 'CAT', now() - interval '2 day', now(),
   37.3800, -6.0000, 37.3810, -6.0010, now()),
  (pg_temp.id(24), pg_temp.id(14), pg_temp.id(1), 'DRAFT', 'DOG', NULL, NULL, NULL, NULL, NULL, NULL, now()),
  (pg_temp.id(25), pg_temp.id(15), pg_temp.id(3), 'OPEN', 'DOG', now() - interval '1 day', now(),
   37.3850, -6.0030, 37.3860, -6.0040, now());

-- shelter 31 verified, shelter 32 pending
INSERT INTO shelters (id, name, kind, address, lat, lng, public_email, updated_at) VALUES
  (pg_temp.id(31), 'Refugio Prueba', 'RESCUE', 'Calle Falsa 1', 37.39, -6.00, 'hola@refugio.example.test', now()),
  (pg_temp.id(32), 'Refugio Sin Verificar', 'RESCUE', 'Calle Falsa 2', 37.39, -6.00, 'x@refugio.example.test', now());
INSERT INTO verification_requests (id, requester_user_id, shelter_id, status, organisation_name,
                                   organisation_kind, address, lat, lng, contact_email) VALUES
  (pg_temp.id(33), pg_temp.id(5), pg_temp.id(31), 'APPROVED', 'Refugio Prueba', 'RESCUE', 'Calle Falsa 1',
   37.39, -6.00, 'member@example.test');

-- sighting 41: finder, in custody, with contact; 42: anonymous, only seen; 43: cat
INSERT INTO sightings (id, author_user_id, in_custody, current_location, species, occurred_at,
                       exact_lat, exact_lng, public_lat, public_lng, updated_at) VALUES
  (pg_temp.id(41), pg_temp.id(3), true, 'HOME', 'DOG', now() - interval '1 hour',
   37.3851, -6.0031, 37.3861, -6.0041, now()),
  (pg_temp.id(42), NULL, false, NULL, 'DOG', now() - interval '1 hour',
   37.3851, -6.0031, 37.3861, -6.0041, now()),
  (pg_temp.id(43), NULL, false, NULL, 'CAT', now() - interval '1 hour',
   37.3851, -6.0031, 37.3861, -6.0041, now());
INSERT INTO sighting_contacts (sighting_id, phone_ciphertext, key_version) VALUES (pg_temp.id(41), '\x01', 1);
SET CONSTRAINTS ALL IMMEDIATE;
SET CONSTRAINTS ALL DEFERRED;`);
});

afterAll(async () => {
  await client.query('ROLLBACK');
  await client.end();
});

function setup(statements: string): void {
  beforeAll(async () => {
    await client.query(statements);
  });
}

/** Runs the statements, then whatever deferred triggers were waiting for COMMIT. */
async function run(statements: string): Promise<void> {
  await client.query(statements);
  await client.query('SET CONSTRAINTS ALL IMMEDIATE');
}

/** `expected` names the constraint that must fire; any other error fails. */
function rejects(
  label: string,
  expected: string | { code: string; column: string },
  statements: string,
): void {
  if (typeof expected === 'string') {
    provoked.add(expected);
  }
  it(`rejects ${label}`, async () => {
    await client.query('SAVEPOINT attempt');
    try {
      await expect(run(statements)).rejects.toMatchObject(
        typeof expected === 'string' ? { constraint: expected } : expected,
      );
    } finally {
      await client.query('ROLLBACK TO SAVEPOINT attempt');
      await client.query('RELEASE SAVEPOINT attempt');
      await client.query('SET CONSTRAINTS ALL DEFERRED');
    }
  });
}

/** What it writes stays for the cases that follow. */
function accepts(label: string, statements: string): void {
  it(`accepts ${label}`, async () => {
    await client.query('SAVEPOINT attempt');
    try {
      await run(statements);
      await client.query('RELEASE SAVEPOINT attempt');
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT attempt');
      throw error;
    } finally {
      await client.query('SET CONSTRAINTS ALL DEFERRED');
    }
  });
}

describe('PostGIS columns', () => {
  accepts(
    'geo columns filled from lat/lng',
    sql`DO $d$ BEGIN
  ASSERT (SELECT ST_Distance(exact_geo, public_geo) BETWEEN 100 AND 200 FROM lost_reports
          WHERE id = '00000000-0000-0000-0000-000000000021');
  ASSERT (SELECT geo IS NOT NULL FROM shelters WHERE id = '00000000-0000-0000-0000-000000000031');
END $d$`,
  );
});

describe('users', () => {
  rejects(
    'email with capitals',
    'ck_users_email_lowercase',
    sql`INSERT INTO users (id, email) VALUES (pg_temp.id(101), 'Upper@example.test')`,
  );
  rejects(
    'duplicate email',
    'users_email_key',
    sql`INSERT INTO users (id, email) VALUES (pg_temp.id(102), 'owner.a@example.test')`,
  );
  accepts(
    'two users without email',
    sql`INSERT INTO users (id) VALUES (pg_temp.id(103)), (pg_temp.id(104))`,
  );
  rejects(
    'deleted user keeping email',
    'ck_users_deleted_is_blank',
    sql`UPDATE users SET status = 'DELETED', deleted_at = now() WHERE id = pg_temp.id(2)`,
  );
  rejects(
    'half quiet hours',
    'ck_users_quiet_hours',
    sql`UPDATE users SET quiet_hours_start_minute = 1380 WHERE id = pg_temp.id(1)`,
  );
  rejects(
    'zone alert cap above ten',
    'ck_users_zone_alert_cap',
    sql`UPDATE users SET zone_alert_daily_cap = 11 WHERE id = pg_temp.id(1)`,
  );
  rejects(
    'second administrator',
    'uq_users_single_admin',
    sql`UPDATE users SET is_admin = true WHERE id = pg_temp.id(1)`,
  );
});

describe('animals', () => {
  rejects(
    'four colours',
    'ck_animals_max_colors',
    sql`UPDATE animals SET colors = '{BLACK,WHITE,GREY,TAN}' WHERE id = pg_temp.id(11)`,
  );
  rejects(
    'null colour list',
    { code: '23502', column: 'colors' },
    sql`UPDATE animals SET colors = NULL WHERE id = pg_temp.id(11)`,
  );
  rejects(
    'collar colour without collar',
    'ck_animals_collar_color',
    sql`UPDATE animals SET collar_color = 'BLACK' WHERE id = pg_temp.id(11)`,
  );
  rejects(
    'chip shorter than nine',
    'ck_animals_chip_format',
    sql`UPDATE animals SET chip_number = '1234' WHERE id = pg_temp.id(11)`,
  );
  rejects(
    'shelter state without shelter',
    'ck_animals_shelter_state',
    sql`UPDATE animals SET status = 'ADOPTED' WHERE id = pg_temp.id(14)`,
  );
  rejects(
    'lost animal held by shelter',
    'ck_animals_shelter_state',
    sql`UPDATE animals SET shelter_id = pg_temp.id(31) WHERE id = pg_temp.id(11)`,
  );
  rejects(
    'offering a listing that was taken down',
    'ck_animals_withdrawn_not_offered',
    sql`UPDATE animals SET status = 'ADOPTION_AVAILABLE', shelter_id = pg_temp.id(31),
withdrawn_at = now() WHERE id = pg_temp.id(14)`,
  );
  rejects(
    'anonymised animal keeping name',
    'ck_animals_anonymized',
    sql`UPDATE animals SET anonymized_at = now() WHERE id = pg_temp.id(14)`,
  );
  rejects(
    'editing an anonymised animal',
    'trg_animals_anonymized_inert',
    sql`WITH a AS (INSERT INTO animals (id, species, anonymized_at, updated_at)
           VALUES (pg_temp.id(110), 'DOG', now(), now()) RETURNING id) SELECT 1 FROM a;
UPDATE animals SET size = 'SMALL' WHERE id = pg_temp.id(110)`,
  );
  rejects(
    'owner on anonymised animal',
    'trg_owners_not_on_anonymized',
    sql`INSERT INTO animals (id, species, anonymized_at, updated_at) VALUES (pg_temp.id(111), 'DOG', now(), now());
INSERT INTO animal_owners (animal_id, user_id) VALUES (pg_temp.id(111), pg_temp.id(1))`,
  );
  rejects(
    'reclaimed animal leaving the state',
    'trg_animals_reclaimed_is_final',
    sql`INSERT INTO animals (id, species, status, shelter_id, updated_at)
  VALUES (pg_temp.id(112), 'DOG', 'RECLAIMED', pg_temp.id(31), now());
UPDATE animals SET status = 'AT_HOME', shelter_id = NULL WHERE id = pg_temp.id(112)`,
  );
  accepts(
    'a reclaimed animal going back to its shelter',
    sql`INSERT INTO animals (id, species, status, shelter_id, updated_at)
  VALUES (pg_temp.id(113), 'DOG', 'RECLAIMED', pg_temp.id(31), now());
UPDATE animals SET status = 'ADOPTION_AVAILABLE' WHERE id = pg_temp.id(113)`,
  );
  rejects(
    'hard delete of an animal with reports',
    'lost_reports_animal_id_fkey',
    sql`DELETE FROM animals WHERE id = pg_temp.id(11)`,
  );
});

describe('lost reports', () => {
  rejects(
    'second open report for an animal',
    'uq_reports_one_open_per_animal',
    sql`INSERT INTO lost_reports (id, animal_id, owner_user_id, status, species, lost_at, published_at,
  exact_lat, exact_lng, public_lat, public_lng, updated_at)
VALUES (pg_temp.id(120), pg_temp.id(11), pg_temp.id(1), 'OPEN', 'DOG', now(), now(),
  37.3850, -6.0030, 37.3860, -6.0040, now())`,
  );
  accepts(
    'a draft next to the open report',
    sql`INSERT INTO lost_reports (id, animal_id, owner_user_id, species, updated_at)
VALUES (pg_temp.id(121), pg_temp.id(11), pg_temp.id(1), 'DOG', now())`,
  );
  rejects(
    'open without time of loss',
    'ck_reports_published_complete',
    sql`UPDATE lost_reports SET status = 'OPEN', published_at = now(), exact_lat = 37.1, exact_lng = -6,
public_lat = 37.1, public_lng = -6 WHERE id = pg_temp.id(24)`,
  );
  rejects(
    'open without location',
    'ck_reports_location_present',
    sql`UPDATE lost_reports SET status = 'OPEN', published_at = now(), lost_at = now()
WHERE id = pg_temp.id(24)`,
  );
  rejects(
    'exact point without public point',
    'ck_reports_location_pairs',
    sql`UPDATE lost_reports SET exact_lat = 37.1, exact_lng = -6 WHERE id = pg_temp.id(24)`,
  );
  rejects(
    'public zone not covering the point',
    'ck_reports_public_zone_contains_point',
    sql`UPDATE lost_reports SET exact_lat = 37.40, exact_lng = -6.00, public_lat = 37.41, public_lng = -6.00
WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'public point moved alone',
    'trg_public_point_frozen',
    sql`UPDATE lost_reports SET public_lat = 37.3855 WHERE id = pg_temp.id(21)`,
  );
  accepts(
    'both points moved together',
    sql`UPDATE lost_reports SET exact_lat = 37.3840, public_lat = 37.3850 WHERE id = pg_temp.id(22)`,
  );
  rejects(
    'lost after it was published',
    'ck_reports_lost_before_published',
    sql`UPDATE lost_reports SET lost_at = now() + interval '1 hour' WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'closed without reason',
    'ck_reports_close_fields',
    sql`UPDATE lost_reports SET status = 'CLOSED', closed_at = now() WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'open without owner',
    'ck_reports_live_has_owner',
    sql`UPDATE lost_reports SET owner_user_id = NULL WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'phone without key version',
    'ck_reports_phone_key',
    sql`UPDATE lost_reports SET owner_phone_ciphertext = '\x01' WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'a report that was taken down and is still open',
    'ck_reports_withdrawn_not_open',
    sql`UPDATE lost_reports SET withdrawn_at = now() WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'third reminder',
    'ck_reports_reminders',
    sql`UPDATE lost_reports SET reminder_count = 3 WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'anonymised report keeping exact point',
    'ck_reports_anonymized',
    sql`UPDATE lost_reports SET status = 'CLOSED', closed_at = now(), close_reason = 'OTHER',
owner_user_id = NULL, anonymized_at = now() WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'open without the exact point, which the search starts from',
    'ck_reports_location_present',
    sql`UPDATE lost_reports SET exact_lat = NULL, exact_lng = NULL WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'reopening a closed report',
    'trg_reports_transition',
    sql`UPDATE lost_reports SET status = 'CLOSED', closed_at = now(), close_reason = 'FOUND' WHERE id = pg_temp.id(21);
UPDATE lost_reports SET status = 'OPEN', closed_at = NULL, close_reason = NULL WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'draft straight to closed',
    'trg_reports_transition',
    sql`UPDATE lost_reports SET status = 'CLOSED', closed_at = now(), close_reason = 'OTHER',
  published_at = now(), lost_at = now(), exact_lat = 37, exact_lng = -6, public_lat = 37, public_lng = -6
WHERE id = pg_temp.id(24)`,
  );
});

describe('a report that is over', () => {
  accepts(
    'without its exact point once closed',
    sql`INSERT INTO lost_reports (id, animal_id, owner_user_id, status, species, lost_at, published_at,
  public_lat, public_lng, closed_at, close_reason, updated_at)
VALUES (pg_temp.id(26), pg_temp.id(11), pg_temp.id(1), 'CLOSED', 'DOG', now() - interval '1 day', now(),
  37.386, -6.004, now(), 'OTHER', now())`,
  );
  accepts(
    'without its exact point once it can no longer be reopened',
    sql`INSERT INTO lost_reports (id, animal_id, owner_user_id, status, species, lost_at, published_at,
  public_lat, public_lng, archived_at, updated_at)
VALUES (pg_temp.id(27), pg_temp.id(11), pg_temp.id(1), 'ARCHIVED', 'DOG', now() - interval '1 day', now(),
  37.386, -6.004, now(), now())`,
  );
  rejects(
    'without even its published zone',
    'ck_reports_location_present',
    sql`INSERT INTO lost_reports (id, animal_id, owner_user_id, status, species, lost_at, published_at,
  closed_at, close_reason, updated_at)
VALUES (pg_temp.id(28), pg_temp.id(11), pg_temp.id(1), 'CLOSED', 'DOG', now() - interval '1 day', now(),
  now(), 'OTHER', now())`,
  );
});

describe('sightings and contact', () => {
  rejects(
    'has the animal but no location of it',
    'ck_sightings_current_location',
    sql`UPDATE sightings SET current_location = NULL WHERE id = pg_temp.id(41)`,
  );
  rejects(
    'has the animal and no contact',
    'trg_custody_requires_contact',
    sql`INSERT INTO sightings (id, in_custody, current_location, species, occurred_at,
  exact_lat, exact_lng, public_lat, public_lng, updated_at)
VALUES (pg_temp.id(140), true, 'VET', 'DOG', now(), 37, -6, 37, -6, now())`,
  );
  rejects(
    'contact deleted while the sighting is live',
    'trg_custody_requires_contact',
    sql`DELETE FROM sighting_contacts WHERE sighting_id = pg_temp.id(41)`,
  );
  rejects(
    'empty contact',
    'ck_contacts_phone_or_email',
    sql`INSERT INTO sighting_contacts (sighting_id, key_version) VALUES (pg_temp.id(42), 1)`,
  );
  rejects(
    'encrypted email without blind index',
    'ck_contacts_email_digest',
    sql`INSERT INTO sighting_contacts (sighting_id, email_ciphertext, key_version)
VALUES (pg_temp.id(42), '\x01', 1)`,
  );
  rejects(
    'second live magic link',
    'uq_magic_links_one_live',
    sql`INSERT INTO magic_links (id, sighting_id) VALUES (pg_temp.id(141), pg_temp.id(42)), (pg_temp.id(142), pg_temp.id(42))`,
  );
  rejects(
    'sighting before its publication by a day',
    'ck_sightings_occurred_before_published',
    sql`UPDATE sightings SET occurred_at = now() + interval '1 day' WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'no marks seen and marks listed',
    'ck_sightings_no_marks_seen',
    sql`UPDATE sightings SET no_marks_seen = true, marks = '{LIMPS}' WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'withdrawn without previous status',
    'ck_sightings_withdrawn',
    sql`UPDATE sightings SET status = 'WITHDRAWN' WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'restored to a different status',
    'trg_sightings_restore_previous',
    sql`UPDATE sightings SET status = 'WITHDRAWN', status_before_withdrawal = 'ACTIVE' WHERE id = pg_temp.id(42);
UPDATE sightings SET status = 'CONFIRMED', status_before_withdrawal = NULL WHERE id = pg_temp.id(42)`,
  );
  accepts(
    'reopening a sighting that a report had closed',
    sql`UPDATE sightings SET status = 'CLOSED', closed_at = now(), close_cause = 'REPORT_CLOSED' WHERE id = pg_temp.id(43);
UPDATE sightings SET status = 'ACTIVE', closed_at = NULL, close_cause = NULL WHERE id = pg_temp.id(43)`,
  );
  rejects(
    'reviving a closed sighting',
    'trg_sightings_transition',
    sql`UPDATE sightings SET status = 'CLOSED', closed_at = now(), close_cause = 'AUTHOR' WHERE id = pg_temp.id(42);
UPDATE sightings SET status = 'ACTIVE', closed_at = NULL, close_cause = NULL WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'anonymised sighting keeping comment',
    'ck_sightings_anonymized',
    sql`UPDATE sightings SET anonymized_at = now(), comment = 'x' WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'unverified shelter publishing',
    'trg_shelter_not_verified',
    sql`INSERT INTO sightings (id, shelter_id, in_custody, current_location, species, occurred_at,
  exact_lat, exact_lng, public_lat, public_lng, updated_at)
VALUES (pg_temp.id(143), pg_temp.id(32), true, 'SHELTER', 'DOG', now(), 37, -6, 37, -6, now())`,
  );
  accepts(
    'verified shelter publishes without contact',
    sql`INSERT INTO sightings (id, shelter_id, in_custody, current_location, species, occurred_at,
  exact_lat, exact_lng, public_lat, public_lng, updated_at)
VALUES (pg_temp.id(44), pg_temp.id(31), true, 'SHELTER', 'DOG', now(), 37.39, -6, 37.39, -6, now())`,
  );
});

describe('matches', () => {
  rejects(
    'cat sighting on a dog report',
    'trg_matches_same_species',
    sql`INSERT INTO matches (id, sighting_id, lost_report_id, origin, updated_at)
VALUES (pg_temp.id(150), pg_temp.id(43), pg_temp.id(21), 'PROPOSED_BY_OWNER', now())`,
  );
  rejects(
    'own sighting with own report',
    'trg_matches_not_own',
    sql`INSERT INTO matches (id, sighting_id, lost_report_id, origin, updated_at)
VALUES (pg_temp.id(151), pg_temp.id(41), pg_temp.id(25), 'PROPOSED_BY_SIGHTER', now())`,
  );
  rejects(
    'accept on a draft report',
    'trg_matches_accept_open_report',
    sql`INSERT INTO matches (id, sighting_id, lost_report_id, origin, status, updated_at)
VALUES (pg_temp.id(152), pg_temp.id(42), pg_temp.id(24), 'SUGGESTED', 'ACCEPTED', now())`,
  );
});

describe('claims of what a shelter holds', () => {
  accepts(
    'a claim that waits for its shelter',
    sql`INSERT INTO matches (id, sighting_id, lost_report_id, origin, status, holds_sighting, updated_at)
VALUES (pg_temp.id(159), pg_temp.id(44), pg_temp.id(22), 'PROPOSED_BY_OWNER', 'ACCEPTED', false, now());
INSERT INTO shelter_claims (match_id) VALUES (pg_temp.id(159))`,
  );
  rejects(
    'confirmed without the answer of its shelter',
    'trg_matches_confirmed_by_shelter',
    sql`UPDATE matches SET holds_sighting = true WHERE id = pg_temp.id(159)`,
  );
  rejects(
    'answered without a date',
    'ck_shelter_claims_answered',
    sql`UPDATE shelter_claims SET status = 'ACCEPTED' WHERE match_id = pg_temp.id(159)`,
  );
  accepts(
    'confirmed once its shelter says yes',
    sql`UPDATE shelter_claims SET status = 'ACCEPTED', resolved_at = now() WHERE match_id = pg_temp.id(159);
UPDATE matches SET holds_sighting = true WHERE id = pg_temp.id(159)`,
  );
});

describe('a sighting a shelter closed', () => {
  setup(sql`INSERT INTO sightings (id, shelter_id, in_custody, current_location, species, occurred_at,
  exact_lat, exact_lng, public_lat, public_lng, updated_at)
VALUES (pg_temp.id(145), pg_temp.id(31), true, 'SHELTER', 'DOG', now(), 37.39, -6, 37.39, -6, now());
UPDATE sightings SET status = 'CLOSED', closed_at = now(), close_cause = 'AUTHOR'
WHERE id = pg_temp.id(145)`);
  rejects(
    'reopened while the shelter keeps it',
    'trg_sightings_transition',
    sql`UPDATE sightings SET status = 'ACTIVE', closed_at = NULL, close_cause = NULL WHERE id = pg_temp.id(145)`,
  );
  accepts(
    'reopened by taking it back from the shelter',
    sql`UPDATE sightings SET status = 'ACTIVE', closed_at = NULL, close_cause = NULL, shelter_id = NULL,
  in_custody = false, current_location = NULL WHERE id = pg_temp.id(145)`,
  );
});

describe('a sighting a shelter closed after saying yes', () => {
  setup(sql`INSERT INTO sightings (id, shelter_id, in_custody, current_location, species, occurred_at,
  exact_lat, exact_lng, public_lat, public_lng, updated_at)
VALUES (pg_temp.id(147), pg_temp.id(31), true, 'SHELTER', 'DOG', now(), 37.39, -6, 37.39, -6, now());
INSERT INTO matches (id, sighting_id, lost_report_id, origin, status, holds_sighting, updated_at)
VALUES (pg_temp.id(148), pg_temp.id(147), pg_temp.id(22), 'PROPOSED_BY_OWNER', 'ACCEPTED', false, now());
INSERT INTO shelter_claims (match_id, status, resolved_at) VALUES (pg_temp.id(148), 'REJECTED', now());
UPDATE sightings SET status = 'CLOSED', closed_at = now(), close_cause = 'AUTHOR'
WHERE id = pg_temp.id(147)`);
  rejects(
    'reopened when the answer was a no',
    'trg_sightings_transition',
    sql`UPDATE sightings SET status = 'ACTIVE', closed_at = NULL, close_cause = NULL WHERE id = pg_temp.id(147)`,
  );
  accepts(
    'reopened while its yes still stands',
    sql`UPDATE shelter_claims SET status = 'ACCEPTED' WHERE match_id = pg_temp.id(148);
UPDATE sightings SET status = 'ACTIVE', closed_at = NULL, close_cause = NULL WHERE id = pg_temp.id(147)`,
  );
});

describe('changes of a verified shelter', () => {
  const change = (id: number, status: string, resolved: string, reason = 'NULL') => sql`
INSERT INTO shelter_changes (id, shelter_id, status, name, kind, public_email, previous_name,
  previous_kind, previous_public_email, resolved_at, rejection_reason)
VALUES (pg_temp.id(${String(id)}), pg_temp.id(31), '${status}', 'Otro', 'RESCUE', 'a@example.test',
  'Refugio Prueba', 'RESCUE', 'hola@refugio.example.test', ${resolved}, ${reason})`;

  accepts('one waiting', change(196, 'REQUESTED', 'NULL'));
  rejects('two waiting', 'uq_shelter_changes_one_pending', change(197, 'REQUESTED', 'NULL'));
  rejects(
    'answered without a date',
    'ck_shelter_changes_answered',
    change(198, 'APPROVED', 'NULL'),
  );
  rejects(
    'turned down without a reason',
    'ck_shelter_changes_reason',
    change(199, 'REJECTED', 'now()'),
  );
});

describe('with pending matches', () => {
  setup(sql`INSERT INTO matches (id, sighting_id, lost_report_id, origin, score, points_in_play, updated_at) VALUES
(pg_temp.id(51), pg_temp.id(41), pg_temp.id(21), 'SUGGESTED', 90, 90, now()),
(pg_temp.id(52), pg_temp.id(41), pg_temp.id(22), 'SUGGESTED', 55, 45, now()),
(pg_temp.id(53), pg_temp.id(42), pg_temp.id(21), 'PROPOSED_BY_SIGHTER', 45, 0, now());`);
  rejects(
    'same pair twice',
    'matches_sighting_id_lost_report_id_key',
    sql`INSERT INTO matches (id, sighting_id, lost_report_id, origin, updated_at)
VALUES (pg_temp.id(153), pg_temp.id(41), pg_temp.id(21), 'PROPOSED_BY_OWNER', now())`,
  );
  rejects(
    'score above 100',
    'ck_matches_score',
    sql`UPDATE matches SET score = 101 WHERE id = pg_temp.id(51)`,
  );
  rejects(
    'blocked without remembering',
    'ck_matches_blocked',
    sql`UPDATE matches SET status = 'BLOCKED' WHERE id = pg_temp.id(51)`,
  );
  rejects(
    'a sighting left as it was by a match that was not accepted',
    'ck_matches_holds_sighting',
    sql`UPDATE matches SET holds_sighting = false WHERE id = pg_temp.id(51)`,
  );
  rejects(
    'reveal before accepting',
    'trg_reveals_requires_accepted_match',
    sql`INSERT INTO contact_reveals (id, sighting_id, match_id, lost_report_id, viewer, revealed_by_user_id,
  counts_toward_quota, quota_day, quota_slot)
VALUES (pg_temp.id(154), pg_temp.id(41), pg_temp.id(51), pg_temp.id(21), 'OWNER', pg_temp.id(1),
  true, current_date, 1)`,
  );
});

describe('once a match is accepted', () => {
  setup(sql`UPDATE matches SET status = 'ACCEPTED' WHERE id = pg_temp.id(51);
UPDATE matches SET status = 'BLOCKED', status_before_block = 'PENDING' WHERE id = pg_temp.id(52);
UPDATE sightings SET status = 'CONFIRMED' WHERE id = pg_temp.id(41);`);
  rejects(
    'second accept on the same sighting',
    'uq_matches_one_accepted_per_sighting',
    sql`UPDATE matches SET status = 'ACCEPTED', status_before_block = NULL WHERE id = pg_temp.id(52)`,
  );
  rejects(
    'unblocking while another is accepted',
    'trg_matches_blocked_while_accepted',
    sql`UPDATE matches SET status = 'PENDING', status_before_block = NULL WHERE id = pg_temp.id(52)`,
  );
  rejects(
    'changing species after matching',
    'trg_sightings_species_frozen',
    sql`UPDATE sightings SET species = 'CAT' WHERE id = pg_temp.id(41)`,
  );
  rejects(
    'resolving match of another report',
    'trg_reports_resolving_match',
    sql`UPDATE lost_reports SET resolving_match_id = pg_temp.id(52) WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'first reveal without using the quota',
    'trg_reveals_first_takes_slot',
    sql`INSERT INTO contact_reveals (id, sighting_id, match_id, lost_report_id, viewer, revealed_by_user_id)
VALUES (pg_temp.id(155), pg_temp.id(41), pg_temp.id(51), pg_temp.id(21), 'OWNER', pg_temp.id(1))`,
  );
  rejects(
    'reveal to somebody else',
    'trg_reveals_requires_accepted_match',
    sql`INSERT INTO contact_reveals (id, sighting_id, match_id, lost_report_id, viewer, revealed_by_user_id,
  counts_toward_quota, quota_day, quota_slot)
VALUES (pg_temp.id(156), pg_temp.id(41), pg_temp.id(51), pg_temp.id(21), 'OWNER', pg_temp.id(2),
  true, current_date, 1)`,
  );
  accepts(
    'owner reveals and takes slot 1',
    sql`INSERT INTO contact_reveals (id, sighting_id, match_id, lost_report_id, viewer, revealed_by_user_id,
  counts_toward_quota, quota_day, quota_slot)
VALUES (pg_temp.id(61), pg_temp.id(41), pg_temp.id(51), pg_temp.id(21), 'OWNER', pg_temp.id(1),
  true, current_date, 1)`,
  );
  accepts(
    'reading it again is logged, no quota',
    sql`INSERT INTO contact_reveals (id, sighting_id, match_id, lost_report_id, viewer, revealed_by_user_id)
VALUES (pg_temp.id(62), pg_temp.id(41), pg_temp.id(51), pg_temp.id(21), 'OWNER', pg_temp.id(1))`,
  );
  rejects(
    'same match charged twice',
    'uq_reveals_first_per_match',
    sql`INSERT INTO contact_reveals (id, sighting_id, match_id, lost_report_id, viewer, revealed_by_user_id,
  counts_toward_quota, quota_day, quota_slot)
VALUES (pg_temp.id(157), pg_temp.id(41), pg_temp.id(51), pg_temp.id(21), 'OWNER', pg_temp.id(1),
  true, current_date, 2)`,
  );
  rejects(
    'sixth reveal of the day',
    'ck_reveals_daily_limit',
    sql`INSERT INTO contact_reveals (id, sighting_id, viewer, revealed_by_user_id, match_id, lost_report_id,
  counts_toward_quota, quota_day, quota_slot)
VALUES (pg_temp.id(158), pg_temp.id(41), 'OWNER', pg_temp.id(1), pg_temp.id(51), pg_temp.id(21),
  true, current_date, 6)`,
  );
  rejects(
    'editing a reveal',
    'trg_reveals_immutable',
    sql`UPDATE contact_reveals SET revealed_at = now() - interval '1 day' WHERE id = pg_temp.id(61)`,
  );
  rejects(
    'admin reads without reason',
    'ck_reveals_admin_reason',
    sql`INSERT INTO contact_reveals (id, sighting_id, viewer, revealed_by_user_id)
VALUES (pg_temp.id(159), pg_temp.id(41), 'ADMIN', pg_temp.id(4))`,
  );
  accepts(
    'admin reads with reason',
    sql`INSERT INTO contact_reveals (id, sighting_id, viewer, revealed_by_user_id, reason)
VALUES (pg_temp.id(63), pg_temp.id(41), 'ADMIN', pg_temp.id(4), 'complaint under review')`,
  );
  accepts(
    'taking the account off a reveal',
    sql`UPDATE contact_reveals SET revealed_by_user_id = NULL WHERE id = pg_temp.id(62)`,
  );
  accepts(
    'a question about a contact',
    sql`INSERT INTO contact_requests (id, match_id, requester_digest, expires_at)
VALUES (pg_temp.id(65), pg_temp.id(51), 'digest', now() + interval '7 days')`,
  );
  rejects(
    'a second question about the same pair',
    'contact_requests_match_id_key',
    sql`INSERT INTO contact_requests (id, match_id, requester_digest, expires_at)
VALUES (pg_temp.id(66), pg_temp.id(51), 'digest', now() + interval '7 days')`,
  );
  rejects(
    'an answer to a question still pending',
    'ck_contact_requests_answered',
    sql`UPDATE contact_requests SET answered_at = now() WHERE id = pg_temp.id(65)`,
  );
  rejects(
    'a question that ran out before it was made',
    'ck_contact_requests_expires_later',
    sql`UPDATE contact_requests SET expires_at = created_at WHERE id = pg_temp.id(65)`,
  );
  rejects(
    'two matches in the same slot',
    'uq_reveals_quota_slot',
    sql`UPDATE matches SET status = 'ACCEPTED' WHERE id = pg_temp.id(53);
UPDATE sightings SET status = 'CONFIRMED' WHERE id = pg_temp.id(42);
INSERT INTO contact_reveals (id, sighting_id, match_id, lost_report_id, viewer, revealed_by_user_id,
  counts_toward_quota, quota_day, quota_slot)
VALUES (pg_temp.id(160), pg_temp.id(42), pg_temp.id(53), pg_temp.id(21), 'OWNER', pg_temp.id(1),
  true, current_date, 1)`,
  );
});

describe('with a decision on record', () => {
  setup(sql`INSERT INTO match_decisions (id, match_id, from_status, to_status, actor_kind, actor_user_id)
VALUES (pg_temp.id(71), pg_temp.id(51), 'PENDING', 'ACCEPTED', 'OWNER', pg_temp.id(1));`);
  rejects(
    'rewriting decision history',
    'trg_decisions_append_only',
    sql`UPDATE match_decisions SET to_status = 'REJECTED' WHERE id = pg_temp.id(71)`,
  );
  accepts(
    'actor nulled on account deletion',
    sql`UPDATE match_decisions SET actor_user_id = NULL WHERE id = pg_temp.id(71)`,
  );
  rejects(
    'deciding a closed match',
    'trg_matches_closed_is_final',
    sql`UPDATE matches SET status = 'CLOSED', status_before_block = NULL WHERE id = pg_temp.id(52);
UPDATE matches SET status = 'REJECTED' WHERE id = pg_temp.id(52)`,
  );
  rejects(
    'repointing a match',
    'trg_matches_pair_immutable',
    sql`UPDATE matches SET lost_report_id = pg_temp.id(22) WHERE id = pg_temp.id(53)`,
  );
  rejects(
    'accept on a closed sighting',
    'trg_matches_accept_live_sighting',
    sql`UPDATE sightings SET status = 'CLOSED', closed_at = now(), close_cause = 'ADOPTED' WHERE id = pg_temp.id(42);
UPDATE matches SET status = 'ACCEPTED' WHERE id = pg_temp.id(53)`,
  );
});

describe('verification', () => {
  rejects(
    'second pending verification',
    'uq_verifications_one_pending',
    sql`INSERT INTO verification_requests (id, requester_user_id, organisation_name, organisation_kind,
  address, lat, lng, contact_email)
VALUES (pg_temp.id(170), pg_temp.id(1), 'A', 'RESCUE', 'x', 0, 0, 'a@example.test'),
       (pg_temp.id(171), pg_temp.id(1), 'B', 'RESCUE', 'x', 0, 0, 'a@example.test')`,
  );
  rejects(
    'rejected without reason',
    'ck_verifications_rejection_reason',
    sql`INSERT INTO verification_requests (id, requester_user_id, status, organisation_name, organisation_kind,
  address, lat, lng, contact_email)
VALUES (pg_temp.id(172), pg_temp.id(1), 'REJECTED', 'A', 'RESCUE', 'x', 0, 0, 'a@example.test')`,
  );
  rejects(
    'approved without shelter',
    'ck_verifications_approved_has_shelter',
    sql`INSERT INTO verification_requests (id, requester_user_id, status, organisation_name, organisation_kind,
  address, lat, lng, contact_email)
VALUES (pg_temp.id(173), pg_temp.id(1), 'APPROVED', 'A', 'RESCUE', 'x', 0, 0, 'a@example.test')`,
  );
  rejects(
    'revoked coming back',
    'trg_verifications_transition',
    sql`UPDATE verification_requests SET status = 'REVOKED' WHERE id = pg_temp.id(33);
UPDATE verification_requests SET status = 'APPROVED' WHERE id = pg_temp.id(33)`,
  );
});

describe('members', () => {
  setup(sql`INSERT INTO shelter_members (id, shelter_id, user_id, status, joined_at)
VALUES (pg_temp.id(81), pg_temp.id(31), pg_temp.id(5), 'ACTIVE', now());`);
  rejects(
    'member twice',
    'uq_members_one_current',
    sql`INSERT INTO shelter_members (id, shelter_id, user_id, status) VALUES (pg_temp.id(174), pg_temp.id(31), pg_temp.id(5), 'ACTIVE')`,
  );
  rejects(
    'same address invited twice',
    'uq_members_one_invite',
    sql`INSERT INTO shelter_members (id, shelter_id, invited_email)
VALUES (pg_temp.id(175), pg_temp.id(31), 'new@example.test'), (pg_temp.id(176), pg_temp.id(31), 'NEW@example.test')`,
  );
  rejects(
    'invitation without address',
    'ck_members_invited_has_email',
    sql`INSERT INTO shelter_members (id, shelter_id) VALUES (pg_temp.id(177), pg_temp.id(31))`,
  );
  rejects(
    'active without account',
    'ck_members_active_has_user',
    sql`UPDATE shelter_members SET user_id = NULL WHERE id = pg_temp.id(81)`,
  );
  rejects(
    'removed without date',
    'ck_members_removed_at',
    sql`UPDATE shelter_members SET status = 'REMOVED' WHERE id = pg_temp.id(81)`,
  );
});

describe('transfers', () => {
  rejects(
    'sighting transfer without destination',
    'ck_transfers_shape',
    sql`INSERT INTO transfers (id, kind, sighting_id) VALUES (pg_temp.id(180), 'SIGHTING', pg_temp.id(41))`,
  );
  rejects(
    'transfer to an unverified shelter',
    'trg_shelter_not_verified',
    sql`INSERT INTO transfers (id, kind, sighting_id, to_shelter_id) VALUES (pg_temp.id(181), 'SIGHTING', pg_temp.id(41), pg_temp.id(32))`,
  );
  rejects(
    'born accepted without handover note',
    'trg_transfers_start_requested',
    sql`INSERT INTO transfers (id, kind, status, sighting_id, to_shelter_id, resolved_at)
VALUES (pg_temp.id(182), 'SIGHTING', 'ACCEPTED', pg_temp.id(41), pg_temp.id(31), now())`,
  );
  rejects(
    'shelter opens it although the finder can',
    'trg_transfers_shelter_opened_only_unreachable',
    sql`INSERT INTO transfers (id, kind, status, sighting_id, to_shelter_id, handed_over_by_note, resolved_at)
VALUES (pg_temp.id(183), 'SIGHTING', 'ACCEPTED', pg_temp.id(41), pg_temp.id(31), 'a neighbour', now())`,
  );
});

describe('with a pending sighting transfer', () => {
  setup(sql`INSERT INTO transfers (id, kind, sighting_id, from_user_id, to_shelter_id)
VALUES (pg_temp.id(91), 'SIGHTING', pg_temp.id(41), pg_temp.id(3), pg_temp.id(31));`);
  rejects(
    'second pending transfer of a sighting',
    'uq_transfers_one_pending_sighting',
    sql`INSERT INTO transfers (id, kind, sighting_id, to_shelter_id) VALUES (pg_temp.id(184), 'SIGHTING', pg_temp.id(41), pg_temp.id(31))`,
  );
  rejects(
    'resolved without date',
    'ck_transfers_resolved_at',
    sql`UPDATE transfers SET status = 'REJECTED' WHERE id = pg_temp.id(91)`,
  );
  rejects(
    'resolved twice',
    'trg_transfers_resolved_is_final',
    sql`UPDATE transfers SET status = 'REJECTED', resolved_at = now() WHERE id = pg_temp.id(91);
UPDATE transfers SET status = 'ACCEPTED' WHERE id = pg_temp.id(91)`,
  );
});

describe('adoption transfers', () => {
  setup(sql`INSERT INTO animals (id, species, status, shelter_id, updated_at) VALUES
(pg_temp.id(16), 'DOG', 'ADOPTED', pg_temp.id(31), now()),
(pg_temp.id(17), 'DOG', 'ADOPTION_AVAILABLE', pg_temp.id(31), now());`);
  rejects(
    'adoption transfer without code',
    'ck_transfers_single_use_code',
    sql`INSERT INTO transfers (id, kind, animal_id, from_shelter_id) VALUES (pg_temp.id(185), 'ANIMAL', pg_temp.id(16), pg_temp.id(31))`,
  );
});

describe('with a pending adoption transfer', () => {
  setup(sql`INSERT INTO transfers (id, kind, animal_id, from_shelter_id, code_hash)
VALUES (pg_temp.id(92), 'ANIMAL', pg_temp.id(16), pg_temp.id(31), 'hash-1');`);
  rejects(
    'second pending transfer of an animal',
    'uq_transfers_one_pending_animal',
    sql`INSERT INTO transfers (id, kind, animal_id, from_shelter_id, code_hash)
VALUES (pg_temp.id(186), 'ANIMAL', pg_temp.id(16), pg_temp.id(31), 'hash-2')`,
  );
  rejects(
    'adoption transfer expiring',
    'ck_transfers_expiry_only_sighting',
    sql`UPDATE transfers SET status = 'EXPIRED', resolved_at = now(), code_hash = NULL WHERE id = pg_temp.id(92)`,
  );
  rejects(
    'accepted keeping the code usable',
    'ck_transfers_single_use_code',
    sql`UPDATE transfers SET status = 'ACCEPTED', resolved_at = now(), to_user_id = pg_temp.id(1) WHERE id = pg_temp.id(92)`,
  );
  accepts(
    'adoption accepted, code consumed',
    sql`UPDATE transfers SET status = 'ACCEPTED', resolved_at = now(), to_user_id = pg_temp.id(1), code_hash = NULL
WHERE id = pg_temp.id(92)`,
  );
});

describe('adoption interest', () => {
  rejects(
    'interest on an adopted animal',
    'trg_interests_adoptable',
    sql`INSERT INTO adoption_interests (id, animal_id, shelter_id, name, email)
VALUES (pg_temp.id(190), pg_temp.id(16), pg_temp.id(31), 'x', 'x@example.test')`,
  );
  accepts(
    'interest on an available animal',
    sql`INSERT INTO adoption_interests (id, animal_id, shelter_id, name, email)
VALUES (pg_temp.id(191), pg_temp.id(17), pg_temp.id(31), 'x', 'x@example.test')`,
  );
});

describe('zones, notifications, complaints', () => {
  rejects(
    'fourth alert zone',
    'ck_zones_max_three',
    sql`INSERT INTO alert_zones (id, user_id, slot, name, lat, lng, radius_meters)
VALUES (pg_temp.id(200), pg_temp.id(1), 4, 'x', 37, -6, 1000)`,
  );
  rejects(
    'two zones in one slot',
    'alert_zones_user_id_slot_key',
    sql`INSERT INTO alert_zones (id, user_id, slot, name, lat, lng, radius_meters)
VALUES (pg_temp.id(201), pg_temp.id(1), 1, 'a', 37, -6, 1000), (pg_temp.id(202), pg_temp.id(1), 1, 'b', 37, -6, 1000)`,
  );
  rejects(
    'radius below 500 m',
    'ck_zones_radius',
    sql`INSERT INTO alert_zones (id, user_id, slot, name, lat, lng, radius_meters)
VALUES (pg_temp.id(203), pg_temp.id(1), 1, 'x', 37, -6, 499)`,
  );
  rejects(
    'radius above 10 km',
    'ck_zones_radius',
    sql`INSERT INTO alert_zones (id, user_id, slot, name, lat, lng, radius_meters)
VALUES (pg_temp.id(204), pg_temp.id(1), 1, 'x', 37, -6, 10001)`,
  );
  rejects(
    'non critical key marked critical',
    'ck_notifications_critical',
    sql`INSERT INTO notifications (id, key, critical, channel, dedupe_key) VALUES (pg_temp.id(210), 'ZONE_NEW_REPORT', true, 'PUSH', 'a')`,
  );
  rejects(
    'critical key not marked',
    'ck_notifications_critical',
    sql`INSERT INTO notifications (id, key, critical, channel, dedupe_key) VALUES (pg_temp.id(211), 'STRONG_MATCH', false, 'PUSH', 'b')`,
  );
  rejects(
    'same message twice',
    'notifications_dedupe_key_channel_key',
    sql`INSERT INTO notifications (id, key, critical, channel, dedupe_key)
VALUES (pg_temp.id(212), 'STRONG_MATCH', true, 'PUSH', 'critical:u1:r21:s41'),
       (pg_temp.id(213), 'SIGHTING_LINKED', true, 'PUSH', 'critical:u1:r21:s41')`,
  );
  rejects(
    'two recipients',
    'ck_notifications_one_recipient',
    sql`INSERT INTO notifications (id, key, channel, dedupe_key, recipient_user_id, recipient_shelter_id)
VALUES (pg_temp.id(214), 'REPORT_REMINDER', 'PUSH', 'c', pg_temp.id(1), pg_temp.id(31))`,
  );
  rejects(
    'complaint with two targets',
    'ck_complaints_one_target',
    sql`INSERT INTO complaints (id, lost_report_id, sighting_id, reason) VALUES (pg_temp.id(220), pg_temp.id(21), pg_temp.id(41), 'SPAM')`,
  );
  rejects(
    'complaint with no target',
    'ck_complaints_one_target',
    sql`INSERT INTO complaints (id, reason) VALUES (pg_temp.id(221), 'SPAM')`,
  );
  rejects(
    'system complaint about a sighting',
    'ck_complaints_one_target',
    sql`INSERT INTO complaints (id, sighting_id, account_user_id, origin, reason, system_day)
VALUES (pg_temp.id(222), pg_temp.id(41), pg_temp.id(1), 'SYSTEM', 'DAILY_LIMIT_EXCEEDED', current_date)`,
  );
  rejects(
    'person using the system reason',
    'ck_complaints_system',
    sql`INSERT INTO complaints (id, lost_report_id, reason) VALUES (pg_temp.id(223), pg_temp.id(21), 'DAILY_LIMIT_EXCEEDED')`,
  );
  rejects(
    'two automatic complaints a day',
    'uq_complaints_system_per_day',
    sql`INSERT INTO complaints (id, account_user_id, origin, reason, system_day)
VALUES (pg_temp.id(224), pg_temp.id(1), 'SYSTEM', 'DAILY_LIMIT_EXCEEDED', current_date),
       (pg_temp.id(225), pg_temp.id(1), 'SYSTEM', 'DAILY_LIMIT_EXCEEDED', current_date)`,
  );
  rejects(
    'resolved without date',
    'ck_complaints_resolved_at',
    sql`INSERT INTO complaints (id, lost_report_id, reason, status) VALUES (pg_temp.id(226), pg_temp.id(21), 'SPAM', 'RESOLVED_DISMISSED')`,
  );
});

describe('short codes', () => {
  setup(sql`INSERT INTO short_codes (code, lost_report_id) VALUES ('7K2QX', pg_temp.id(21));`);
  rejects(
    'code with ambiguous letter',
    'ck_short_codes_alphabet',
    sql`INSERT INTO short_codes (code, animal_id) VALUES ('7K2OX', pg_temp.id(11))`,
  );
  rejects(
    'code with digit 1',
    'ck_short_codes_alphabet',
    sql`INSERT INTO short_codes (code, animal_id) VALUES ('7K21X', pg_temp.id(11))`,
  );
  rejects(
    'code with prefix',
    'ck_short_codes_alphabet',
    sql`INSERT INTO short_codes (code, animal_id) VALUES ('L-7K2Q', pg_temp.id(11))`,
  );
  rejects(
    'code for two things',
    'trg_short_codes_needs_target',
    sql`INSERT INTO short_codes (code, animal_id, lost_report_id) VALUES ('ABCDE', pg_temp.id(11), pg_temp.id(22))`,
  );
  rejects(
    'code for nothing',
    'trg_short_codes_needs_target',
    sql`INSERT INTO short_codes (code) VALUES ('ABCDF')`,
  );
  rejects(
    'duplicate code',
    'short_codes_pkey',
    sql`INSERT INTO short_codes (code, animal_id) VALUES ('7K2QX', pg_temp.id(11))`,
  );
  rejects(
    'repointing a code',
    'trg_short_codes_never_reused',
    sql`UPDATE short_codes SET lost_report_id = pg_temp.id(22) WHERE code = '7K2QX'`,
  );
  rejects(
    'deleting a code',
    'trg_short_codes_never_reused',
    sql`DELETE FROM short_codes WHERE code = '7K2QX'`,
  );
  rejects(
    'truncating codes',
    'trg_short_codes_never_reused',
    sql`RESET ROLE; TRUNCATE short_codes`,
  );
  accepts(
    'code survives what it pointed to',
    sql`INSERT INTO animals (id, species, updated_at) VALUES (pg_temp.id(18), 'CAT', now());
INSERT INTO short_codes (code, animal_id) VALUES ('WXYZ2', pg_temp.id(18));
DELETE FROM animals WHERE id = pg_temp.id(18);
DO $d$ BEGIN ASSERT (SELECT animal_id IS NULL FROM short_codes WHERE code = 'WXYZ2'); END $d$`,
  );
});

describe('photos', () => {
  setup(sql`INSERT INTO photos (id, sighting_id, position, storage_key, width, height, byte_size)
VALUES (pg_temp.id(95), pg_temp.id(41), 1, 'k1', 10, 10, 10);`);
  rejects(
    'second photo on a sighting',
    'ck_photos_position',
    sql`INSERT INTO photos (id, sighting_id, position, storage_key, width, height, byte_size)
VALUES (pg_temp.id(230), pg_temp.id(41), 2, 'k2', 10, 10, 10)`,
  );
  rejects(
    'same slot on a sighting',
    'photos_sighting_id_position_key',
    sql`INSERT INTO photos (id, sighting_id, position, storage_key, width, height, byte_size)
VALUES (pg_temp.id(231), pg_temp.id(41), 1, 'k2', 10, 10, 10)`,
  );
  rejects(
    'fourth photo on a report',
    'ck_photos_position',
    sql`INSERT INTO photos (id, lost_report_id, position, storage_key, width, height, byte_size)
VALUES (pg_temp.id(232), pg_temp.id(21), 4, 'k3', 10, 10, 10)`,
  );
  rejects(
    'photo of two things',
    'ck_photos_one_owner',
    sql`INSERT INTO photos (id, lost_report_id, animal_id, position, storage_key, width, height, byte_size)
VALUES (pg_temp.id(233), pg_temp.id(21), pg_temp.id(11), 1, 'k4', 10, 10, 10)`,
  );
  rejects(
    'focal point outside the image',
    'ck_photos_focal_point',
    sql`UPDATE photos SET focal_x = 1.2 WHERE id = pg_temp.id(95)`,
  );
  rejects(
    'sensitive mark on an animal photo',
    'ck_photos_sensitive_only_sighting',
    sql`INSERT INTO photos (id, animal_id, position, storage_key, width, height, byte_size, sensitive)
VALUES (pg_temp.id(234), pg_temp.id(11), 1, 'k5', 10, 10, 10, true)`,
  );
});

describe('suspensions and audit log', () => {
  rejects(
    'area suspension without area',
    'ck_suspensions_scope',
    sql`INSERT INTO anonymous_posting_suspensions (id, scope, reason, created_by_user_id)
VALUES (pg_temp.id(240), 'AREA', 'x', pg_temp.id(4))`,
  );
  rejects(
    'suspension ending before it starts',
    'ck_suspensions_period',
    sql`INSERT INTO anonymous_posting_suspensions (id, scope, reason, created_by_user_id, ends_at)
VALUES (pg_temp.id(241), 'GLOBAL', 'x', pg_temp.id(4), now() - interval '1 hour')`,
  );
  rejects(
    'lifted without date',
    'ck_suspensions_lifted_at',
    sql`INSERT INTO anonymous_posting_suspensions (id, scope, status, reason, created_by_user_id)
VALUES (pg_temp.id(242), 'GLOBAL', 'LIFTED', 'x', pg_temp.id(4))`,
  );
});

describe('suspensions and audit log, continued', () => {
  setup(sql`INSERT INTO admin_audit_logs (id, admin_user_id, action, target_type) VALUES
  (pg_temp.id(96), pg_temp.id(4), 'COMPLAINT_RESOLVED', 'COMPLAINT');
INSERT INTO admin_audit_logs (id, admin_user_id, action, target_type, created_at) VALUES
  (pg_temp.id(97), pg_temp.id(4), 'COMPLAINT_RESOLVED', 'COMPLAINT', now() - interval '25 months');`);
  rejects(
    'contact read without reason',
    'ck_audit_contact_read_reason',
    sql`INSERT INTO admin_audit_logs (id, admin_user_id, action, target_type) VALUES (pg_temp.id(243), pg_temp.id(4), 'CONTACT_READ', 'SIGHTING')`,
  );
  rejects(
    'deleting a recent audit entry',
    'trg_audit_append_only',
    sql`DELETE FROM admin_audit_logs WHERE id = pg_temp.id(96)`,
  );
  rejects(
    'editing an audit entry',
    'trg_audit_append_only',
    sql`UPDATE admin_audit_logs SET reason = 'x' WHERE id = pg_temp.id(96)`,
  );
  rejects(
    'editing an old audit entry',
    'trg_audit_append_only',
    sql`UPDATE admin_audit_logs SET reason = 'x' WHERE id = pg_temp.id(97)`,
  );
  rejects(
    'truncating the audit log',
    'trg_audit_append_only',
    sql`RESET ROLE; TRUNCATE admin_audit_logs`,
  );
  accepts(
    'retention purge after 24 months',
    sql`DELETE FROM admin_audit_logs WHERE id = pg_temp.id(97)`,
  );
});

describe('remaining checks', () => {
  rejects(
    'match points above 100',
    'ck_matches_points',
    sql`UPDATE matches SET points_in_play = 101 WHERE id = pg_temp.id(51)`,
  );
  rejects(
    'report with bad chip',
    'ck_reports_chip_format',
    sql`UPDATE lost_reports SET chip_number = 'abc' WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'report collar colour without collar',
    'ck_reports_collar_color',
    sql`UPDATE lost_reports SET collar = 'NO', collar_color = 'BLACK' WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'report with four colours',
    'ck_reports_max_colors',
    sql`UPDATE lost_reports SET colors = '{BLACK,WHITE,GREY,TAN}' WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'report latitude out of range',
    'ck_reports_location_range',
    sql`UPDATE lost_reports SET exact_lat = 95, public_lat = 95 WHERE id = pg_temp.id(21)`,
  );
  rejects(
    'admin reveal using quota',
    'ck_reveals_admin_no_quota',
    sql`INSERT INTO contact_reveals (id, sighting_id, viewer, revealed_by_user_id, reason, counts_toward_quota, quota_day, quota_slot)
VALUES (pg_temp.id(250), pg_temp.id(41), 'ADMIN', pg_temp.id(4), 'x', true, current_date, 2)`,
  );
  rejects(
    'slot on a reveal that does not count',
    'ck_reveals_quota_fields',
    sql`INSERT INTO contact_reveals (id, sighting_id, match_id, lost_report_id, viewer, revealed_by_user_id, quota_day)
VALUES (pg_temp.id(253), pg_temp.id(41), pg_temp.id(51), pg_temp.id(21), 'OWNER', pg_temp.id(1), current_date)`,
  );
  rejects(
    'shelter longitude out of range',
    'ck_shelters_location_range',
    sql`UPDATE shelters SET lng = 200 WHERE id = pg_temp.id(31)`,
  );
  rejects(
    'sighting with bad chip',
    'ck_sightings_chip_format',
    sql`UPDATE sightings SET chip_number = '12' WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'sighting closed without cause',
    'ck_sightings_close_fields',
    sql`UPDATE sightings SET status = 'CLOSED', closed_at = now() WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'sighting collar colour without collar',
    'ck_sightings_collar_color',
    sql`UPDATE sightings SET collar_color = 'BLACK' WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'sighting longitude without latitude',
    'ck_sightings_location_pairs',
    sql`UPDATE sightings SET exact_lng = NULL WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'sighting without location',
    'ck_sightings_location_present',
    sql`UPDATE sightings SET exact_lat = NULL, exact_lng = NULL WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'sighting latitude out of range',
    'ck_sightings_location_range',
    sql`UPDATE sightings SET exact_lat = 95, public_lat = 95 WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'sighting with four colours',
    'ck_sightings_max_colors',
    sql`UPDATE sightings SET colors = '{BLACK,WHITE,GREY,TAN}' WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'sighting zone not covering the point',
    'ck_sightings_public_zone_contains_point',
    sql`UPDATE sightings SET exact_lat = 37.40, public_lat = 37.41 WHERE id = pg_temp.id(42)`,
  );
  rejects(
    'shelter sighting not at the shelter',
    'ck_sightings_shelter_custody',
    sql`UPDATE sightings SET current_location = 'HOME' WHERE id = pg_temp.id(44)`,
  );
  rejects(
    'handover note on an adoption transfer',
    'ck_transfers_shelter_opened',
    sql`INSERT INTO transfers (id, kind, animal_id, from_shelter_id, code_hash, handed_over_by_note)
VALUES (pg_temp.id(254), 'ANIMAL', pg_temp.id(17), pg_temp.id(31), 'hash-9', 'x')`,
  );
  rejects(
    'zone latitude out of range',
    'ck_zones_location_range',
    sql`INSERT INTO alert_zones (id, user_id, slot, name, lat, lng, radius_meters)
VALUES (pg_temp.id(255), pg_temp.id(1), 1, 'x', 95, -6, 1000)`,
  );
});

describe('legitimate flows', () => {
  setup(sql`INSERT INTO users (id, email) VALUES (pg_temp.id(301), 'o@example.test'), (pg_temp.id(302), 'p@example.test'),
  (pg_temp.id(303), 'f@example.test'), (pg_temp.id(304), 'q@example.test');
INSERT INTO animals (id, species, name, chip_number, status, updated_at) VALUES
  (pg_temp.id(311), 'DOG', 'Uno', '941000000000009', 'LOST', now()),
  (pg_temp.id(312), 'DOG', 'Dos', NULL, 'LOST', now());
INSERT INTO animal_owners (animal_id, user_id) VALUES (pg_temp.id(311), pg_temp.id(301)), (pg_temp.id(312), pg_temp.id(302));
INSERT INTO lost_reports (id, animal_id, owner_user_id, status, species, name, chip_number, lost_at, published_at,
  exact_lat, exact_lng, public_lat, public_lng, updated_at) VALUES
  (pg_temp.id(321), pg_temp.id(311), pg_temp.id(301), 'OPEN', 'DOG', 'Uno', '941000000000009', now(), now(), 37.38, -6, 37.381, -6, now()),
  (pg_temp.id(322), pg_temp.id(312), pg_temp.id(302), 'OPEN', 'DOG', 'Dos', NULL, now(), now(), 37.38, -6, 37.381, -6, now());
INSERT INTO sightings (id, author_user_id, in_custody, current_location, species, occurred_at, comment,
  exact_lat, exact_lng, public_lat, public_lng, updated_at) VALUES
  (pg_temp.id(341), pg_temp.id(303), true, 'HOME', 'DOG', now(), 'x', 37.38, -6, 37.381, -6, now()),
  (pg_temp.id(342), pg_temp.id(304), true, 'VET', 'DOG', now(), NULL, 37.38, -6, 37.381, -6, now());
INSERT INTO sighting_contacts (sighting_id, phone_ciphertext, key_version) VALUES
  (pg_temp.id(341), '\x01', 1), (pg_temp.id(342), '\x01', 1);
INSERT INTO matches (id, sighting_id, lost_report_id, origin, updated_at) VALUES
  (pg_temp.id(351), pg_temp.id(341), pg_temp.id(321), 'SUGGESTED', now()),
  (pg_temp.id(352), pg_temp.id(341), pg_temp.id(322), 'SUGGESTED', now());
SET CONSTRAINTS ALL IMMEDIATE;
SET CONSTRAINTS ALL DEFERRED;`);
  accepts(
    'accept, block the rest, reveal',
    sql`UPDATE matches SET status = 'ACCEPTED' WHERE id = pg_temp.id(351);
UPDATE matches SET status = 'BLOCKED', status_before_block = status WHERE id = pg_temp.id(352);
UPDATE sightings SET status = 'CONFIRMED' WHERE id = pg_temp.id(341);
INSERT INTO contact_reveals (id, sighting_id, match_id, lost_report_id, viewer, revealed_by_user_id,
  counts_toward_quota, quota_day, quota_slot)
VALUES (pg_temp.id(361), pg_temp.id(341), pg_temp.id(351), pg_temp.id(321), 'OWNER', pg_temp.id(301), true, current_date, 1)`,
  );
  accepts(
    'revert, unblock, accept again without new quota',
    sql`UPDATE matches SET status = 'PENDING' WHERE id = pg_temp.id(351);
UPDATE matches SET status = status_before_block, status_before_block = NULL WHERE id = pg_temp.id(352);
UPDATE sightings SET status = 'ACTIVE' WHERE id = pg_temp.id(341);
UPDATE matches SET status = 'ACCEPTED' WHERE id = pg_temp.id(351);
UPDATE matches SET status = 'BLOCKED', status_before_block = status WHERE id = pg_temp.id(352);
UPDATE sightings SET status = 'CONFIRMED' WHERE id = pg_temp.id(341);
INSERT INTO contact_reveals (id, sighting_id, match_id, lost_report_id, viewer, revealed_by_user_id)
VALUES (pg_temp.id(362), pg_temp.id(341), pg_temp.id(351), pg_temp.id(321), 'OWNER', pg_temp.id(301))`,
  );
  accepts(
    'withdraw and restore a confirmed sighting and a report',
    sql`UPDATE sightings SET status = 'WITHDRAWN', status_before_withdrawal = 'CONFIRMED', withdrawn_at = now() WHERE id = pg_temp.id(341);
UPDATE sightings SET status = 'CONFIRMED', status_before_withdrawal = NULL WHERE id = pg_temp.id(341);
UPDATE lost_reports SET status = 'WITHDRAWN', withdrawn_at = now() WHERE id = pg_temp.id(322);
UPDATE lost_reports SET status = 'OPEN', withdrawn_at = NULL WHERE id = pg_temp.id(322)`,
  );
  accepts(
    'archive and reopen keeping the accepted match',
    sql`UPDATE lost_reports SET status = 'ARCHIVED', archived_at = now() WHERE id = pg_temp.id(321);
UPDATE sightings SET status = 'ARCHIVED', archived_at = now() WHERE id = pg_temp.id(341);
UPDATE animals SET status = 'UNRESOLVED' WHERE id = pg_temp.id(311);
UPDATE lost_reports SET status = 'OPEN' WHERE id = pg_temp.id(321);
UPDATE sightings SET status = 'CONFIRMED' WHERE id = pg_temp.id(341);
UPDATE animals SET status = 'LOST' WHERE id = pg_temp.id(311)`,
  );
  accepts(
    'delete the owner account',
    sql`UPDATE lost_reports SET status = 'CLOSED', closed_at = now(), close_reason = 'OTHER',
  resolving_match_id = pg_temp.id(351) WHERE id = pg_temp.id(321);
UPDATE matches SET status = 'CLOSED', status_before_block = NULL WHERE lost_report_id = pg_temp.id(321);
UPDATE sightings SET status = 'CLOSED', closed_at = now(), close_cause = 'REPORT_CLOSED' WHERE id = pg_temp.id(341);
UPDATE animals SET status = 'UNRESOLVED' WHERE id = pg_temp.id(311);
UPDATE animals SET name = NULL, chip_number = NULL, marks_note = NULL, anonymized_at = now() WHERE id = pg_temp.id(311);
DELETE FROM animal_owners WHERE user_id = pg_temp.id(301);
UPDATE lost_reports SET owner_user_id = NULL, name = NULL, chip_number = NULL, marks_note = NULL,
  exact_lat = NULL, exact_lng = NULL, anonymized_at = now() WHERE id = pg_temp.id(321);
DELETE FROM contact_reveals WHERE revealed_by_user_id = pg_temp.id(301);
UPDATE users SET status = 'DELETED', email = NULL, deleted_at = now() WHERE id = pg_temp.id(301)`,
  );
  accepts(
    'delete the finder account',
    sql`UPDATE sightings SET author_user_id = NULL, comment = NULL, marks_note = NULL, exact_lat = NULL,
  exact_lng = NULL, anonymized_at = now() WHERE id = pg_temp.id(341);
DELETE FROM sighting_contacts WHERE sighting_id = pg_temp.id(341)`,
  );
  accepts(
    'sighting transfer accepted, ficha born at the shelter',
    sql`INSERT INTO transfers (id, kind, sighting_id, from_user_id, to_shelter_id)
VALUES (pg_temp.id(371), 'SIGHTING', pg_temp.id(342), pg_temp.id(304), pg_temp.id(31));
UPDATE transfers SET status = 'ACCEPTED', resolved_at = now() WHERE id = pg_temp.id(371);
INSERT INTO animals (id, species, status, shelter_id, updated_at)
VALUES (pg_temp.id(313), 'DOG', 'AT_SHELTER', pg_temp.id(31), now());
INSERT INTO short_codes (code, animal_id) VALUES ('ABCD2', pg_temp.id(313));
UPDATE sightings SET shelter_id = pg_temp.id(31), current_location = 'SHELTER', animal_id = pg_temp.id(313)
WHERE id = pg_temp.id(342)`,
  );
  accepts(
    'adoption up to the adopter taking the ficha',
    sql`UPDATE animals SET status = 'ADOPTION_AVAILABLE' WHERE id = pg_temp.id(313);
UPDATE animals SET status = 'ADOPTION_RESERVED' WHERE id = pg_temp.id(313);
UPDATE animals SET status = 'ADOPTED' WHERE id = pg_temp.id(313);
INSERT INTO transfers (id, kind, animal_id, from_shelter_id, code_hash)
VALUES (pg_temp.id(372), 'ANIMAL', pg_temp.id(313), pg_temp.id(31), 'hash-flow');
UPDATE sightings SET status = 'CLOSED', closed_at = now(), close_cause = 'ADOPTED' WHERE id = pg_temp.id(342);
UPDATE transfers SET status = 'ACCEPTED', resolved_at = now(), to_user_id = pg_temp.id(304), code_hash = NULL WHERE id = pg_temp.id(372);
UPDATE animals SET status = 'AT_HOME', shelter_id = NULL WHERE id = pg_temp.id(313);
INSERT INTO animal_owners (animal_id, user_id) VALUES (pg_temp.id(313), pg_temp.id(304))`,
  );
  accepts(
    'discard a draft and the ficha born with it',
    sql`INSERT INTO animals (id, species, updated_at) VALUES (pg_temp.id(314), 'CAT', now());
INSERT INTO short_codes (code, animal_id) VALUES ('ABCD3', pg_temp.id(314));
INSERT INTO lost_reports (id, animal_id, owner_user_id, species, updated_at)
VALUES (pg_temp.id(324), pg_temp.id(314), pg_temp.id(302), 'CAT', now());
DELETE FROM lost_reports WHERE id = pg_temp.id(324);
DELETE FROM animals WHERE id = pg_temp.id(314)`,
  );
  accepts(
    'retention purge of a report and a sighting',
    sql`DELETE FROM lost_reports WHERE id = pg_temp.id(321);
DELETE FROM sightings WHERE id = pg_temp.id(341)`,
  );
  accepts(
    'shelter opens the transfer for a phone-only finder',
    sql`INSERT INTO sightings (id, in_custody, current_location, species, occurred_at,
  exact_lat, exact_lng, public_lat, public_lng, updated_at)
VALUES (pg_temp.id(345), true, 'HOME', 'DOG', now(), 37.38, -6, 37.381, -6, now());
INSERT INTO sighting_contacts (sighting_id, phone_ciphertext, key_version) VALUES (pg_temp.id(345), '\x01', 1);
INSERT INTO transfers (id, kind, status, sighting_id, to_shelter_id, handed_over_by_note, resolved_at)
VALUES (pg_temp.id(373), 'SIGHTING', 'ACCEPTED', pg_temp.id(345), pg_temp.id(31), 'the finder', now())`,
  );
});

describe('queued zone alerts', () => {
  rejects(
    'a fan out about nothing',
    'ck_zone_fanouts_one_subject',
    sql`INSERT INTO zone_fanouts DEFAULT VALUES`,
  );
  rejects(
    'an alert about nothing',
    'ck_zone_alerts_one_subject',
    sql`INSERT INTO zone_alerts (user_id, distance_meters) VALUES (pg_temp.id(1), 10)`,
  );
});

describe('what a shelter needs', () => {
  const need = (position: number, title = 'Mantas', detail = 'En invierno se gastan.') => sql`
    INSERT INTO shelter_needs (shelter_id, position, title, detail)
    VALUES (pg_temp.id(31), ${String(position)}, '${title}', '${detail}')`;

  accepts(
    'six of them, at the longest',
    [1, 2, 3, 4, 5].map((position) => need(position)).join(';') +
      ';' +
      need(6, 'a'.repeat(60), 'b'.repeat(140)),
  );
  rejects('a seventh', 'ck_shelter_needs_position', need(7));
  rejects('one before the first', 'ck_shelter_needs_position', need(0));
  it('rejects two in the same place', async () => {
    await client.query('SAVEPOINT attempt');
    await expect(run(need(1))).rejects.toMatchObject({ code: '23505' });
    await client.query('ROLLBACK TO SAVEPOINT attempt');
  });
  rejects('an empty title', 'ck_shelter_needs_title', need(1, '  '));
  rejects('a title too long', 'ck_shelter_needs_title', need(1, 'a'.repeat(61)));
  rejects('a title of two lines', 'ck_shelter_needs_title', need(1, 'a\nb'));
  rejects('an empty line', 'ck_shelter_needs_detail', need(1, 'x', ''));
  rejects('a line too long', 'ck_shelter_needs_detail', need(1, 'x', 'a'.repeat(141)));
  rejects('a detail of two lines', 'ck_shelter_needs_detail', need(1, 'x', 'a\rb'));
});

describe('every rule', () => {
  it('is made to fire by some case above', async () => {
    const declared = await client.query<{ name: string }>(sql`
      SELECT conname::text AS name FROM pg_constraint WHERE conname LIKE 'ck\_%'
      UNION SELECT indexname::text FROM pg_indexes WHERE indexname LIKE 'uq\_%'
      UNION SELECT (regexp_matches(prosrc, 'reject\(''(trg_\w+)''', 'g'))[1]
      FROM pg_proc WHERE pronamespace = 'public'::regnamespace`);

    expect(declared.rows.length).toBeGreaterThan(0);
    expect(declared.rows.map((row) => row.name).filter((name) => !provoked.has(name))).toEqual([]);
  });
});
