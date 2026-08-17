export type Cluster = { key: string; name: string; environment: string; region: string; ordinal: number; releaseRing: string; weight: number };
export type Multi = { kind: 'multi'; user: Record<string, string>; service: { key: string; name: string }; cluster: Cluster & { generation: string } };

const profiles: Record<string, { enterprise: number; beta: number; legacy: number; busy: number; quiet: number }> = {
  "production": {
    "enterprise": 10,
    "beta": 15,
    "legacy": 8,
    "busy": 100,
    "quiet": 40
  },
  "staging": {
    "enterprise": 20,
    "beta": 30,
    "legacy": 20,
    "busy": 30,
    "quiet": 12
  },
  "test": {
    "enterprise": 30,
    "beta": 35,
    "legacy": 30,
    "busy": 10,
    "quiet": 4
  },
  "dev": {
    "enterprise": 15,
    "beta": 25,
    "legacy": 12,
    "busy": 2,
    "quiet": 1
  }
};
export const clusters: Record<string, Cluster[]> = {
  "production": [
    {
      "key": "prod-eu-west-02",
      "name": "Production EU West 02",
      "environment": "production",
      "region": "eu-west",
      "ordinal": 2,
      "releaseRing": "canary",
      "weight": 5
    },
    {
      "key": "prod-sa-east-02",
      "name": "Production South America East 02",
      "environment": "production",
      "region": "sa-east",
      "ordinal": 2,
      "releaseRing": "stable",
      "weight": 10
    },
    {
      "key": "prod-us-east-02",
      "name": "Production US East 02",
      "environment": "production",
      "region": "us-east",
      "ordinal": 2,
      "releaseRing": "stable",
      "weight": 15
    },
    {
      "key": "prod-emea-central-04",
      "name": "Production EMEA Central 04",
      "environment": "production",
      "region": "emea-central",
      "ordinal": 4,
      "releaseRing": "stable",
      "weight": 30
    },
    {
      "key": "prod-eu-west-01",
      "name": "Production EU West 01",
      "environment": "production",
      "region": "eu-west",
      "ordinal": 1,
      "releaseRing": "stable",
      "weight": 40
    }
  ],
  "staging": [
    {
      "key": "stg-eu-central-02",
      "name": "Staging EU Central 02",
      "environment": "staging",
      "region": "eu-central",
      "ordinal": 2,
      "releaseRing": "canary",
      "weight": 40
    },
    {
      "key": "stg-eu-central-01",
      "name": "Staging EU Central 01",
      "environment": "staging",
      "region": "eu-central",
      "ordinal": 1,
      "releaseRing": "stable",
      "weight": 60
    }
  ],
  "test": [
    {
      "key": "test-eu-central-02",
      "name": "Test EU Central 02",
      "environment": "test",
      "region": "eu-central",
      "ordinal": 2,
      "releaseRing": "canary",
      "weight": 25
    },
    {
      "key": "test-eu-central-01",
      "name": "Test EU Central 01",
      "environment": "test",
      "region": "eu-central",
      "ordinal": 1,
      "releaseRing": "stable",
      "weight": 75
    }
  ],
  "dev": [
    {
      "key": "dev-local-01",
      "name": "Development Local 01",
      "environment": "dev",
      "region": "local",
      "ordinal": 1,
      "releaseRing": "stable",
      "weight": 100
    }
  ]
};
const offsets: Record<string, number> = {"demo-orders":11,"demo-storefront":43,"demo-profile":71};

function offsetFor(repository: string): number {
  if (Object.hasOwn(offsets, repository)) return offsets[repository];
  let hash = 7;
  for (let index = 0; index < repository.length; index += 1) hash = (hash * 31 + repository.charCodeAt(index)) % 100;
  return hash;
}

export function batchSize(profile: string, at: Date): number {
  const settings = profiles[profile];
  if (!settings) throw new Error('Invalid traffic schedule input.');
  const day = at.getUTCDay(); const hour = at.getUTCHours();
  return day >= 1 && day <= 5 && hour >= 7 && hour < 19 ? settings.busy : settings.quiet;
}

export function clusterFor(repository: string, profile: string, index: number): Cluster {
  const choices = clusters[profile];
  if (!choices) throw new Error('Invalid cluster input.');
  const bucket = (index * 17 + offsetFor(repository)) % 100;
  let boundary = 0;
  const selected = choices.find((item) => { boundary += item.weight; return bucket < boundary; });
  if (!selected) throw new Error('Invalid cluster configuration.');
  return selected;
}

export function contextForTraffic(repository: string, profile: string, index: number, generation: string): Multi {
  const settings = profiles[profile];
  if (!settings) throw new Error('Invalid traffic input.');
  const bucket = (index * 37 + offsetFor(repository)) % 100;
  const user: Record<string, string> = { key: [repository, profile, index % 1000].join('-'), plan: 'free', region: 'eu', cohort: 'control' };
  if (bucket < settings.enterprise) user.plan = 'enterprise';
  else if (bucket < settings.enterprise + settings.beta) user.cohort = 'checkout-beta';
  return { kind: 'multi', user, service: { key: repository, name: repository }, cluster: { ...clusterFor(repository, profile, index), generation } };
}
