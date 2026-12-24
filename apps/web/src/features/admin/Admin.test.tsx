import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ACTIONS_OF_CASE, CASE_KINDS } from '@huellas/shared';
import type { CaseDetail, CaseSummary, Metrics, Verification } from '@huellas/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import messages from '../../../messages/es.json';
import { writeStored } from '../../api/storage';
import { fakeApi } from '../../testing/fake-api';
import { reportId, sightingId, me as account } from '../../testing/fixtures';
import { router, setQuery } from '../../testing/navigation';
import { renderWithTexts } from '../../testing/render';
import { AdminScreen } from './AdminScreen';

vi.mock('next/navigation', () => import('../../testing/navigation'));

const ME = 'GET /api/v1/me';
const CASES = 'GET /api/v1/admin/cases';
const DETAIL = `GET /api/v1/admin/cases/SIGHTING/${sightingId}`;
const RESOLVE = `POST /api/v1/admin/cases/SIGHTING/${sightingId}/resolve`;

const me = { data: { ...account, id: reportId, email: 'admin@example.test', isAdmin: true } };
const at = '2026-12-20T10:00:00.000Z';

const summary: CaseSummary = {
  kind: 'SIGHTING',
  id: sightingId,
  urgency: 'CONTACT',
  since: at,
  complaints: 2,
  reasons: ['SCAM'],
  claimed: false,
  dismissedBefore: 1,
  actions: ['REMOVE', 'DISMISS'],
};

const detail: CaseDetail = {
  case: summary,
  version: 'as-read',
  content: {
    status: 'ACTIVE',
    withheld: false,
    name: null,
    species: 'DOG',
    texts: { comment: 'Piden dinero para devolverlo.' },
    areaLabel: 'Triana',
    reopenable: false,
    accountId: null,
    shelterId: null,
    reportId: null,
    sightingId,
    reportCode: null,
    createdAt: at,
    photos: [],
    hasPhone: true,
    hasEmail: false,
  },
  complaints: [
    {
      reason: 'SCAM',
      details: 'Me ha pedido 100 euros.',
      status: 'PENDING',
      signedIn: false,
      createdAt: at,
      resolutionNote: null,
    },
  ],
  reveals: [
    {
      viewer: 'OWNER',
      accountId: reportId,
      sightingId,
      reportId,
      phoneOnly: true,
      reason: null,
      revealedAt: at,
    },
  ],
  confirmationsUndone: 1,
};

const show = (query = '') => {
  setQuery(query);
  return renderWithTexts(<AdminScreen />);
};
const press = async (name: string | RegExp) =>
  userEvent.click(await screen.findByRole('button', { name }));

beforeEach(() => writeStored('session', JSON.stringify({ email: 'admin@example.test' })));
afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('the administration', () => {
  it('should have words for every decision a case can take', () => {
    const words = messages.admin.decision as Record<string, unknown>;
    for (const kind of CASE_KINDS) {
      for (const action of ACTIONS_OF_CASE[kind]) {
        expect(words[`${kind}_${action}`], `${kind}_${action}`).toBeTruthy();
      }
    }
  });

  it('should show nothing to an account that is not the administrator', async () => {
    const api = fakeApi({ [ME]: { data: { ...me.data, isAdmin: false } } });
    show();

    expect(await screen.findByRole('heading', { name: 'Esto no está disponible' })).toBeTruthy();
    expect(api.of(CASES)).toHaveLength(0);
  });

  it('should ask for the second factor before the queue', async () => {
    const api = fakeApi({
      [ME]: me,
      [CASES]: [{ error: 'SECOND_FACTOR_REQUIRED', status: 401 }, { data: [summary] }],
      'POST /api/v1/admin/second-factor/verify': [{ error: 'INVALID_CODE' }, { status: 204 }],
    });
    show();

    const field = await screen.findByLabelText('Código');
    await userEvent.type(field, '111111');
    await press('Entrar');
    expect(await screen.findByRole('alert')).toBeTruthy();
    await userEvent.clear(field);
    await userEvent.type(field, '222222');
    await press('Entrar');

    expect(await screen.findByText('Hay un contacto en juego')).toBeTruthy();
    expect(screen.getByText(/2 denuncias: Estafa/)).toBeTruthy();
    expect(screen.getByText(/Ya se desestimó 1 denuncia/)).toBeTruthy();
    expect(api.of('POST /api/v1/admin/second-factor/verify')[1]!.body).toEqual({ code: '222222' });
    // A session that ran out of second factor is still a session.
    expect(localStorage.length).toBeGreaterThan(0);
  });

  it('should show a secret once when the second factor is set up', async () => {
    const api = fakeApi({
      [ME]: me,
      [CASES]: [{ error: 'SECOND_FACTOR_REQUIRED', status: 401 }, { data: [] }],
      'POST /api/v1/admin/second-factor/enroll': {
        data: {
          otpauthUri: 'otpauth://totp/Huellas:admin?secret=ABCDEFGH&issuer=Huellas',
          recoveryCodes: ['aaaa-bbbb'],
        },
      },
      'POST /api/v1/admin/second-factor/confirm': { status: 204 },
    });
    show();

    await press('Todavía no lo he configurado');
    expect(await screen.findByText('ABCD EFGH')).toBeTruthy();
    expect(screen.getByText('aaaa-bbbb')).toBeTruthy();
    await userEvent.type(screen.getByLabelText(/6 cifras/), '123456');
    await press('Activar');

    expect(await screen.findByText('No hay nada esperando.')).toBeTruthy();
    expect(api.of('POST /api/v1/admin/second-factor/confirm')[0]!.body).toEqual({
      code: '123456',
    });
  });

  it('should decide in two steps, with a reason, and say what was done', async () => {
    const api = fakeApi({
      [ME]: me,
      [DETAIL]: { data: detail },
      [RESOLVE]: { status: 204 },
    });
    show(`view=case&kind=SIGHTING&id=${sightingId}`);

    expect(await screen.findByText('Piden dinero para devolverlo.')).toBeTruthy();
    expect(screen.getByText('Me ha pedido 100 euros.')).toBeTruthy();
    expect(screen.getByText('Solo había teléfono', { exact: false })).toBeTruthy();
    expect(screen.getByText(/Una vez alguien dijo/)).toBeTruthy();

    await press('Retirar el aviso');
    expect(api.of(RESOLVE)).toHaveLength(0);
    expect(screen.getByText(/A quien lo publicó se le dice por qué/)).toBeTruthy();
    await press('Sí, retirar el aviso');
    expect(screen.getByText('Escribe el motivo.')).toBeTruthy();
    expect(api.of(RESOLVE)).toHaveLength(0);
    await userEvent.type(screen.getByLabelText('Motivo'), 'Pide dinero');
    await press('Sí, retirar el aviso');

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/es/admin'));
    expect(api.of(RESOLVE)[0]!.body).toEqual({
      action: 'REMOVE',
      note: 'Pide dinero',
      reason: 'SCAM',
    });
  });

  it('should leave a decision without taking it', async () => {
    const api = fakeApi({ [ME]: me, [DETAIL]: { data: detail } });
    show(`view=case&kind=SIGHTING&id=${sightingId}`);

    await press('Desestimar la denuncia');
    await press('Cancelar');

    expect(screen.getByRole('button', { name: 'Desestimar la denuncia' })).toBeTruthy();
    expect(api.of(RESOLVE)).toHaveLength(0);
  });

  it('should turn down only what was read, and show what arrived since', async () => {
    const more = {
      ...detail,
      version: 'one-more',
      complaints: [...detail.complaints, { ...detail.complaints[0]!, details: 'Otra más.' }],
    };
    const api = fakeApi({
      [ME]: me,
      [DETAIL]: [{ data: detail }, { data: more }],
      [RESOLVE]: [{ error: 'CONTENT_CHANGED', status: 409 }, { status: 204 }],
    });
    show(`view=case&kind=SIGHTING&id=${sightingId}`);
    const dismiss = async () => {
      await press('Desestimar la denuncia');
      await userEvent.type(screen.getByLabelText('Motivo'), 'Sin fundamento');
      await press('Sí, desestimar');
    };

    await dismiss();

    expect(await screen.findByText('Otra más.')).toBeTruthy();
    expect(screen.getByText(/Ha cambiado mientras lo mirabas/)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
    await dismiss();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/es/admin'));
    expect(api.of(RESOLVE).map((call) => (call.body as { version: string }).version)).toEqual([
      'as-read',
      'one-more',
    ]);
  });

  it('should recover a sighting closed on a false claim, saying who hears of it', async () => {
    const REOPEN = `POST /api/v1/admin/sightings/${sightingId}/reopen`;
    const closed = {
      ...detail,
      case: { ...summary, complaints: 0 },
      content: { ...detail.content, status: 'CLOSED', reopenable: true },
      complaints: [],
    };
    const api = fakeApi({ [ME]: me, [DETAIL]: { data: closed }, [REOPEN]: { status: 204 } });
    show(`view=case&kind=SIGHTING&id=${sightingId}`);

    await press('Recuperar el animal encontrado');
    expect(screen.getByText(/A la protectora le llega un aviso/)).toBeTruthy();
    expect(screen.getByText(/A quien hizo la solicitud no se le escribe/)).toBeTruthy();
    expect(api.of(REOPEN)).toHaveLength(0);
    await userEvent.type(screen.getByLabelText('Motivo'), 'No era suyo');
    await press('Sí, recuperarlo');

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/es/admin'));
    expect(api.of(REOPEN)[0]!.body).toEqual({ note: 'No era suyo' });
  });

  it('should not offer to recover what was not closed on a claim', async () => {
    fakeApi({ [ME]: me, [DETAIL]: { data: detail } });
    show(`view=case&kind=SIGHTING&id=${sightingId}`);

    await screen.findByRole('button', { name: 'Retirar el aviso' });
    expect(screen.queryByRole('button', { name: 'Recuperar el animal encontrado' })).toBeNull();
  });

  it('should read a contact only after saying why', async () => {
    const READ = `POST /api/v1/admin/sightings/${sightingId}/contact-access`;
    const api = fakeApi({
      [ME]: me,
      [DETAIL]: { data: detail },
      [READ]: { data: { phone: '+34600000000', email: null } },
    });
    show(`view=case&kind=SIGHTING&id=${sightingId}`);

    await press('Leer el contacto de quien avisó');
    expect(screen.getByText(/Queda apuntado que lo has leído/)).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Para qué lo necesitas'), 'Denuncia de estafa');
    await press('Leer y apuntarlo');

    expect(await screen.findByRole('link', { name: '+34600000000' })).toBeTruthy();
    expect(api.of(READ)[0]!.body).toEqual({ reason: 'Denuncia de estafa' });
  });

  it('should put back what was taken down', async () => {
    const RESTORE = `POST /api/v1/admin/cases/SIGHTING/${sightingId}/restore`;
    const api = fakeApi({
      [ME]: me,
      [DETAIL]: {
        data: {
          ...detail,
          content: { ...detail.content, status: 'WITHDRAWN', withheld: true },
          complaints: [{ ...detail.complaints[0]!, status: 'RESOLVED_REMOVED' }],
        },
      },
      [RESTORE]: { status: 204 },
    });
    show(`view=case&kind=SIGHTING&id=${sightingId}`);

    await press('Reponer el aviso');
    expect(screen.queryByRole('button', { name: 'Retirar el aviso' })).toBeNull();
    await userEvent.type(screen.getByLabelText('Motivo'), 'Era un error');
    await press('Sí, reponerlo');

    await waitFor(() => expect(api.of(RESTORE)[0]!.body).toEqual({ note: 'Era un error' }));
  });

  it('should verify a shelter, or turn it down with a reason that is sent', async () => {
    const request: Verification = {
      id: reportId,
      status: 'REQUESTED',
      organisationName: 'Refugio Triana',
      organisationKind: 'RESCUE',
      taxId: null,
      address: 'Calle Betis, Sevilla',
      location: { lat: 37.38, lng: -6 },
      contactEmail: 'hola@example.test',
      contactPhone: '+34600000000',
      website: 'https://example.test',
      socialLinks: [],
      rejectionReason: null,
      revocationReason: null,
      shelterId: null,
      createdAt: at,
      resolvedAt: null,
      version: 'as-read',
    };
    const REJECT = `POST /api/v1/admin/verification-requests/${reportId}/reject`;
    const api = fakeApi({
      [ME]: me,
      'GET /api/v1/admin/verification-requests': { data: [request] },
      [REJECT]: { data: { ...request, status: 'REJECTED', rejectionReason: 'Sin CIF' } },
    });
    show('view=verifications');

    const card = await screen.findByRole('article', { name: 'Refugio Triana' });
    await userEvent.click(within(card).getByRole('button', { name: 'Rechazar' }));
    expect(within(card).getByText(/Le avisamos con tu motivo/)).toBeTruthy();
    await userEvent.type(within(card).getByLabelText('Motivo del rechazo'), 'Sin CIF');
    await press('Sí, rechazarla');

    expect(await screen.findByText('Solicitud de Refugio Triana rechazada.')).toBeTruthy();
    expect(api.of(REJECT)[0]!.body).toEqual({ reason: 'Sin CIF' });
    expect(screen.queryByRole('article')).toBeNull();
  });

  it('should ask before pausing the sign-ups and name who is told', async () => {
    const SET = 'PUT /api/v1/admin/system-flags/signups';
    const gauge = { used: 10, capacity: 300, percent: 3, level: 0 };
    const state = { signups: { paused: false, pausedBy: null }, waiting: 0, mail: gauge };
    const api = fakeApi({
      [ME]: me,
      'GET /api/v1/admin/system-flags': { data: { ...state, disk: gauge } },
      'GET /api/v1/admin/suspensions': { data: [] },
      'POST /api/v1/admin/suspensions': {
        data: {
          id: reportId,
          scope: 'GLOBAL',
          status: 'ACTIVE',
          location: null,
          radiusMeters: null,
          areaLabel: null,
          reason: 'Oleada',
          startsAt: at,
          endsAt: null,
          liftedAt: null,
        },
      },
      [SET]: { status: 204 },
    });
    show('view=switches');

    await press('Parar las altas');
    expect(api.of(SET)).toHaveLength(0);
    await press('Sí, parar las altas');
    expect(await screen.findByText('Altas paradas.')).toBeTruthy();
    expect(api.of(SET)[0]!.body).toEqual({ paused: true });

    await press('Parar los avisos sin cuenta');
    await userEvent.click(screen.getByRole('radio', { name: 'En toda España' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Hasta que lo levante' }));
    await userEvent.type(screen.getByLabelText('Motivo'), 'Oleada');
    await press('Sí, pararlos');

    expect(await screen.findByText('Avisos sin cuenta parados.')).toBeTruthy();
    expect(api.of('POST /api/v1/admin/suspensions')[0]!.body).toEqual({
      scope: 'GLOBAL',
      reason: 'Oleada',
    });
  });

  it('should show the ten figures, and say when there is nothing to measure', async () => {
    const share = { count: 0, total: 0, ratio: null };
    const figures: Metrics = {
      from: at,
      to: at,
      reunions: 3,
      matchPrecision: { count: 1, total: 4, ratio: 0.25 },
      hoursToFirstNotice: { median: null, reports: 0 },
      criticalNotifications: { sent: 5, delivered: 1, opened: 1 },
      anonymousSightings: 7,
      signups: share,
      shelters: { verified: 1, active: 1 },
      adoptions: 0,
      answeredSightings: { ...share, withinHours: 24 },
      outcomeNotified: share,
    };
    const api = fakeApi({ [ME]: me, 'GET /api/v1/admin/metrics': { data: figures } });
    const { container } = show('view=metrics');

    expect(await screen.findByText('25 %')).toBeTruthy();
    expect(screen.getByText('1 de 4')).toBeTruthy();
    expect(screen.getByText('1 entregado, 1 abierto')).toBeTruthy();
    expect(container.querySelectorAll('dt')).toHaveLength(10);
    await userEvent.click(screen.getByRole('radio', { name: 'Todo' }));
    await waitFor(() =>
      expect(api.of('GET /api/v1/admin/metrics').at(-1)!.query.get('from')).toMatch(/^2000/),
    );
  });

  it('should list what was done and lead back to a decided case', async () => {
    fakeApi({
      [ME]: me,
      'GET /api/v1/admin/audit-log': {
        data: [
          {
            id: reportId,
            adminUserId: reportId,
            action: 'CASE_REMOVE',
            targetType: 'SIGHTING',
            targetId: sightingId,
            reason: 'Pide dinero',
            createdAt: at,
          },
        ],
        meta: { nextCursor: null, hasMore: false },
      },
    });
    show('view=log');

    expect(await screen.findByText('Retiró')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Abrir el caso' }).getAttribute('href')).toBe(
      `/es/admin?view=case&kind=SIGHTING&id=${sightingId}`,
    );
  });

  it('should show a change of a verified shelter next to what is public today', async () => {
    const change: Verification = {
      id: reportId,
      status: 'REQUESTED',
      organisationName: 'Refugio Triana',
      organisationKind: 'RESCUE',
      taxId: null,
      address: 'Calle Betis, Sevilla',
      location: { lat: 37.38, lng: -6 },
      contactEmail: 'nuevo@example.test',
      contactPhone: null,
      website: null,
      socialLinks: [],
      rejectionReason: null,
      revocationReason: null,
      shelterId: sightingId,
      createdAt: at,
      resolvedAt: null,
      version: 'as-read',
      current: {
        name: 'Refugio pequeño',
        kind: 'RESCUE',
        publicEmail: 'hola@example.test',
        publicPhone: null,
      },
    };
    const APPROVE = `POST /api/v1/admin/verification-requests/${reportId}/approve`;
    const api = fakeApi({
      [ME]: me,
      'GET /api/v1/admin/verification-requests': { data: [change] },
      [APPROVE]: { data: { ...change, status: 'APPROVED' } },
    });
    show('view=verifications');

    const card = await screen.findByRole('article', { name: 'Refugio pequeño' });
    expect(within(card).getByText('Cambio en una protectora ya verificada')).toBeTruthy();
    expect(within(card).getByText('Refugio pequeño pasa a Refugio Triana')).toBeTruthy();
    expect(within(card).getByText('hola@example.test pasa a nuevo@example.test')).toBeTruthy();
    await press('Aprobar');
    await press('Sí, publicar el cambio');

    expect(await screen.findByText('Cambio de Refugio pequeño publicado.')).toBeTruthy();
    expect(api.of(APPROVE).map((call) => call.body)).toEqual([{ version: 'as-read' }]);
  });

  it('should show what a request says now when it changed while it was read', async () => {
    const asked: Verification = {
      id: reportId,
      status: 'REQUESTED',
      organisationName: 'Refugio Triana',
      organisationKind: 'RESCUE',
      taxId: null,
      address: 'Calle Betis, Sevilla',
      location: { lat: 37.38, lng: -6 },
      contactEmail: 'hola@example.test',
      contactPhone: null,
      website: null,
      socialLinks: [],
      rejectionReason: null,
      revocationReason: null,
      shelterId: null,
      createdAt: at,
      resolvedAt: null,
      version: 'as-read',
    };
    const now = { ...asked, organisationName: 'Protectora Municipal', version: 'rewritten' };
    const APPROVE = `POST /api/v1/admin/verification-requests/${reportId}/approve`;
    const api = fakeApi({
      [ME]: me,
      'GET /api/v1/admin/verification-requests': [{ data: [asked] }, { data: [now] }],
      [APPROVE]: [
        { error: 'CONTENT_CHANGED', status: 409 },
        { data: { ...now, status: 'APPROVED' } },
      ],
    });
    show('view=verifications');

    await screen.findByRole('article', { name: 'Refugio Triana' });
    await press('Aprobar');
    await press('Sí, verificarla');

    const card = await screen.findByRole('article', { name: 'Protectora Municipal' });
    expect(within(card).getByRole('alert').textContent).toContain('Ha cambiado mientras');
    await press('Aprobar');
    await press('Sí, verificarla');

    await waitFor(() => expect(api.of(APPROVE)).toHaveLength(2));
    expect(api.of(APPROVE)[1]!.body).toEqual({ version: 'rewritten' });
  });
});
