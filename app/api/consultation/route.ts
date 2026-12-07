import { readConfig } from '@/lib/consultation/server-config';
import { LeadStore } from '@/lib/consultation/store';
import { intake } from '@/lib/consultation/intake';
import { sitemapEntries } from '@/lib/site-index';
// Pagine reali del sito: solo questi percorsi possono comparire nella provenienza di una richiesta.
const knownPaths=new Set(sitemapEntries().map(entry=>entry.path||'/'));
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(request:Request){const config=readConfig();return intake(request,config,new LeadStore(config),undefined,knownPaths);}
