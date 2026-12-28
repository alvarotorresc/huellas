// An association asks to be a shelter, is turned down and then verified, and its
// first member brings a second one in and lets them go.
import { TRIANA } from './environment';
import { codeSentTo, expect, linkSentTo, signInByCode, test } from './fixtures';
import { becomeAdmin, phone, uniqueWord } from './roles';

test.use({ geolocation: TRIANA, permissions: ['geolocation'] });

test('verification and members, from the first request to the last goodbye', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const stamp = Date.now();
  const name = `Refugio ${uniqueWord()}`;
  const founder = `funda-${stamp}@example.test`;
  const helper = `ayuda-${stamp}@example.test`;
  const admin = await (await phone(browser)).newPage();
  await becomeAdmin(admin);

  const request = async () => {
    await page.getByRole('button', { name: 'Pedir la verificación' }).click();
    await expect(page.getByRole('heading', { name: 'Lo estamos revisando' })).toBeVisible();
  };

  /** A change of who runs the shelter asks for the email once more, the first time. */
  const proveWhenAsked = async (done: () => Promise<unknown>) => {
    const prove = page.getByRole('button', { name: 'Mandadme el código' });
    const asked = prove
      .waitFor({ timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (await asked) {
      const used = await codeSentTo(founder);
      await prove.click();
      await page.getByLabel('Código de 6 cifras').fill(await codeSentTo(founder, used));
    }
    await done();
  };

  await test.step('the association asks', async () => {
    await page.goto('/es/panel');
    await signInByCode(page, founder);
    await page.getByLabel('Nombre de la asociación').fill(name);
    await page.getByText('Refugio', { exact: true }).click();
    await page.getByLabel('Dirección', { exact: true }).fill('Calle Betis 1, Sevilla');
    await page.getByRole('button', { name: 'Estoy en la sede' }).click();
    await expect(page.getByText('Sede situada en el mapa')).toBeVisible();
    await page.getByLabel('Correo', { exact: true }).fill(founder);
    await request();
  });

  await test.step('turned down with a reason, corrected and verified', async () => {
    await admin.goto('/es/admin?view=verifications');
    const card = admin.getByRole('article', { name });
    await card.getByRole('button', { name: 'Rechazar' }).click();
    await card.getByRole('textbox', { name: 'Motivo del rechazo' }).fill('Falta el CIF');
    await card.getByRole('button', { name: 'Sí, rechazarla' }).click();
    await expect(admin.getByText(`Solicitud de ${name} rechazada.`)).toBeVisible();

    await page.reload();
    await expect(page.getByText('Motivo: Falta el CIF')).toBeVisible();
    await page.getByLabel('CIF (opcional)').fill('G12345678');
    await request();

    await admin.reload();
    await card.getByRole('button', { name: 'Aprobar' }).click();
    await card.getByRole('button', { name: 'Sí, verificarla' }).click();
    await expect(admin.getByText(`${name} ya está verificada.`)).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Adopciones', level: 1 })).toBeVisible();
  });

  await test.step('a new name waits to be reviewed before anybody sees it', async () => {
    await page.goto('/es/panel?tab=profile');
    await page.getByLabel('Nombre', { exact: true }).fill(`${name} del río`);
    await page.getByRole('button', { name: 'Guardar los cambios' }).click();
    await expect(
      page.getByRole('heading', { name: 'Cambios pendientes de revisión' }),
    ).toBeVisible();

    await admin.goto('/es/admin?view=verifications');
    const card = admin.getByRole('article', { name });
    await expect(card.getByText(`${name} pasa a ${name} del río`)).toBeVisible();
    await card.getByRole('button', { name: 'Aprobar' }).click();
    await card.getByRole('button', { name: 'Sí, publicar el cambio' }).click();
    await expect(admin.getByText(`Cambio de ${name} publicado.`)).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Cambios pendientes de revisión' })).toHaveCount(
      0,
    );
    await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue(`${name} del río`);
  });

  await test.step('a second person is invited, without an account yet', async () => {
    await page.goto('/es/panel?tab=members');
    await page.getByLabel('Su correo').fill(helper);
    await page.getByRole('button', { name: 'Mandar la invitación' }).click();
    await proveWhenAsked(() =>
      expect(page.getByText(`Invitación enviada a ${helper}.`)).toBeVisible(),
    );

    const invited = await (await phone(browser)).newPage();
    await invited.goto(await linkSentTo(helper, /https?:\/\/\S+\/n\/[\w-]+/));
    // Straight to the panel, which asks to sign in.
    await expect(invited).toHaveURL(/\/es\/panel/);
    await signInByCode(invited, helper);
    await invited.getByRole('button', { name: `Unirme a ${name} del río` }).click();
    await expect(invited.getByRole('heading', { name: 'Adopciones', level: 1 })).toBeVisible();
  });

  await test.step('and let go, after proving it is the founder', async () => {
    await page.reload();
    // The list only shows the start of each address.
    const remove = page.getByRole('button', { name: /^Quitar ay\*\*\*@/ });
    await remove.click();
    await proveWhenAsked(() => expect(remove).toHaveCount(0));
  });
});
