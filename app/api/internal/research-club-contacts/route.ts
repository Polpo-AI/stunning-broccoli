import { exportClubContacts } from '@/lib/research/hub-export';
import { ResearchStoreClient } from '@/lib/research/intake';
import { readResearchConfig } from '@/lib/research/server-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const config = readResearchConfig();
  const store = config.databaseUrl && config.databaseKey ? new ResearchStoreClient(config) : null;
  return exportClubContacts(request, process.env.RESEARCH_HUB_EXPORT_SECRET || '', store);
}
