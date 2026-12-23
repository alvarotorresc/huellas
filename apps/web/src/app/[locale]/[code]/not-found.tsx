import { DEFAULT_LOCALE, PUBLIC_PAGE_TEXTS } from '@huellas/shared';
import { NotAvailable } from '../../../features/report/ReportView';

export default function ReportNotFound() {
  return (
    <>
      <title>{PUBLIC_PAGE_TEXTS[DEFAULT_LOCALE].notAvailable.title}</title>
      <NotAvailable />
    </>
  );
}
