'use client';

import { MagnifyingGlassPlus, X } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { IconButton } from './Button';
import { Photo } from './Photo';
import type { PhotoSource } from './Photo';
import styles from './PhotoCompare.module.css';
import { Segmented } from './Segmented';

export interface Compared extends PhotoSource {
  alt: string;
  /** Short name of the side: the animal's, or "El aviso". */
  title: string;
  detail: string;
}

/** The photo of the report and the one of the sighting, side by side. */
export function PhotoCompare({ photos }: { photos: readonly [Compared, Compared] }) {
  const t = useTranslations('photo');
  const [open, setOpen] = useState<number | null>(null);

  return (
    <>
      <div className={styles.pair}>
        {photos.map((photo, index) => (
          <figure key={photo.title}>
            <button
              type="button"
              className={styles.zoom}
              onClick={() => setOpen(index)}
              aria-label={t('zoom', { name: photo.alt })}
            >
              <Photo {...photo} alt="" className={styles.photo} priority />
              <span className={styles.glass} aria-hidden="true">
                <MagnifyingGlassPlus weight="bold" />
              </span>
            </button>
            <figcaption>
              {photo.title}
              <span>{photo.detail}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      {open !== null && (
        <PhotoViewer photos={photos} initial={open} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

interface ViewerProps {
  photos: readonly Compared[];
  initial?: number;
  onClose: () => void;
}

/** How far or how fast a swipe has to be to change photo. */
const SWIPE_PX = 80;
const SWIPE_PX_PER_MS = 0.3;

export function PhotoViewer({ photos, initial = 0, onClose }: ViewerProps) {
  const t = useTranslations('photo');
  const common = useTranslations('common');
  const [index, setIndex] = useState(initial);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; time: number } | null>(null);
  const current = photos[index] ?? photos[0];

  // The viewer leaves the page when it closes: the focus goes back to whatever
  // opened it.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
    return () => opener?.focus();
  }, []);

  const start = (event: PointerEvent) => {
    dragRef.current = { x: event.clientX, time: event.timeStamp };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const move = (event: PointerEvent) => {
    if (!dragRef.current || !trackRef.current) return;
    const offset = event.clientX - dragRef.current.x;
    const past = (index === 0 && offset > 0) || (index === photos.length - 1 && offset < 0);
    trackRef.current.style.transition = 'none';
    trackRef.current.style.transform = `translateX(calc(${-100 * index}% + ${past ? offset * 0.3 : offset}px))`;
  };

  const end = (event: PointerEvent) => {
    if (!dragRef.current || !trackRef.current) return;
    const offset = event.clientX - dragRef.current.x;
    const speed = Math.abs(offset) / Math.max(1, event.timeStamp - dragRef.current.time);
    dragRef.current = null;
    let next = index;
    if (Math.abs(offset) > SWIPE_PX || (Math.abs(offset) > 10 && speed > SWIPE_PX_PER_MS)) {
      next = Math.max(0, Math.min(photos.length - 1, index - Math.sign(offset)));
    }
    trackRef.current.style.transition = '';
    trackRef.current.style.transform = `translateX(${-100 * next}%)`;
    setIndex(next);
  };

  return (
    <dialog ref={dialogRef} className={styles.viewer} aria-label={t('compare')} onClose={onClose}>
      <div className={styles.inner}>
        <div className={styles.bar}>
          <IconButton label={common('close')} onClick={onClose}>
            <X weight="bold" aria-hidden="true" />
          </IconButton>
          <p className={styles.caption} aria-live="polite">
            {current?.alt}
          </p>
        </div>
        <div
          className={styles.window}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        >
          <div
            ref={trackRef}
            className={styles.track}
            style={{ transform: `translateX(${-100 * index}%)` }}
          >
            {photos.map((photo, position) => (
              <div key={photo.title} aria-hidden={position !== index}>
                <Photo {...photo} alt={photo.alt} className={styles.big} priority />
              </div>
            ))}
          </div>
        </div>
        <div className={styles.which}>
          <Segmented
            label={t('which')}
            options={photos.map((photo, position) => ({
              value: String(position),
              label: photo.title,
            }))}
            value={String(index)}
            onChange={(value) => setIndex(Number(value))}
          />
        </div>
      </div>
    </dialog>
  );
}
