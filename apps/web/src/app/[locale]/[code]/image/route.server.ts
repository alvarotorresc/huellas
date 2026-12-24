import { reportPicture } from '../../../../features/preview/responses';

export function GET(_request: Request, context: { params: Promise<{ code: string }> }) {
  return context.params.then(({ code }) => reportPicture(code));
}
