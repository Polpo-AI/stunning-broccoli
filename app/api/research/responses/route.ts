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
  return createResearchIntake(config, new ResearchStoreClient(config), notification => after(() => sendResearchNotification(mail, notification).then(() => undefined))).response(request);
}
