// Pedro wants to hear about his neighbourhood without being bothered: a zone, a
// quiet night, notifications when he asks for them and a dog kept at hand.
import { PUSH_KEY, SEEDED, TRIANA } from './environment';
import { codeSentTo, expect, signInByCode, test } from './fixtures';

test.use({ geolocation: TRIANA, permissions: ['geolocation', 'notifications'] });

const email = () => `pedro-${Date.now()}-${Math.floor(Math.random() * 1e4)}@example.test`;

/** The push service of the browser is not reachable from a test: it is stood in for. */
function stubPushService(key: string) {
  let current: object | null = null;
  PushManager.prototype.subscribe = () => {
    current = {
      toJSON: () => ({
        endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${Date.now()}`,
        keys: { p256dh: key, auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, // gitleaks:allow
      }),
      unsubscribe: () => Promise.resolve(true),
    };
    return Promise.resolve(current as PushSubscription);
  };
  PushManager.prototype.getSubscription = () => Promise.resolve(current as PushSubscription | null);
}

test('a zone, a quiet night and notifications only when asked', async ({ page }) => {
  await page.addInitScript(stubPushService, PUSH_KEY);
  const pedro = email();

  await test.step('arriving asks for nothing', async () => {
    await page.goto('/es');
    await expect(page.getByRole('button', { name: 'Avisadme aquí' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Zonas' }).first().click();
    await expect(page.getByText('Tus zonas solo las ves tú.')).toBeVisible();
    await page.getByLabel('Tu correo').fill(pedro);
    await page.getByRole('button', { name: 'Mandadme un código' }).click();
    await page.getByLabel('Código de 6 cifras').fill(await codeSentTo(pedro));
  });

  await test.step('his first zone takes two taps', async () => {
    await expect(page.getByRole('heading', { name: 'Nueva zona' })).toBeVisible();
    await page.getByRole('button', { name: 'Usar mi ubicación' }).click();
    await page.getByRole('button', { name: 'Avisadme de esta zona' }).click();
    await expect(page.getByRole('link', { name: /Casa/ })).toContainText(
      '2 km. Perdidos y vistos.',
    );
  });

  await test.step('notifications are offered once there is something to tell', async () => {
    const saved = page.waitForResponse(
      (answer) =>
        answer.url().endsWith('/api/v1/me/push-subscription') &&
        answer.request().method() === 'PUT',
    );
    await page.getByRole('button', { name: 'Avisadme aquí' }).click();
    expect((await saved).status()).toBe(204);
    await expect(page.getByRole('button', { name: 'Avisadme aquí' })).toHaveCount(0);
    const worker = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return registration?.active?.scriptURL ?? registration?.installing?.scriptURL;
    });
    expect(worker).toContain('/sw.js?api=');
  });

  await test.step('the night is silent', async () => {
    await page.getByRole('switch', { name: /Silencio de noche/ }).click();
    await expect(page.getByText('De 23:00 a 08:00 no te despertamos.')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('switch', { name: /Silencio de noche/ })).toBeChecked();
  });

  await test.step('from a report he keeps it and can take it off again', async () => {
    await page.goto(`/es/${SEEDED.code}`);
    await expect(page.getByRole('link', { name: 'Lo he visto' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Compartir' })).toBeVisible();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('button', { name: 'Guardado' })).toBeVisible();
    await page.goto('/es/saved');
    await page.getByRole('button', { name: `Quitar a ${SEEDED.name}` }).click();
    await expect(page.getByText('Todavía no has guardado ningún anuncio.')).toBeVisible();
  });
});

test('accepting the sighting of the sample family shows how to reach Lucía', async ({ page }) => {
  await page.goto('/es/mine');
  await signInByCode(page, 'marta@example.test');

  // The one at the vet, which Lucía has and whose chip matches.
  await page
    .getByRole('link', { name: /lo tiene/ })
    .first()
    .click();
  const accept = page.getByRole('button', { name: 'Es Toby', exact: true });
  const call = page.getByRole('link', { name: 'Llamar' });
  await expect(accept.or(call)).toBeVisible();
  if (await accept.isVisible()) {
    await accept.click();
    // The second tap has to come a moment after the first.
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /Sí, es Toby/ }).click();
  }

  await expect(call).toHaveAttribute('href', 'tel:+34600000000');
});
