import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_DIR = path.join(__dirname, 'data');
const OUT_PATH = path.join(DATA_DIR, 'github.json');

const GRAPHQL_URL = 'https://api.github.com/graphql';

const QUERY = `
  query ($login: String!) {
    user(login: $login) {
      login
      name
      followers {
        totalCount
      }
      pullRequests(states: [OPEN, CLOSED, MERGED]) {
        totalCount
      }
      issues(states: [OPEN, CLOSED]) {
        totalCount
      }
      repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: { field: STARGAZERS, direction: DESC }) {
        totalCount
        nodes {
          name
          stargazerCount
          languages(first: 8, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
      contributionsCollection {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalRepositoryContributions
        restrictedContributionsCount
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
            }
          }
        }
      }
    }
  }
`;

function computeStreaks(days) {
  let longest = { count: 0, start: null, end: null };
  let run = { count: 0, start: null, end: null };

  for (const day of days) {
    if (day.count > 0) {
      if (run.count === 0) run.start = day.date;
      run.count += 1;
      run.end = day.date;
      if (run.count > longest.count) {
        longest = { ...run };
      }
    } else {
      run = { count: 0, start: null, end: null };
    }
  }

  // Current streak: allow today to be 0 if yesterday has contributions.
  let current = { count: 0, start: null, end: null };
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].count === 0) idx -= 1;
  if (idx >= 0 && days[idx].count > 0) {
    current.end = days[idx].date;
    while (idx >= 0 && days[idx].count > 0) {
      current.start = days[idx].date;
      current.count += 1;
      idx -= 1;
    }
  }

  return { current, longest };
}

function levelToNumber(level) {
  switch (level) {
    case 'FIRST_QUARTILE': return 1;
    case 'SECOND_QUARTILE': return 2;
    case 'THIRD_QUARTILE': return 3;
    case 'FOURTH_QUARTILE': return 4;
    default: return 0;
  }
}

const LANG_COLORS = {
  TypeScript: '#3178C6',
  JavaScript: '#F7DF1E',
  HTML: '#E34F26',
  CSS: '#563D7C',
  SCSS: '#C6538C',
  Vue: '#41B883',
  Svelte: '#FF3E00',
  Astro: '#FF5D01',
  Nunjucks: '#1C4913',
  Shell: '#89E051',
  Python: '#3572A5',
  Go: '#00ADD8',
  Rust: '#DEA584',
  Java: '#B07219',
  'C#': '#178600',
};

function groupDaysIntoWeeks(days) {
  const weeks = [];
  if (!days.length) return weeks;
  let current = [];
  for (const d of days) {
    const dow = new Date(d.date + 'T00:00:00Z').getUTCDay();
    if (dow === 0 && current.length > 0) {
      weeks.push(current);
      current = [];
    }
    current.push(d);
  }
  if (current.length > 0) weeks.push(current);
  return weeks;
}

async function fetchJsonSafe(url, token) {
  try {
    const headers = {
      'User-Agent': 'phongphan-profile-cards/1.0',
      Accept: 'application/json',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, { headers });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchRecentCommits(login, token) {
  const repos = await fetchJsonSafe(
    `https://api.github.com/users/${encodeURIComponent(login)}/repos?sort=pushed&per_page=8&type=owner`,
    token
  );
  if (!Array.isArray(repos)) return [];

  const candidates = repos.filter((r) => !r.fork && !r.private).slice(0, 5);
  const lists = await Promise.all(
    candidates.map((r) =>
      fetchJsonSafe(
        `https://api.github.com/repos/${encodeURIComponent(r.owner?.login || login)}/${encodeURIComponent(r.name)}/commits?per_page=10`,
        token
      ).then((cs) => ({ repo: r.name, commits: Array.isArray(cs) ? cs : [] }))
    )
  );

  const seen = new Set();
  const collected = [];
  for (const { repo, commits } of lists) {
    for (const c of commits) {
      const sha = c?.sha?.slice(0, 7);
      const rawMsg = c?.commit?.message?.split('\n')[0]?.trim() || '';
      const authorLogin = c?.author?.login || c?.commit?.author?.name || '';
      const date = c?.commit?.author?.date || c?.commit?.committer?.date;
      if (!sha || !rawMsg || !date || seen.has(sha)) continue;
      if (/^Merge (pull request|branch)\b/i.test(rawMsg)) continue;
      if (/github-actions\[bot\]/i.test(authorLogin)) continue;
      if (/^chore:\s*update animated profile cards/i.test(rawMsg)) continue;
      seen.add(sha);
      collected.push({ sha, message: rawMsg, repo, date });
    }
  }

  collected.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return collected.slice(0, 4);
}

async function fetchPublicFallback(login) {
  console.log(`[fetch] No GITHUB_TOKEN — fetching real public data for @${login}...`);
  const [contribJson, userJson, reposJson, prSearch, issueSearch, recentCommits] = await Promise.all([
    fetchJsonSafe(`https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(login)}?y=last`),
    fetchJsonSafe(`https://api.github.com/users/${encodeURIComponent(login)}`),
    fetchJsonSafe(`https://api.github.com/users/${encodeURIComponent(login)}/repos?per_page=100&type=owner`),
    fetchJsonSafe(`https://api.github.com/search/issues?q=author:${encodeURIComponent(login)}+type:pr`),
    fetchJsonSafe(`https://api.github.com/search/issues?q=author:${encodeURIComponent(login)}+type:issue`),
    fetchRecentCommits(login),
  ]);

  if (!contribJson?.contributions?.length) {
    console.log('[fetch] Could not reach public contributions API — renderer will use sample data.');
    return null;
  }

  const days = contribJson.contributions.map((d) => ({
    date: d.date,
    count: Number(d.count || 0),
    level: Math.max(0, Math.min(4, Number(d.level || 0))),
  }));
  const weeks = groupDaysIntoWeeks(days);
  const streaks = computeStreaks(days);
  const totalContributions = Number(
    contribJson.total?.lastYear ?? days.reduce((s, d) => s + d.count, 0)
  );

  const ownedRepos = Array.isArray(reposJson) ? reposJson.filter((r) => !r.fork) : [];
  const totalStars = ownedRepos.reduce((s, r) => s + (r.stargazers_count ?? 0), 0);

  const langCounts = new Map();
  for (const r of ownedRepos) {
    if (!r.language) continue;
    langCounts.set(r.language, (langCounts.get(r.language) ?? 0) + 1);
  }
  const totalLangRepos = [...langCounts.values()].reduce((s, c) => s + c, 0) || 1;
  const languages = [...langCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({
      name,
      count,
      color: LANG_COLORS[name] || '#1D5CFF',
      percent: Number(((count / totalLangRepos) * 100).toFixed(2)),
    }));

  return {
    isSample: false,
    source: 'public-fallback',
    fetchedAt: new Date().toISOString(),
    username: userJson?.login || login,
    followers: userJson?.followers ?? 0,
    stats: {
      commits: totalContributions,
      pullRequests: prSearch?.total_count ?? 0,
      issues: issueSearch?.total_count ?? 0,
      stars: totalStars,
      repos: ownedRepos.length || userJson?.public_repos || 0,
    },
    languages,
    recentCommits,
    calendar: {
      totalContributions,
      weeks,
      days,
      streaks,
    },
  };
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const login = config.username;
  const token = process.env.GITHUB_TOKEN?.trim();

  if (!token) {
    const payload = await fetchPublicFallback(login);
    if (!payload) return;
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(OUT_PATH, JSON.stringify(payload, null, 2), 'utf8');
    console.log(`[fetch] Saved real public GitHub data to ${path.relative(ROOT, OUT_PATH)} (${payload.calendar.totalContributions} contributions, ${payload.stats.repos} repos, ${payload.stats.stars} stars).`);
    return;
  }

  console.log(`[fetch] Querying GitHub GraphQL API for @${login}...`);
  const res = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'phongphan-profile-cards/1.0',
    },
    body: JSON.stringify({ query: QUERY, variables: { login } }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub API HTTP ${res.status}: ${text}`);
  }

  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`GitHub GraphQL error: ${JSON.stringify(json.errors)}`);
  }

  const user = json.data?.user;
  if (!user) {
    throw new Error(`GitHub user "${login}" not found.`);
  }

  const repoNodes = user.repositories?.nodes ?? [];
  const totalStars = repoNodes.reduce((sum, r) => sum + (r.stargazerCount ?? 0), 0);

  const langTotals = new Map();
  for (const repo of repoNodes) {
    for (const edge of repo.languages?.edges ?? []) {
      const name = edge.node?.name;
      if (!name) continue;
      const prev = langTotals.get(name) ?? { name, size: 0, color: edge.node?.color || '#1D5CFF' };
      prev.size += edge.size ?? 0;
      if (edge.node?.color) prev.color = edge.node.color;
      langTotals.set(name, prev);
    }
  }

  const languages = [...langTotals.values()]
    .sort((a, b) => b.size - a.size);
  const totalLangBytes = languages.reduce((sum, l) => sum + l.size, 0) || 1;
  const normalizedLangs = languages.map((l) => ({
    name: l.name,
    bytes: l.size,
    color: l.color,
    percent: Number(((l.size / totalLangBytes) * 100).toFixed(2)),
  }));

  const calendar = user.contributionsCollection.contributionCalendar;
  const days = [];
  for (const week of calendar.weeks) {
    for (const d of week.contributionDays) {
      days.push({
        date: d.date,
        count: d.contributionCount,
        level: levelToNumber(d.contributionLevel),
      });
    }
  }

  const streaks = computeStreaks(days);
  const recentCommits = await fetchRecentCommits(login, token);

  const payload = {
    isSample: false,
    fetchedAt: new Date().toISOString(),
    username: user.login,
    followers: user.followers?.totalCount ?? 0,
    stats: {
      commits:
        (user.contributionsCollection?.totalCommitContributions ?? 0) +
        (user.contributionsCollection?.restrictedContributionsCount ?? 0),
      pullRequests: user.pullRequests?.totalCount ?? 0,
      issues: user.issues?.totalCount ?? 0,
      stars: totalStars,
      repos: user.repositories?.totalCount ?? repoNodes.length,
    },
    languages: normalizedLangs,
    recentCommits,
    calendar: {
      totalContributions: calendar.totalContributions ?? 0,
      weeks: calendar.weeks.map((w) =>
        w.contributionDays.map((d) => ({
          date: d.date,
          count: d.contributionCount,
          level: levelToNumber(d.contributionLevel),
        }))
      ),
      days,
      streaks,
    },
  };

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(OUT_PATH, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`[fetch] Saved real GitHub data to ${path.relative(ROOT, OUT_PATH)}.`);
}

main().catch((err) => {
  console.error('[fetch] Failed:', err.message);
  process.exit(1);
});
