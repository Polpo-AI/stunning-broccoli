import { after } from 'next/server';
import { createResearchIntake, ResearchStoreClient } from '@/lib/research/intake';
import { readResearchMailConfig, sendResearchNotification } from '@/lib/research/notify';
import { readResearchConfig } from '@/lib/research/server-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  const config = readResearchConfig();
  const mail = readResearchMailConfig();
  // The email leaves after the 202 reply, so the participant never waits on Resend.
  const store = new ResearchStoreClient(config);
  const allowed = () => store.rpc<boolean>('research_notification_allowed', {}).then(value => value === true);
  return createResearchIntake(config, store, notification => after(() => sendResearchNotification(mail, notification, allowed).then(() => undefined))).response(request);
}
