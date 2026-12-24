import { shelterPicture } from '../../../../../features/preview/responses';

export function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return context.params.then(({ id }) => shelterPicture(id));
}
