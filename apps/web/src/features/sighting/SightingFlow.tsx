'use client';

// Telling that an animal was seen or found, without an account, in four short steps.
import { appConfig, parseCode, formatCode } from '@levy/shared';
import type { CreatedSighting } from '@levy/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { captchaSource } from '../../api/captcha';
import { lostReport } from '../../api/public';
import { clearDraft } from '../../drafts/sighting-draft';
import { Photo } from '../../ui/Photo';
import { useAnimalText, useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { FlowFrame, FlowHelp } from '../shell/FlowFrame';
import { useRoutes } from '../shell/routes';
import { Candidates } from './Candidates';
import { Kind } from './Kind';
import { rememberOwnSighting } from './own';
import { Preview } from './Preview';
import { Recovered } from './Recovered';
import { SendFailure } from './SendFailure';
import { keepSession } from './session';
import styles from './Sighting.module.css';
import { StepAnimal } from './StepAnimal';
import { StepContact } from './StepContact';
import { StepPhoto } from './StepPhoto';
import { StepPlace } from './StepPlace';
import { Thanks } from './Thanks';
import { useDraft } from './useDraft';
import { useSend } from './useSend';

type Result = { created: CreatedSighting; choosing: boolean; linked: boolean };

const STEPS = ['animal', 'place', 'photo', 'contact'] as const;

/** The code in the address, as written on the poster. */
function reportFrom(value: string | null): string | undefined {
  const code = value ? parseCode(value, appConfig.codePrefix) : null;
  return code ? formatCode(code, appConfig.codePrefix) : undefined;
}

/** "I have found" and "I have seen" come in with the first question answered. */
const KINDS: Record<string, boolean> = { found: true, seen: false };

interface About {
  name: string;
  photo?: ReturnType<typeof photoSource>;
}

/** Pressed again on the menu with the form already open, an entry starts it over. */
export function SightingFlow() {
  const kind = KINDS[useSearchParams().get('kind') ?? ''];
  const [last, setLast] = useState(kind);
  const [entry, setEntry] = useState({ kind, visit: 0 });
  if (kind !== last) {
    setLast(kind);
    if (kind !== undefined) setEntry({ kind, visit: entry.visit + 1 });
  }

  return <Flow key={entry.visit} kind={entry.kind} />;
}

function Flow({ kind }: { kind?: boolean }) {
  const t = useTranslations('sighting');
  const flow = useTranslations('flow');
  const text = useAnimalText();
  const when = useWhen();
  const routes = useRoutes();
  const router = useRouter();
  const params = useSearchParams();
  const from = reportFrom(params.get('report'));
  const answered = params.has('kind');
  const { draft, draftRef, update, preset, reset, restored, kept } = useDraft(from, kind);
  /** Asked on its own, before the steps that are counted. */
  const [askingKind, setAskingKind] = useState(draft.inCustody === undefined);
  const askedFirstRef = useRef(askingKind);
  const [recovered, setRecovered] = useState(restored);
  const [result, setResult] = useState<Result | null>(null);
  const [about, setAbout] = useState<About>();
  const [captcha] = useState(() => captchaSource());
  const frameRef = useRef<HTMLDivElement>(null);
  const report = draft.fromReportCode;

  const onSent = useCallback((created: CreatedSighting) => {
    clearDraft();
    keepSession({ sightingId: created.sighting.id, sightingToken: created.sightingToken });
    rememberOwnSighting(created.sighting.id);
    setResult({ created, choosing: created.candidates.length > 0, linked: false });
  }, []);
  const { send, sending, error, clear } = useSend({ draftRef, update, captcha, onSent });

  const go = useCallback(
    (step: number) => {
      window.history.pushState({ sightingStep: step }, '');
      setRecovered(false);
      update({ step });
    },
    [update],
  );

  // Who it is about, and what kind of animal it is, when it starts from a page.
  useEffect(() => {
    if (!report) return;
    const controller = new AbortController();
    lostReport(report, { signal: controller.signal }).then(
      (found) => {
        if (found.state !== 'OPEN') return;
        const [photo] = found.photos;
        setAbout({
          name: found.name ?? found.code,
          photo: photo && photoSource(photo, 'thumb'),
        });
        if (draftRef.current.species) return;
        update({ species: found.species });
        // With both answers given there is nothing to ask on the first step.
        if (kind !== undefined) go(2);
      },
      () => {
        // The sighting can be told without it.
      },
    );
    return () => controller.abort();
  }, [report, draftRef, update, kind, go]);

  // Once read, the answer leaves the address: from here on, what counts is what is
  // changed here, also after reloading.
  const plain = from ? routes.seenReport(from) : routes.sighting;
  useEffect(() => {
    if (answered) router.replace(plain, { scroll: false });
  }, [answered, plain, router]);

  // The invisible check starts before it is needed, so that sending does not wait.
  useEffect(() => {
    if (draft.step >= 3 && !result) captcha.prepare();
  }, [draft.step, result, captcha]);

  // The back button of the phone goes back one question.
  useEffect(() => {
    const moved = (event: PopStateEvent) => {
      const state = event.state as { sightingStep?: number } | null;
      clear();
      setAskingKind(!state?.sightingStep && askedFirstRef.current);
      update({ step: state?.sightingStep ?? 1 });
    };
    window.addEventListener('popstate', moved);
    return () => window.removeEventListener('popstate', moved);
  }, [clear, update]);

  // Each new question is read out and starts at the top.
  const screen = result
    ? result.choosing
      ? 'candidates'
      : 'thanks'
    : error
      ? 'failed'
      : askingKind
        ? 'kind'
        : draft.step;
  const shownRef = useRef(screen);
  useEffect(() => {
    if (shownRef.current === screen) return;
    shownRef.current = screen;
    const heading = frameRef.current?.querySelector('h1, h2');
    if (heading instanceof HTMLElement) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
  }, [screen]);

  const chooseKind = (inCustody: boolean) => {
    setAskingKind(false);
    preset({ inCustody });
    // From a page the kind of animal is known: there is nothing to ask on the first step.
    go(report && draft.species ? 2 : 1);
  };

  const back = () => {
    const state = window.history.state as { sightingStep?: number } | null;
    if (state?.sightingStep === draft.step) window.history.back();
    else update({ step: draft.step - 1 });
  };

  const restart = () => {
    clear();
    setResult(null);
    setRecovered(false);
    setAskingKind(true);
    askedFirstRef.current = true;
    reset(from);
  };

  const step = { draft, update, onBack: back };
  const inCustody = draft.inCustody ?? false;
  const entry = inCustody ? 'found' : 'seen';
  /** What the web would say of it, with what there is. */
  const shown = { ...draft, species: draft.species ?? 'DOG' };
  const notice = (
    <>
      {about && report && (
        <p className={styles.about}>
          {about.photo && <Photo {...about.photo} alt="" />}
          <span>
            {t('about', { name: about.name })}{' '}
            <Link href={routes.report(report)}>{t('aboutBack')}</Link>
          </span>
        </p>
      )}
      {recovered && <Recovered onRestart={restart} />}
    </>
  );

  let content;
  if (result) {
    content = result.choosing ? (
      <Candidates
        created={result.created}
        onDone={(linked) => setResult({ ...result, choosing: false, linked })}
      />
    ) : (
      <Thanks created={result.created} linked={result.linked} onAnother={restart} />
    );
  } else if (error) {
    content = (
      <SendFailure
        error={error}
        sending={sending}
        onRetry={() => void send()}
        onReview={(to) => {
          clear();
          go(to);
        }}
        onSendWithoutPhoto={() => {
          update({ photo: undefined });
          void send();
        }}
        onSendAnother={() => {
          update({ key: undefined });
          void send();
        }}
        onDiscard={() => {
          restart();
          router.push(routes.home);
        }}
      />
    );
  } else if (askingKind) {
    content = <Kind notice={notice} onChoose={chooseKind} />;
  } else {
    content = (
      <>
        {draft.step > 1 && recovered && notice}
        {draft.step === 1 && (
          <StepAnimal
            notice={notice}
            species={draft.species}
            inCustody={inCustody}
            onSpecies={(species) => update({ species })}
            onKind={(next) => preset({ inCustody: next })}
            onNext={() => go(2)}
          />
        )}
        {draft.step === 2 && <StepPlace {...step} onNext={() => go(3)} />}
        {draft.step === 3 && <StepPhoto {...step} onNext={() => go(4)} />}
        {draft.step === 4 && <StepContact {...step} sending={sending} onSend={() => void send()} />}
        {kept === 'nothing' && <p className={styles.unsaved}>{t('notSaved')}</p>}
      </>
    );
  }

  const asking = !result && !error && !askingKind;
  return (
    <FlowFrame
      ref={frameRef}
      wide={askingKind || result !== null}
      tabs={askingKind || result !== null}
      current="sighting"
      title={asking ? t(`flowTitle.${entry}`) : undefined}
      lead={t(`flowLead.${entry}`)}
      steps={{
        names: STEPS.map((id) => t(`steps.${id}`)),
        current: draft.step,
        onStep: sending ? undefined : go,
      }}
      aside={
        <>
          <Preview
            status={inCustody ? 'inCustody' : 'seen'}
            sex={draft.sex}
            photo={draft.photo && { ...draft.photo, src: draft.photo.dataUrl }}
            missingName={flow('missing.species')}
            {...(draft.species && {
              name: text.titleOf(shown, inCustody ? 'IN_CUSTODY' : 'SEEN'),
              description: text.summary(shown),
            })}
            details={text.details(shown)}
            note={draft.comment.trim()}
            place={draft.location && (draft.location.areaLabel ?? flow('zone'))}
            time={
              draft.occurredAt
                ? when.short(draft.occurredAt, draft.location)
                : draft.step > 1 && draft.timeChoice !== 'other'
                  ? t(`time.${draft.timeChoice}`)
                  : undefined
            }
            hidden={[
              flow('hiddenPlace'),
              t('hiddenContact'),
              ...(inCustody ? [t('hiddenCurrent')] : []),
              ...(draft.chipNumber.trim() ? [flow('hiddenChip')] : []),
            ]}
          />
          <FlowHelp
            title={t(`help.${STEPS[draft.step - 1]!}.title`)}
            more={{ label: t('helpMore'), href: routes.guide('found') }}
          >
            {t(`help.${STEPS[draft.step - 1]!}.body`)}
          </FlowHelp>
        </>
      }
    >
      {content}
    </FlowFrame>
  );
}
