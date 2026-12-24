import { appConfig } from '@huellas/shared';
import { NotFoundView } from '../../features/not-found/NotFoundView';

export default function PageNotFound() {
  return (
    <>
      <title>{appConfig.displayName}</title>
      <NotFoundView />
    </>
  );
}
