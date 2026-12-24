'use client';

import { HandTap } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { useFeedback } from '../platform/FeedbackContext';
import styles from './FacePointPicker.module.css';
import { centredCrop, FACE_GUESS, pointInBox, pointInPicture } from './focal';
import type { Focal, Size } from './focal';
import { enter } from './motion';

const STEP = 0.02;
const BIG_STEP = 0.1;

const PREVIEWS = [
  { shape: 'round', width: 64, height: 64, zoom: 2.1 },
  { shape: 'wide', width: 92, height: 64, zoom: 1.7 },
] as const;

interface Props {
  src: string;
  name: string;
  value: Focal | null;
  onChange: (value: Focal) => void;
}

/** "Touch their face": every crop of the photo is made around that point. */
export function FacePointPicker({ src, name, value, onChange }: Props) {
  const t = useTranslations('photo');
  const { vibrate } = useFeedback();
  const [box, setBox] = useState<Size | null>(null);
  const [picture, setPicture] = useState<Size | null>(null);
  const [touched, setTouched] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);
  const helpId = useId();

  useEffect(() => {
    const element = buttonRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setBox({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const loaded = (image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth && !picture) {
      setPicture({ width: image.naturalWidth, height: image.naturalHeight });
    }
  };

  // While the circle is only a guess, the photo asks for the tap. It does not
  // hold anybody back: whoever goes on keeps the guess.
  const asking = !touched && value?.x === FACE_GUESS.x && value.y === FACE_GUESS.y;
  const ready = Boolean(box && picture);
  useEffect(() => {
    // Once, to be seen: the circle settles on the photo.
    if (ready) enter(ringRef.current, { transform: 'scale(1.6)', opacity: 0 }, { duration: 450 });
  }, [ready]);

  const choose = (next: Focal) => {
    setTouched(true);
    onChange(next);
    vibrate('tap');
    enter(ringRef.current, { transform: 'scale(1.18)', opacity: 0 }, { duration: 200 });
  };

  const click = (event: MouseEvent<HTMLButtonElement>) => {
    // A click from the keyboard has no position: it keeps what there is.
    if (event.detail === 0 || !picture) {
      choose(value ?? FACE_GUESS);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    choose(
      pointInPicture(
        { x: event.clientX - rect.left, y: event.clientY - rect.top },
        { width: rect.width, height: rect.height },
        picture,
      ),
    );
  };

  const key = (event: KeyboardEvent) => {
    const direction: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const move = direction[event.key];
    if (!move) return;
    event.preventDefault();
    const step = event.shiftKey ? BIG_STEP : STEP;
    const from = value ?? FACE_GUESS;
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    setTouched(true);
    onChange({ x: clamp(from.x + move[0] * step), y: clamp(from.y + move[1] * step) });
  };

  const at = value && box && picture ? pointInBox(value, box, picture) : null;

  return (
    <div className={styles.picker}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.photo}
        aria-label={t('pointLabel', { name })}
        aria-describedby={helpId}
        onClick={click}
        onKeyDown={key}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a local file being uploaded */}
        <img
          ref={loaded}
          src={src}
          alt=""
          draggable={false}
          onLoad={(event) => loaded(event.currentTarget)}
        />
        {at && <span ref={ringRef} className={styles.ring} style={{ left: at.x, top: at.y }} />}
        {asking && (
          // The button is already named "touch their face".
          <span className={styles.ask} aria-hidden="true">
            <HandTap weight="fill" />
            {t('ask')}
          </span>
        )}
      </button>
      <span id={helpId} className="visually-hidden">
        {t('pointKeyboard')}
      </span>
      <p className="visually-hidden" role="status">
        {value && t('pointMoved', { x: Math.round(value.x * 100), y: Math.round(value.y * 100) })}
      </p>
      {value && picture && (
        <div className={styles.previews}>
          {PREVIEWS.map(({ shape, width, height, zoom }) => {
            const crop = centredCrop(value, { width, height }, picture, zoom);
            return (
              <span
                key={shape}
                className={styles[shape]}
                aria-hidden="true"
                style={{
                  width,
                  height,
                  backgroundImage: `url("${src}")`,
                  backgroundSize: `${crop.width}px ${crop.height}px`,
                  backgroundPosition: `${crop.left}px ${crop.top}px`,
                }}
              />
            );
          })}
          <span className={styles.caption}>{t(asking ? 'previewGuess' : 'preview')}</span>
        </div>
      )}
    </div>
  );
}
