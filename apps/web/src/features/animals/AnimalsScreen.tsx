'use client';

// "My animals": the list and one profile at a time, told apart by the address so
// that the back button of the phone works and the packaged app needs no more pages.
import {
  Camera,
  Cat,
  Clock,
  Dog,
  HandHeart,
  HouseLine,
  LockSimple,
  Plus,
} from '@phosphor-icons/react/dist/ssr';
import type { AnimalDto } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { animals } from '../../api/owner';
import { ButtonLink } from '../../ui/Button';
import { TopBar } from '../../ui/Block';
import { PageHead } from '../../ui/PageHead';
import { Photo } from '../../ui/Photo';
import { ErrorState, LoadingList } from '../../ui/States';
import { StatusTag } from '../../ui/StatusTag';
import { SignedOut } from '../account/SignedOut';
import { SignIn } from '../account/SignIn';
import { useSession } from '../account/useSession';
import { useAnimalText } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { Shell } from '../shell/Shell';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import { AdoptionCode } from './AdoptionCode';
import { AnimalExample } from './AnimalExample';
import { AnimalEditor } from './AnimalEditor';
import styles from './Animals.module.css';

export function AnimalsScreen() {
  const t = useTranslations('animals');
  const routes = useRoutes();
  const router = useRouter();
  const params = useSearchParams();
  const errorText = useErrorText();
  const session = useSession();
  const list = useLoad(session ? animals : null);
  const id = params.get('id');
  const adding = params.has('new');
  const editing = list.data?.find((animal) => animal.id === id);
  const [created, setCreated] = useState<string>();
  const inOne = adding || id !== null;

  const saved = (animal: AnimalDto) => {
    const others = (list.data ?? []).filter((each) => each.id !== animal.id);
    list.set(
      editing ? list.data!.map((a) => (a.id === animal.id ? animal : a)) : [...others, animal],
    );
    if (adding) {
      setCreated(animal.id);
      router.replace(`${routes.animals}?id=${animal.id}`);
    }
  };

  const title = adding
    ? t('newTitle')
    : editing
      ? editing.name
        ? t('editTitle', { name: editing.name })
        : t('editTitleUnnamed')
      : t('title');

  if (session === null) {
    return (
      <Shell current="animals">
        <SignedOut
          title={t('title')}
          lead={t('why')}
          example={<AnimalExample />}
          lively
          gains={{
            title: t('gainsTitle'),
            items: [
              { icon: Clock, text: t('gains.calm') },
              { icon: Camera, text: t('gains.photo') },
              { icon: LockSimple, tone: 'blue', text: t('gains.private') },
              { icon: HandHeart, tone: 'blue', text: t('gains.adopted') },
            ],
          }}
          steps={[t('steps.enter'), t('steps.fill'), t('steps.save')]}
        >
          <SignIn returnTo={routes.animals} note={t('emailNote')} />
        </SignedOut>
      </Shell>
    );
  }

  let body;
  if (list.error && !list.data) {
    body = (
      <ErrorState
        title={t('failed')}
        body={errorText(list.error)}
        retryLabel={t('retry')}
        onRetry={list.reload}
      />
    );
  } else if (!list.data) {
    body = <LoadingList message={t('loading')} count={2} />;
  } else if (adding || editing) {
    body = (
      <AnimalEditor
        key={editing?.id ?? 'new'}
        animal={editing}
        justCreated={editing !== undefined && editing.id === created}
        onSaved={saved}
        onDeleted={() => {
          list.set(list.data!.filter((animal) => animal.id !== id));
          router.replace(routes.animals);
        }}
      />
    );
  } else {
    body = (
      <>
        <AnimalList animals={list.data} />
        <AdoptionCode
          onAdopted={(animal) => {
            list.set([...list.data!.filter((each) => each.id !== animal.id), animal]);
            router.push(`${routes.animals}?id=${animal.id}`);
          }}
        />
      </>
    );
  }

  return (
    <Shell current="animals">
      <PageHead
        title={title}
        before={inOne && <TopBar onBack={() => router.push(routes.animals)} />}
      >
        {inOne ? undefined : t('why')}
      </PageHead>
      <div className={styles.body}>{body}</div>
    </Shell>
  );
}

function AnimalList({ animals }: { animals: AnimalDto[] }) {
  const t = useTranslations('animals');
  const routes = useRoutes();
  const text = useAnimalText();

  return (
    <>
      {animals.length === 0 && <p>{t('empty')}</p>}
      <ul className={styles.list}>
        {animals.map((animal) => {
          const [photo] = animal.photos;
          const Silhouette = animal.species === 'CAT' ? Cat : Dog;
          return (
            <li key={animal.id}>
              <Link href={`${routes.animals}?id=${animal.id}`} className={styles.profile}>
                {photo ? (
                  <Photo {...photoSource(photo)} alt="" className={styles.portrait} />
                ) : (
                  <span className={`${styles.portrait} ${styles.unpictured}`}>
                    <Silhouette weight="fill" aria-hidden="true" />
                  </span>
                )}
                <span className={styles.about}>
                  <span className={styles.name}>{animal.name ?? t('unnamed')}</span>
                  {animal.status === 'LOST' ? (
                    <StatusTag status="lost" sex={animal.sex} />
                  ) : (
                    animal.status === 'AT_HOME' && (
                      <span className={styles.home}>
                        <HouseLine weight="bold" aria-hidden="true" />
                        {t('atHome')}
                      </span>
                    )
                  )}
                  <span className={styles.hint}>
                    {[`${text.summary(animal)}.`, ...text.details(animal)].join(' ')}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <ButtonLink
        inline
        icon={<Plus weight="bold" aria-hidden="true" />}
        href={`${routes.animals}?new=1`}
      >
        {t('add')}
      </ButtonLink>
    </>
  );
}
