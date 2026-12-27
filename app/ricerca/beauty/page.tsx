import '../giocatori/aurora.css';
import '../circoli/club.css';
import './beauty.css';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Survey from '@/components/research/Survey';
import { researchPublicEnabled } from '@/lib/research/availability';
import { collectionEnabled, readResearchConfig } from '@/lib/research/server-config';
export const metadata: Metadata = {
  title: 'Il lavoro dietro ogni appuntamento',
  description: 'Questionario di ricerca Polpo AI per centri estetici, saloni e attività del settore beauty.',
};
export const dynamic = 'force-dynamic';
export default function BeautySurvey() { if (!researchPublicEnabled(process.env, 'beauty')) notFound(); return <Survey audience="beauty" collectionEnabled={collectionEnabled(readResearchConfig(), 'beauty')} />; }
