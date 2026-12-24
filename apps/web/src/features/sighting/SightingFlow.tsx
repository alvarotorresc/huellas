'use client';

// Telling that an animal was seen, without an account, in four short steps.
import { appConfig, parseCode, formatCode } from '@huellas/shared';
import type { CreatedSighting } from '@huellas/shared';
import { Dog } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { captchaSource } from '../../api/captcha';
import { lostReport } from '../../api/public';
import { clearDraft } from '../../drafts/sighting-draft';
import { AnswerChip } from '../../ui/Block';
import { Photo } from '../../ui/Photo';
import { photoSource } from '../animal/photo';
import { FlowFrame, FlowHelp } from '../shell/FlowFrame';
import { useRoutes } from '../shell/routes';
import { Candidates } from './Candidates';
import { SendFailure } from './SendFailure';
import { rememberOwnSighting } from './own';
import { keepSession } from './session';
import styles from './Sighting.module.css';
import { StepContact } from './StepContact';
import { StepCustody } from './StepCustody';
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

interface About {
  name: string;
  photo?: ReturnType<typeof photoSource>;
}

export function SightingFlow() {
  const t = useTranslations('sighting');
  const routes = useRoutes();
  const router = useRouter();
  const from = reportFrom(useSearchParams().get('report'));
  const { draft, draftRef, update, reset, restored, kept } = useDraft(from);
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
        if (!draftRef.current.species) update({ species: found.species });
      },
      () => {
        // The sighting can be told without it.
      },
    );
    return () => controller.abort();
  }, [report, draftRef, update]);

  // The invisible check starts before it is needed, so that sending does not wait.
  useEffect(() => {
    if (draft.step >= 3 && !result) captcha.prepare();
  }, [draft.step, result, captcha]);

  // The back button of the phone goes back one question.
  useEffect(() => {
    const moved = (event: PopStateEvent) => {
      const state = event.state as { sightingStep?: number } | null;
      clear();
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

  const go = (step: number) => {
    window.history.pushState({ sightingStep: step }, '');
    setRecovered(false);
    update({ step });
  };

  const back = () => {
    const state = window.history.state as { sightingStep?: number } | null;
    if (draft.step === 1) router.push(report ? routes.report(report) : routes.home);
    else if (state?.sightingStep === draft.step) window.history.back();
    else update({ step: draft.step - 1 });
  };

  const restart = () => {
    clear();
    setResult(null);
    setRecovered(false);
    reset(from);
  };

  const step = { draft, update, onBack: back };
  const notice = (
    <div className={styles.notices}>
      {about && (
        <AnswerChip
          media={about.photo ? <Photo {...about.photo} alt="" /> : <Dog weight="fill" />}
          label={t('about', { name: about.name })}
          onClick={() => report && router.push(routes.report(report))}
        />
      )}
      {recovered && (
        <p className={styles.recovered} role="status">
          {t('recovered')}
          <button type="button" onClick={restart}>
            {t('restart')}
          </button>
        </p>
      )}
    </div>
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
  } else {
    content = (
      <>
        {draft.step > 1 && recovered && notice}
        {draft.step === 1 && <StepCustody {...step} notice={notice} onNext={() => go(2)} />}
        {draft.step === 2 && <StepPlace {...step} onNext={() => go(3)} />}
        {draft.step === 3 && <StepPhoto {...step} onNext={() => go(4)} />}
        {draft.step === 4 && <StepContact {...step} sending={sending} onSend={() => void send()} />}
        {kept === 'nothing' && <p className={styles.recovered}>{t('notSaved')}</p>}
      </>
    );
  }

  return (
    <FlowFrame
      ref={frameRef}
      title={result || error ? undefined : t('flowTitle')}
      lead={t('flowLead')}
      steps={{ names: STEPS.map((id) => t(`steps.${id}`)), current: draft.step, onStep: go }}
      aside={
        <FlowHelp
          title={t('helpTitle')}
          more={{ label: t('helpMore'), href: routes.guide('found') }}
        >
          {t('helpBody')}
        </FlowHelp>
      }
    >
      {content}
    </FlowFrame>
  );
}
