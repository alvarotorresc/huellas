import { sightingPicture } from '../../../../../features/preview/responses';

export function GET(_request: Request, context: { params: Promise<{ sighting: string }> }) {
  return context.params.then(({ sighting }) => sightingPicture(sighting));
}
