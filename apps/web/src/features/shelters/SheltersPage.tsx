'use client';

// One address for the directory, for a shelter inside the packaged app and for an
// animal reached by its code.
import { useSearchParams } from 'next/navigation';
import { DirectoryScreen } from './DirectoryScreen';
import { AdoptionByCode, ShelterByQuery } from './ShelterByQuery';

export function SheltersPage() {
  const params = useSearchParams();
  const animal = params.get('animal');
  const id = params.get('id');

  if (animal) return <AdoptionByCode code={animal} />;
  if (id) return <ShelterByQuery id={id} />;
  return <DirectoryScreen />;
}
