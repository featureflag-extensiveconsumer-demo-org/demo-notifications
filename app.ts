import * as LaunchDarkly from '@launchdarkly/node-server-sdk';
import { batchSize, contextForTraffic, type Multi } from './traffic.ts';

const repository = 'demo-notifications';
const release = 'v001';
const flags: string[] = ["demo-email-notifications-v2","demo-profile-preferences","demo-sms-notifications"];

let stopRequested = false;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const profile = (() => {
  const index = process.argv.indexOf('--profile');
  const value = index > 0 ? process.argv[index + 1] : process.env.DEMO_ENVIRONMENT;
  if (!value || !['production', 'staging', 'test', 'dev'].includes(value)) throw new Error('A valid --profile is required.');
  return value;
})();

async function batch(client: LaunchDarkly.LDClient, firstIndex: number, openedAt: number): Promise<number> {
  const count = batchSize(profile, new Date());
  const perFlag: Record<string, { true: number; false: number }> = {};
  const clusters: Record<string, number> = {};
  for (const flag of flags) perFlag[flag] = { true: 0, false: 0 };
  let attempted = 0;
  for (let item = 0; item < count && !stopRequested; item += 1) {
    const context: Multi = contextForTraffic(repository, profile, firstIndex + item, process.env.DEMO_GENERATION_ID || 'untracked');
    for (const flag of flags) {
      const value = await client.boolVariation(flag, context as never, false);
      perFlag[flag][value ? 'true' : 'false'] += 1;
      attempted += 1;
    }
    clusters[context.cluster.key] = (clusters[context.cluster.key] || 0) + 1;
  }
  let flush = 'ok';
  try { await client.flush(); } catch { flush = 'failed'; }
  console.log(JSON.stringify({ type: 'traffic-batch', repository, release, flags, perFlag, profile, generation: process.env.DEMO_GENERATION_ID || 'untracked', contexts: count, attempted, clusters, flush, connectionMs: Date.now() - openedAt }));
  if (flush !== 'ok') throw new Error('SDK flush failed.');
  return count;
}

async function main(): Promise<void> {
  const sdkKey = process.env.LD_EVALUATION_SDK_KEY;
  if (!sdkKey) throw new Error('LD_EVALUATION_SDK_KEY is required.');
  const stop = () => { stopRequested = true; };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  let index = 0;
  while (!stopRequested) {
    const openedAt = Date.now();
    const client = LaunchDarkly.init(sdkKey, {
      capacity: 10000, flushInterval: 5,
      application: { id: repository, name: repository, version: release }
    });
    try {
      await client.waitForInitialization({ timeout: 10 });
      index += await batch(client, index, openedAt);
    } finally { await client.close(); }
    if (!stopRequested) await wait(300000);
  }
}

main().catch((error: unknown) => { console.error('Error: evaluator failed.', error instanceof Error ? error.message : ''); process.exitCode = 1; });
