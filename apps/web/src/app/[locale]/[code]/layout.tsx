import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { codeOfPath } from '../../../features/report/load';

interface Props {
  children: ReactNode;
  params: Promise<{ locale: string; code: string }>;
}

// Any word falls on this route. Only something written like a code of a poster is
// asked about as a report: the rest is a page that does not exist, and is told so.
export default async function CodeLayout({ children, params }: Props) {
  if (!codeOfPath((await params).code)) notFound();
  return children;
}
