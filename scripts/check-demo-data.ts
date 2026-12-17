import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import { fetchLiveDemoPeople } from '../src/lib/demo-people';

async function checkDemoData() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.'
    );
  }

  const host = new URL(url).host;
  console.info(`Target Supabase host: ${host}`);
  console.info(`DEMO_MODE=${process.env.DEMO_MODE ?? 'unset'}`);

  const result = await fetchLiveDemoPeople();

  if (result.people.length === 0) {
    console.info('seed has not run on this database');
  }

  console.info(
    JSON.stringify(
      {
        host: result.host,
        counts: result.counts,
        people: result.people,
      },
      null,
      2
    )
  );
}

checkDemoData().catch((err) => {
  console.error('demo:check failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
