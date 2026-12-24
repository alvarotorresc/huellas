'use client';

import type { AuthorSighting } from '@huellas/shared';
import { Info, SealCheck, Trash } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ApiError } from '../../api/client';
import {
  closeSighting,
  deleteSightingPhoto,
  ownSighting,
  renewSighting,
  setSightingPhoto,
  updateSighting,
} from '../../api/sightings';
import { commentProblem, contactProblem } from '../../drafts/payload';
import { emptyDraft } from '../../drafts/sighting-draft';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Notice } from '../../ui/Notice';
import { Photo } from '../../ui/Photo';
import { StatusTag } from '../../ui/StatusTag';
import { Switch } from '../../ui/Switch';
import { TextField } from '../../ui/TextField';
import { useAnimalText, useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { useErrorText } from '../shell/useErrorText';
import { ContactFields } from '../sighting/ContactFields';
import { PhotoInput } from '../sighting/PhotoInput';
import { Preview } from '../sighting/Preview';
import { Traits } from '../sighting/Traits';
import { changesOf, editOf } from './changes';
import { TakenToShelter } from './TakenToShelter';
import { Whereabouts } from './Whereabouts';
import { FACE_GUESS } from '../../ui/focal';
import styles from './Manage.module.css';

interface Props {
  sighting: AuthorSighting;
  token: string;
  onChange: (sighting: AuthorSighting) => void;
  /** The session ran out: a new link is needed. */
  onExpired: () => void;
}

type Busy = 'save' | 'photo' | 'close' | 'renew';

/** A date without time, said as people say it. */
const dayOf = (date: string): string =>
  new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(date),
  );

export function EditSighting({ sighting, token, onChange, onExpired }: Props) {
  const t = useTranslations('manage');
  const form = useTranslations('sighting');
  const flow = useTranslations('flow');
  const errorText = useErrorText();
  const animal = useAnimalText();
  const when = useWhen();
  const [edit, setEdit] = useState(() => editOf(sighting));
  const [busy, setBusy] = useState<Busy>();
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const [closing, setClosing] = useState(false);
  const [tried, setTried] = useState(false);

  const can = (field: string) => sighting.editableFields.includes(field);
  const confirmed = sighting.status === 'CONFIRMED';
  const live = confirmed || sighting.status === 'ACTIVE';
  const change = (changes: Partial<typeof edit>) => {
    setMessage('');
    setEdit((old) => ({ ...old, ...changes }));
  };

  /** Runs one change and says how it went. */
  const run = async (what: Busy, work: () => Promise<AuthorSighting>, done: string) => {
    setBusy(what);
    setProblem('');
    setMessage('');
    try {
      const next = await work();
      onChange(next);
      setEdit(editOf(next));
      setMessage(done);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'UNAUTHORIZED') onExpired();
      else setProblem(errorText(error));
    } finally {
      setBusy(undefined);
    }
  };

  const contact = contactProblem({
    ...emptyDraft(),
    phone: edit.phone,
    email: edit.email,
    inCustody: edit.inCustody,
  });
  const missingLocation = edit.inCustody && !edit.currentLocation && can('currentLocation');

  const save = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    const badContact = can('contact') && contact !== null;
    if (badContact || missingLocation || commentProblem(edit.comment)) return;
    const changes = changesOf(sighting, edit);
    if (Object.keys(changes).length === 0) return;
    void run('save', () => updateSighting(sighting.id, changes, token), t('saved'));
  };

  const addPhoto = (_dataUrl: string, blob: Blob) =>
    void run(
      'photo',
      () => setSightingPhoto(sighting.id, blob, FACE_GUESS, token),
      t('photoSaved'),
    );

  const removePhoto = () =>
    void run(
      'photo',
      async () => {
        await deleteSightingPhoto(sighting.id, token);
        return ownSighting(sighting.id, token);
      },
      t('photoDeleted'),
    );

  /** With what is being changed, as it will be read. */
  const shown = { ...edit, species: sighting.species };
  const moment = when.full(sighting.occurredAt, sighting.location);

  const hidden = [
    flow('hiddenPlace'),
    form('hiddenContact'),
    ...(edit.inCustody ? [form('hiddenCurrent')] : []),
  ];

  return (
    <div className={styles.columns}>
      <div className={styles.body}>
        <div className={styles.about}>
          <StatusTag status={sighting.inCustody ? 'inCustody' : 'seen'} sex={sighting.sex} />
          <p className={styles.summary}>{animal.summary(sighting)}</p>
          <p>{t(sighting.inCustody ? 'held' : 'seen', { ...moment })}</p>
          {sighting.links.length > 0 && (
            <p>
              {t('links', {
                names: new Intl.ListFormat('es').format(
                  sighting.links.map((link) => link.reportName ?? link.reportCode),
                ),
              })}
            </p>
          )}
        </div>
        {confirmed && (
          <Notice icon={SealCheck} tone="green">
            <p>{t('confirmed')}</p>
          </Notice>
        )}
        {!live && (
          <Notice icon={Info}>
            <p>{t('closedStatus')}</p>
          </Notice>
        )}
        {/* Whoever has the animal is asked every so often; this answers it. */}
        {live && sighting.inCustody && (
          <Part title={t('stillHere')}>
            <p>
              {sighting.expiresOn && t('stillHereUntil', { date: dayOf(sighting.expiresOn) })}{' '}
              {t('stillHereLead')}
            </p>
            <Button
              inline
              loading={busy === 'renew'}
              loadingLabel={t('saving')}
              onClick={() =>
                void run('renew', () => renewSighting(sighting.id, token), t('renewed'))
              }
            >
              {t('renew')}
            </Button>
          </Part>
        )}
        {/* Above the form: whoever comes from the thanks screen comes for this. */}
        {live && <TakenToShelter sighting={sighting} token={token} />}

        {(sighting.photo || (live && can('photo'))) && (
          <Part title={t('sectionPhoto')}>
            {sighting.photo && (
              <Photo
                {...photoSource(sighting.photo)}
                sensitive={false}
                alt=""
                className={styles.photo}
              />
            )}
            {live && can('photo') && (
              <>
                <PhotoInput
                  title={t(sighting.photo ? 'changePhoto' : 'addPhoto')}
                  onPhoto={addPhoto}
                />
                {sighting.photo && (
                  <Button
                    variant="secondary"
                    inline
                    small
                    loading={busy === 'photo'}
                    icon={<Trash weight="bold" aria-hidden="true" />}
                    onClick={removePhoto}
                  >
                    {t('deletePhoto')}
                  </Button>
                )}
              </>
            )}
          </Part>
        )}

        {live && can('location') && (
          <Part title={t('sectionPlace')}>
            <Whereabouts
              key={`${sighting.occurredAt}-${sighting.exactLocation?.lat}`}
              sighting={sighting}
              busy={busy === 'save'}
              onSave={(changes) =>
                run('save', () => updateSighting(sighting.id, changes, token), t('saved'))
              }
            />
          </Part>
        )}

        {live && (
          <Part title={t('sectionDetails')}>
            <form className={styles.form} onSubmit={save} noValidate>
              {can('inCustody') && !sighting.inCustody && (
                <Switch
                  label={t('custody')}
                  detail={t('custodyDetail')}
                  checked={edit.inCustody}
                  onChange={(inCustody) => change({ inCustody })}
                />
              )}
              {(can('contact') || (edit.inCustody && can('currentLocation'))) && (
                <ContactFields
                  inCustody={edit.inCustody}
                  phone={edit.phone}
                  email={edit.email}
                  currentLocation={edit.currentLocation}
                  onChange={change}
                  problem={tried && can('contact') ? contact : null}
                  missingLocation={tried && missingLocation}
                  contact={can('contact')}
                />
              )}
              {can('comment') && (
                <TextField
                  multiline
                  label={form('comment')}
                  value={edit.comment}
                  maxLength={500}
                  error={commentProblem(edit.comment) ? form('commentContact') : undefined}
                  onChange={(event) => change({ comment: event.target.value })}
                />
              )}
              {can('marksNote') && (
                <TextField
                  multiline
                  label={t('note')}
                  value={edit.marksNote}
                  maxLength={500}
                  onChange={(event) => change({ marksNote: event.target.value })}
                />
              )}
              {can('colors') && <Traits value={edit} onChange={change} />}
              <Button type="submit" inline loading={busy === 'save'} loadingLabel={t('saving')}>
                {t('save')}
              </Button>
            </form>
          </Part>
        )}

        <p role="status" className={styles.done}>
          {message}
        </p>
        <p role="alert" className={styles.problem}>
          {problem}
        </p>

        {live && (
          <Part title={t('sectionClose')}>
            <p>{t('closeExplain')}</p>
            <div className={styles.answers}>
              {closing ? (
                <>
                  <Button
                    inline
                    loading={busy === 'close'}
                    loadingLabel={t('closing')}
                    onClick={() => void run('close', () => closeSighting(sighting.id, token), '')}
                  >
                    {t('closeConfirm')}
                  </Button>
                  <Button variant="secondary" inline onClick={() => setClosing(false)}>
                    {t('closeCancel')}
                  </Button>
                </>
              ) : (
                <Button variant="secondary" inline onClick={() => setClosing(true)}>
                  {t('close')}
                </Button>
              )}
            </div>
          </Part>
        )}
      </div>
      <div className={styles.aside}>
        <Preview
          title={t('preview')}
          status={edit.inCustody ? 'inCustody' : 'seen'}
          sex={edit.sex}
          photo={sighting.photo ? photoSource(sighting.photo) : undefined}
          missingName={flow('missing.species')}
          name={animal.titleOf(shown, edit.inCustody ? 'IN_CUSTODY' : 'SEEN')}
          description={animal.summary(shown)}
          details={animal.details(shown)}
          note={[edit.marksNote, edit.comment].filter(Boolean).join(' ')}
          place={sighting.areaLabel ?? flow('zone')}
          time={when.short(sighting.occurredAt, sighting.location)}
          hidden={hidden}
        />
      </div>
    </div>
  );
}

/** One thing that can be done, on its own card. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <section className={styles.part}>
        <h2>{title}</h2>
        {children}
      </section>
    </Card>
  );
}
