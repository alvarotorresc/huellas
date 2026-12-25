'use client';

// The photos of a saved animal or of a report: add, point at the face, remove.
import { Trash } from '@phosphor-icons/react/dist/ssr';
import type { PhotoDto } from '@levy/shared';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { mediaUrl } from '../../api/config';
import { fromDataUrl } from '../../photos/reduce';
import { Button } from '../../ui/Button';
import { FacePointPicker } from '../../ui/FacePointPicker';
import { Spinner } from '../../ui/Spinner';
import { PhotoInput } from '../sighting/PhotoInput';
import { useErrorText } from '../shell/useErrorText';
import { FACE_GUESS } from '../../ui/focal';
import styles from './Animals.module.css';

export const MAX_PHOTOS = 3;

export interface PhotoActions {
  add: (photo: Blob, focal: { x: number; y: number }, key: string) => Promise<PhotoDto>;
  focus: (photoId: string, focal: { x: number; y: number }) => Promise<void>;
  remove: (photoId: string) => Promise<void>;
}

interface Props {
  photos: PhotoDto[];
  actions: PhotoActions;
  onChange: (photos: PhotoDto[]) => void;
  name: string;
}

export function PhotoManager({ photos, actions, onChange, name }: Props) {
  const t = useTranslations('animals');
  const errorText = useErrorText();
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [unsent, setUnsent] = useState<string>();
  /** Sending the same photo again after a failure never adds it twice. */
  const keyRef = useRef<{ photo: string; key: string } | null>(null);

  const attempt = async (action: () => Promise<void>) => {
    setProblem(undefined);
    try {
      await action();
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  const add = async (dataUrl: string) => {
    if (keyRef.current?.photo !== dataUrl) {
      keyRef.current = { photo: dataUrl, key: window.crypto.randomUUID() };
    }
    const { key } = keyRef.current;
    setUploading(true);
    setUnsent(dataUrl);
    await attempt(async () => {
      const added = await actions.add(fromDataUrl(dataUrl), FACE_GUESS, key);
      setUnsent(undefined);
      onChange([...photos, added]);
    });
    setUploading(false);
  };

  return (
    <section className={styles.photos} aria-labelledby="photos-title">
      <h2 id="photos-title">{t('photos')}</h2>
      <p className={styles.hint}>{t('photosHint', { max: MAX_PHOTOS })}</p>
      {photos.map((photo) => (
        <div key={photo.id} className={styles.photo}>
          <FacePointPicker
            src={mediaUrl(photo.urls.medium)}
            name={name}
            value={photo.focal}
            onChange={(focal) => {
              onChange(photos.map((p) => (p.id === photo.id ? { ...p, focal } : p)));
              void attempt(() => actions.focus(photo.id, focal));
            }}
          />
          <Button
            variant="text"
            icon={<Trash weight="bold" aria-hidden="true" />}
            onClick={() =>
              void attempt(async () => {
                await actions.remove(photo.id);
                onChange(photos.filter((p) => p.id !== photo.id));
              })
            }
          >
            {t('removePhoto')}
          </Button>
        </div>
      ))}
      {uploading ? (
        <p className={styles.uploading} role="status">
          <Spinner />
          {t('uploading')}
        </p>
      ) : (
        photos.length < MAX_PHOTOS && (
          <PhotoInput
            title={t('addPhoto')}
            detail={t('photoDetail')}
            onPhoto={(dataUrl) => void add(dataUrl)}
          />
        )
      )}
      <p role="alert" className={styles.error}>
        {problem && `${t('photoFailed')} ${problem}`}
      </p>
      {problem && unsent && (
        <Button variant="secondary" onClick={() => void add(unsent)}>
          {t('retry')}
        </Button>
      )}
    </section>
  );
}
