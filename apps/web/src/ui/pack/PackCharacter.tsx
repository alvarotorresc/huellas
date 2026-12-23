'use client';

// Where these animals never appear is written in README.md, next to this file.
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { enter, EASE_SPRING } from '../motion';
import { DRAWINGS } from './drawings';
import type { PackCharacterName } from './drawings';
import styles from './PackCharacter.module.css';

export type PackMood = 'calm' | 'attentive' | 'happy' | 'asleep';

/** How long after appearing an animal blinks, once. */
const BLINK_AFTER_MS = 1300;
const BLINK_MS = 130;

interface Props {
  character: PackCharacterName;
  mood?: PackMood;
  /** Where it looks, from -1 to 1 on each axis: towards what there is to tap. */
  look?: readonly [number, number];
  /** Extra length of the dachshund's back, in drawing units. */
  stretch?: number;
  /** Comes up from below the edge it stands on, once, when it appears. */
  peek?: boolean;
  peekDelay?: number;
  blink?: boolean;
  /** Only for places that present the pack itself; elsewhere it is decoration. */
  named?: boolean;
  className?: string;
}

export function PackCharacter({
  character,
  mood = character === 'loafcat' ? 'asleep' : 'calm',
  look = [0, 0],
  stretch = 0,
  peek = false,
  peekDelay = 0,
  blink = false,
  named = false,
  className,
}: Props) {
  const t = useTranslations('pack');
  const ref = useRef<SVGSVGElement>(null);
  const clipId = useId();
  const [blinking, setBlinking] = useState(false);
  const { width, draw } = DRAWINGS[character];

  useEffect(() => {
    if (peek) {
      enter(
        ref.current,
        { transform: 'translateY(100%)' },
        { duration: 420, easing: EASE_SPRING, delay: peekDelay },
      );
    }
  }, [peek, peekDelay]);

  useEffect(() => {
    if (!blink) return;
    let reopen: ReturnType<typeof setTimeout> | undefined;
    const close = setTimeout(() => {
      setBlinking(true);
      reopen = setTimeout(() => setBlinking(false), BLINK_MS);
    }, BLINK_AFTER_MS);
    return () => {
      clearTimeout(close);
      clearTimeout(reopen);
    };
  }, [blink]);

  return (
    <svg
      ref={ref}
      className={[styles.pet, className].filter(Boolean).join(' ')}
      viewBox={`0 0 ${width + stretch} 200`}
      style={{ '--look-x': look[0], '--look-y': look[1] } as CSSProperties}
      data-pack={character}
      data-character={character}
      data-mood={mood}
      data-blinking={blinking || undefined}
      {...(named
        ? { role: 'img', 'aria-label': t(`${character}.name`) }
        : { 'aria-hidden': true, focusable: false })}
    >
      {draw({ id: clipId, stretch })}
    </svg>
  );
}
