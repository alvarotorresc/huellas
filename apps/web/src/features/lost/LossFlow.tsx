'use client';

// Telling that an animal of one's own is lost: from its profile in two taps, or
// from scratch. The account is asked for only when it is time to publish.
import type { AnimalDto, OwnerLostReport, OwnerMatch } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiError } from '../../api/client';
import { animals } from '../../api/owner';
import { readStored } from '../../api/storage';
import { emptyLoss, isStarted, missingStep, newKeys } from '../../drafts/loss-draft';
import type { LossDraft, LossStep } from '../../drafts/loss-draft';
import { useFeedback } from '../../platform/FeedbackContext';
import { OfflineBanner } from '../../ui/States';
import { useSession } from '../account/useSession';
import { valuesOf } from '../animals/fields';
import { FlowFrame, FlowHelp } from '../shell/FlowFrame';
import { useRoutes } from '../shell/routes';
import { useLoad } from '../shell/useLoad';
import { useOnline } from '../shell/useMedia';
import styles from './Lost.module.css';
import { Published } from './Published';
import { Review } from './Review';
import { SendFailure } from './SendFailure';
import { StepAccount } from './StepAccount';
import { StepPhoto } from './StepPhoto';
import { StepPlace } from './StepPlace';
import { StepSpecies } from './StepSpecies';
import { StepTraits } from './StepTraits';
import { StepWho } from './StepWho';
import { useLossDraft } from './useLossDraft';
import { useLossSend } from './useLossSend';
import type { Outcome } from './useLossSend';

/** A draft kept longer than this is not published on its own after signing in. */
const RESUME_MINUTES = 60;

/** The steps that are counted. Signing in, to publish, comes after them. */
const STEPS = ['species', 'photo', 'traits', 'place'] as const;

/** The questions that remain to be asked, in order. */
function stepsOf(draft: LossDraft): LossStep[] {
  if (draft.animalId) {
    const missing = missingStep(draft);
    return ['who', ...(missing === 'place' ? [] : [missing]), 'place', 'account'];
  }
  return ['species', 'photo', 'traits', 'place', 'account'];
}

export function LossFlow() {
  const t = useTranslations('loss');
  const routes = useRoutes();
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();
  const online = useOnline();
  const { vibrate } = useFeedback();
  const { draft, draftRef, update, reset, restored, kept } = useLossDraft();
  const [recovered, setRecovered] = useState(restored);
  const [review, setReview] = useState<{ report: OwnerLostReport; matches: OwnerMatch[] }>();
  const [published, setPublished] = useState<OwnerLostReport>();
  const list = useLoad(session ? animals : null);
  const wanted = params.get('animal');
  const publishedId = params.get('published');
  const frameRef = useRef<HTMLDivElement>(null);

  const onDone = useCallback(
    (outcome: Outcome) => {
      if (outcome.kind === 'review') {
        setReview(outcome);
        return;
      }
      // Forgotten on screen too: what has gone out must never be sent again.
      reset();
      vibrate('success');
      setReview(undefined);
      setPublished(outcome.report);
      router.replace(`${routes.lost}?published=${outcome.report.id}`);
    },
    [router, routes.lost, vibrate, reset],
  );
  const go = useCallback(
    (step: LossStep) => {
      window.history.pushState({ lossStep: step }, '');
      setRecovered(false);
      update({ step });
    },
    [update],
  );

  // What the API says is missing is asked again on its step.
  const onRefused = useCallback(
    ({ code }: ApiError) => {
      if (code === 'UNAUTHORIZED') go('account');
      else if (code === 'REPORT_INCOMPLETE') go(missingStep(draftRef.current));
      else return false;
      return true;
    },
    [go, draftRef],
  );
  const { send, sending, error, clear } = useLossSend({ draftRef, update, onDone, onRefused });

  const pick = useCallback(
    (animal: AnimalDto) => {
      const unfinished = animal.reports.find((report) => report.status === 'DRAFT');
      const next: Partial<LossDraft> = {
        animalId: animal.id,
        values: valuesOf(animal),
        profilePhoto: animal.photos.length > 0,
        photo: undefined,
        reportId: unfinished?.id,
        photoSent: false,
        keys: newKeys(),
      };
      update(next);
      go(missingStep({ ...emptyLoss(), ...next }));
    },
    [go, update],
  );

  // A new loss of somebody signed in starts by asking which of their animals.
  const [signedInBefore] = useState(() => readStored('session') !== null);
  const fresh = !isStarted(draft) && draft.step === 'species' && signedInBefore;
  const [other, setOther] = useState(false);
  const step: LossStep = fresh && !other && list.data?.length !== 0 ? 'who' : draft.step;

  // Coming from a profile: nothing to choose.
  const pickedRef = useRef(false);
  useEffect(() => {
    if (!wanted || pickedRef.current || !list.data) return;
    const animal = list.data.find((each) => each.id === wanted);
    if (!animal || draftRef.current.animalId === wanted) return;
    pickedRef.current = true;
    pick(animal);
  }, [wanted, list.data, draftRef, pick]);

  // Signed in from this step, another tab or the link of the email.
  useEffect(() => {
    if (draft.step !== 'account' || !session) return;
    const recent = Date.now() - draftRef.current.savedAt < RESUME_MINUTES * 60_000;
    if (draftRef.current.wanted && recent) void send();
    else go(draftRef.current.wanted ? 'place' : 'who');
  }, [draft.step, session, send, go, draftRef]);

  // The back button of the phone goes back one question.
  useEffect(() => {
    const moved = (event: PopStateEvent) => {
      const state = event.state as { lossStep?: LossStep } | null;
      clear();
      setReview(undefined);
      update({ step: state?.lossStep ?? stepsOf(draftRef.current)[0]! });
    };
    window.addEventListener('popstate', moved);
    return () => window.removeEventListener('popstate', moved);
  }, [clear, update, draftRef]);

  // Each new question is read out and starts at the top.
  const screen =
    publishedId || published ? 'published' : error ? 'failed' : review ? 'review' : step;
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

  const back = () => {
    const state = window.history.state as { lossStep?: LossStep } | null;
    const steps = stepsOf(draft);
    const at = steps.indexOf(step);
    if (at <= 0) router.push(routes.home);
    else if (state?.lossStep === step) window.history.back();
    else update({ step: steps[at - 1]! });
  };

  const restart = () => {
    clear();
    setReview(undefined);
    setRecovered(false);
    setOther(false);
    reset();
  };

  const common = { draft, update, onBack: back };
  const name = draft.values.name.trim() || t('yourAnimal');
  const publish = () => {
    update({ wanted: true });
    if (session) void send();
    else go('account');
  };

  let content;
  if (publishedId || published) {
    content = <Published id={publishedId ?? published!.id} report={published} />;
  } else if (error) {
    content = (
      <SendFailure
        error={error}
        name={name}
        draft={draft}
        sending={sending}
        onRetry={() => void send()}
        onReview={() => {
          clear();
          setReview(undefined);
          go('place');
        }}
      />
    );
  } else if (review) {
    content = (
      <Review
        report={review.report}
        matches={review.matches}
        onMatches={(matches) => setReview({ ...review, matches })}
        sending={sending === 'publish'}
        onPublish={() => void send(true)}
        onBack={() => setReview(undefined)}
      />
    );
  } else {
    content = (
      <>
        {recovered && step !== 'who' && (
          <p className={styles.recovered} role="status">
            {t('recovered')}
            <button type="button" onClick={restart}>
              {t('restart')}
            </button>
          </p>
        )}
        {step === 'who' && (
          <StepWho
            list={list}
            onBack={() => router.push(routes.home)}
            onPick={pick}
            onOther={() => {
              setOther(true);
              go('species');
            }}
          />
        )}
        {step === 'species' && (
          <StepSpecies
            {...common}
            signedIn={Boolean(session)}
            onSignIn={() => {
              update({ wanted: false });
              go('account');
            }}
            onNext={() => go('photo')}
          />
        )}
        {step === 'photo' && (
          <StepPhoto {...common} onNext={() => go(draft.animalId ? 'place' : 'traits')} />
        )}
        {step === 'traits' && <StepTraits {...common} onNext={() => go('place')} />}
        {step === 'place' && (
          <StepPlace {...common} name={name} sending={sending} onPublish={publish} />
        )}
        {step === 'account' && (
          <StepAccount wanted={draft.wanted} sending={sending} onBack={back} />
        )}
        {kept === 'nothing' && <p className={styles.recovered}>{t('notSaved')}</p>}
      </>
    );
  }

  // What went out, or did not, is no longer a form.
  const asking = screen !== 'published' && screen !== 'failed';
  const steps = STEPS.map((id) => t(`steps.${id}`));
  // From a profile there is less to ask, and it is not always the same.
  const at = review || step === 'account' ? steps.length + 1 : STEPS.indexOf(step as never) + 1;

  return (
    <FlowFrame
      ref={frameRef}
      title={asking ? t('flowTitle') : undefined}
      lead={t('flowLead')}
      steps={
        at > 0 && !draft.animalId
          ? {
              names: steps,
              current: at,
              onStep: review || sending ? undefined : (next) => go(STEPS[next - 1]!),
            }
          : undefined
      }
      aside={
        <FlowHelp
          title={t('helpTitle')}
          more={{ label: t('helpMore'), href: routes.guide('first-hour') }}
        >
          {t('helpBody')}
        </FlowHelp>
      }
    >
      {!online && screen !== 'published' && <OfflineBanner draft />}
      {content}
    </FlowFrame>
  );
}
