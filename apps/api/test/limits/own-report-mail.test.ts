// What a stranger who knows an address can fill must not hold back what somebody
// else has to say to whoever reads it there.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CAPTCHA_CONFIG } from '../../src/captcha/captcha.service.js';
import { MagicLinksService } from '../../src/sightings/magic-links.service.js';
import { createWorld, dataOf } from '../journeys/world.js';
import type { Mail, World } from '../journeys/world.js';
import * as kit from '../privacy/journey-kit.js';

let world: World;
beforeAll(async () => {
  const cheap = { minCounter: 1, maxCounter: 20, ttlSeconds: 600 };
  world = await createWorld('limits_own_report_mail', [[CAPTCHA_CONFIG, cheap]]);
});
afterAll(async () => {
  await world.close();
});

const soon = () => new Date(Date.now() + 60_000);
type Opened = { sightingId: string };

/** Sightings far away, with the address of somebody else: one email each. */
async function fill(email: string) {
  for (let n = 0; n < 8; n += 1) {
    await kit.sighting(world, { email }, { place: { lat: 41.6, lng: -0.9 } });
  }
  return world.deliver(soon());
}

const linkIn = (mails: Mail[]) => /\/e#(s\.[\w.-]+)/.exec(mails.at(-1)!.text)![1]!;

const opens = (token: string) =>
  world.person('reader').post('/auth/sighting-link/exchange').send({ token });

async function askForLinks(email: string) {
  const asking = world.person('asking');
  await asking
    .post('/sightings/magic-link')
    .send({ email, captcha: await asking.solvedCaptcha() })
    .expect(202);
  await world.app.get(MagicLinksService).settled();
  return world.deliver(soon());
}

describe('an address a stranger has filled', () => {
  it('still gets each permission given to the family that reads it', async () => {
    const owner = await world.person('family').signUp();
    const report = await kit.publish(owner);
    const finders = [kit.anEmail(), kit.anEmail(), kit.anEmail()];
    const seen = [];
    for (const email of finders) seen.push(await kit.sighting(world, { email }));
    await world.deliver(soon());
    for (const sighting of seen) await kit.accept(owner, report.id, sighting.id);
    const asked = await world.deliver(soon());

    expect((await fill(owner.email)).length).toBeGreaterThanOrEqual(8);

    for (const email of finders.slice(1)) {
      const token = kit.linkToken(asked.filter((mail) => mail.to === email))!;
      await kit.answer(world.person('finder'), token, true).expect(200);
      const got = (await world.deliver(soon())).filter((mail) => mail.to === 'family');
      expect(got.map((mail) => mail.key)).toEqual(['CONTACT_PERMISSION_GRANTED']);
    }
  });

  it('still gets the question about an animal they keep, whatever links were asked for', async () => {
    const email = kit.anEmail();
    const kept = await kit.sighting(
      world,
      { email },
      { extra: { inCustody: true, currentLocation: 'HOME' } },
    );
    await world.deliver(soon());
    await fill(email);
    await askForLinks(email);
    const longAgo = new Date(Date.now() - 61 * 24 * 60 * 60 * 1000);
    await world.prisma.sighting.update({
      where: { id: kept.id },
      data: { publishedAt: longAgo, occurredAt: longAgo, expiryAnchorAt: longAgo },
    });

    await world.runClocks(new Date());

    const mails = await world.deliver(soon());
    expect(mails.filter((mail) => mail.to === email).map((mail) => mail.key)).toContain(
      'CUSTODY_CHECK',
    );
  });

  it('never leaves whoever asks for a new link without one that works', async () => {
    const email = kit.anEmail();
    const own = await kit.sighting(world, { email });
    let held = linkIn((await world.deliver(soon())).filter((mail) => mail.to === email));
    await fill(email);

    for (let n = 0; n < 2; n += 1) {
      // Every sighting of the address gets a new link; only theirs matters here.
      for (const mail of await askForLinks(email)) {
        if (mail.to !== email || !mail.text.includes('/e#s.')) continue;
        const opened = await opens(linkIn([mail]));
        if (opened.status === 200 && dataOf<Opened>(opened).sightingId === own.id) {
          held = linkIn([mail]);
        }
      }
      await opens(held).expect(200);
    }
  });
});
