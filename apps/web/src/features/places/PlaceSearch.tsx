'use client';

// Finding a place by writing it. The suggestions are buttons under the field, so
// that a keyboard and a screen reader reach them like anything else.
import type { GeocodingSuggestion } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { suggestPlaces } from '../../api/public';
import { TextField } from '../../ui/TextField';
import { useErrorText } from '../shell/useErrorText';
import styles from './PlaceSearch.module.css';

const MIN_LENGTH = 3;
const PAUSE_MS = 400;

interface Props {
  onPick: (place: GeocodingSuggestion) => void;
  label?: string;
  placeholder?: string;
  /** Takes over the text when it is something else than an address. */
  intercept?: (text: string) => ReactNode;
  /** Called when Enter is pressed on what `intercept` took. */
  onEnter?: (text: string) => void;
  /** What is written, for a screen that also looks for it in what it shows. */
  onText?: (text: string) => void;
  className?: string;
}

interface Found {
  text: string;
  places?: GeocodingSuggestion[];
  failure?: unknown;
}

export function PlaceSearch({
  onPick,
  label,
  placeholder,
  intercept,
  onEnter,
  onText,
  className,
}: Props) {
  const t = useTranslations('place');
  const errorText = useErrorText();
  const [text, setText] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const query = text.trim();
  const other = intercept?.(query);
  const searchable = !other && query.length >= MIN_LENGTH;
  const current = found?.text === query ? found : null;
  const listRef = useRef<HTMLUListElement>(null);

  // On a phone they come out under the bar at the bottom, or under the keyboard.
  useEffect(() => {
    listRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [found]);

  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      suggestPlaces(query, { signal: controller.signal }).then(
        (places) => setFound({ text: query, places }),
        (failure: unknown) => {
          if (!controller.signal.aborted) setFound({ text: query, failure });
        },
      );
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, searchable]);

  const write = (next: string) => {
    setText(next);
    onText?.(next.trim());
  };

  const pick = (place: GeocodingSuggestion) => {
    write('');
    setFound(null);
    onPick(place);
  };

  return (
    <div className={[styles.search, className].filter(Boolean).join(' ')}>
      <TextField
        type="search"
        label={label ?? t('search')}
        placeholder={placeholder ?? t('placeholder')}
        value={text}
        autoComplete="off"
        enterKeyHint="search"
        onChange={(event) => write(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          if (other) onEnter?.(query);
          else if (current?.places?.[0]) pick(current.places[0]);
        }}
        pending={searchable && !current ? t('searching') : undefined}
        error={current?.failure ? errorText(current.failure) : undefined}
      />
      {other}
      <p className="visually-hidden" role="status">
        {current?.places && t('results', { count: current.places.length })}
      </p>
      {searchable && current?.places && (
        <>
          {current.places.length === 0 ? (
            <p className={styles.none}>{t('none')}</p>
          ) : (
            <ul ref={listRef} className={styles.list}>
              {current.places.map((place) => (
                <li key={`${place.label} ${place.lat} ${place.lng}`}>
                  <button type="button" onClick={() => pick(place)}>
                    {place.label}
                    {place.areaLabel && !place.label.includes(place.areaLabel) && (
                      <span>{place.areaLabel}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className={styles.source}>{t('attribution')}</p>
        </>
      )}
    </div>
  );
}
