import { mkdir, readFile, writeFile } from 'node:fs/promises';

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('Kein GITHUB_TOKEN gesetzt: Die Karten nutzen Beispieldaten.');
  process.exit(0);
}

const { username } = JSON.parse(await readFile(new URL('config.json', import.meta.url)));

async function graphql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'user-agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(`GitHub API ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
  return body.data;
}

const { user } = await graphql(
  `query ($login: String!) {
    user(login: $login) {
      id
      followers { totalCount }
      pullRequests { totalCount }
      issues { totalCount }
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel } }
        }
      }
    }
  }`,
  { login: username },
);

const repos = [];
let after = null;
do {
  const { user: page } = await graphql(
    `query ($login: String!, $id: ID!, $after: String) {
      user(login: $login) {
        repositories(first: 50, after: $after, ownerAffiliations: OWNER, isFork: false) {
          pageInfo { hasNextPage endCursor }
          nodes {
            name
            stargazerCount
            languages(first: 30, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } }
            defaultBranchRef { target { ... on Commit { history(author: { id: $id }) { totalCount } } } }
          }
        }
      }
    }`,
    { login: username, id: user.id, after },
  );
  repos.push(...page.repositories.nodes);
  after = page.repositories.pageInfo.hasNextPage ? page.repositories.pageInfo.endCursor : null;
} while (after);

const languages = new Map();
// The profile repo itself is only this generator, so its languages do not count.
for (const { size, node } of repos.filter((r) => r.name !== username).flatMap((r) => r.languages.edges)) {
  const entry = languages.get(node.name) ?? { name: node.name, color: node.color ?? '#8b949e', size: 0 };
  entry.size += size;
  languages.set(node.name, entry);
}

const LEVELS = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
const calendar = user.contributionsCollection.contributionCalendar;
const data = {
  total: calendar.totalContributions,
  days: calendar.weeks
    .flatMap((w) => w.contributionDays)
    .map((d) => ({ date: d.date, count: d.contributionCount, level: LEVELS.indexOf(d.contributionLevel) })),
  commits: repos.reduce((sum, r) => sum + (r.defaultBranchRef?.target.history?.totalCount ?? 0), 0),
  pullRequests: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  stars: repos.reduce((sum, r) => sum + r.stargazerCount, 0),
  repos: repos.length,
  followers: user.followers.totalCount,
  languages: [...languages.values()].sort((a, b) => b.size - a.size),
};

await mkdir(new URL('data/', import.meta.url), { recursive: true });
await writeFile(new URL('data/github.json', import.meta.url), JSON.stringify(data, null, 2));
console.log(`Gespeichert: ${data.total} Beiträge, ${data.commits} Commits, ${data.repos} Repos.`);
