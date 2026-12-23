import { previewImage } from '../../../../features/report/preview-image';

export function GET(_request: Request, context: { params: Promise<{ code: string }> }) {
  return context.params.then(({ code }) => previewImage(code));
}
