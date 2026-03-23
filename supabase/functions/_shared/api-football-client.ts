const BASE_URL = "https://v3.football.api-sports.io";

export interface ApiFootballResponse<T> {
  get: string;
  parameters: Record<string, string>;
  errors: Record<string, string> | string[];
  results: number;
  paging: { current: number; total: number };
  response: T[];
}

export interface ApiFixture {
  fixture: {
    id: number;
    referee: string | null;
    timezone: string;
    date: string;
    timestamp: number;
    periods: { first: number | null; second: number | null };
    venue: { id: number | null; name: string | null; city: string | null };
    status: {
      long: string;
      short: string;
      elapsed: number | null;
    };
  };
  league: {
    id: number;
    name: string;
    country: string;
    logo: string;
    flag: string | null;
    season: number;
    round: string;
  };
  teams: {
    home: { id: number; name: string; logo: string; winner: boolean | null };
    away: { id: number; name: string; logo: string; winner: boolean | null };
  };
  goals: { home: number | null; away: number | null };
  score: {
    halftime: { home: number | null; away: number | null };
    fulltime: { home: number | null; away: number | null };
    extratime: { home: number | null; away: number | null };
    penalty: { home: number | null; away: number | null };
  };
}

export interface ApiTeamStatistics {
  team: { id: number; name: string; logo: string };
  statistics: { type: string; value: number | string | null }[];
}

export interface ApiEvent {
  time: { elapsed: number; extra: number | null };
  team: { id: number; name: string; logo: string };
  player: { id: number | null; name: string | null };
  assist: { id: number | null; name: string | null };
  type: string;
  detail: string;
  comments: string | null;
}

function getApiKey(): string {
  const key = Deno.env.get("API_FOOTBALL_KEY");
  if (!key) throw new Error("API_FOOTBALL_KEY not set in Supabase secrets");
  return key;
}

export async function apiFootballFetch<T>(
  endpoint: string,
  params: Record<string, string | number>
): Promise<ApiFootballResponse<T>> {
  const url = new URL(`${BASE_URL}${endpoint}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }

  console.log(`[API-Football] GET ${url.pathname}${url.search}`);

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: { "x-apisports-key": getApiKey() },
  });

  const remaining = response.headers.get("x-ratelimit-requests-remaining");
  console.log(`[API-Football] Status: ${response.status}, Remaining: ${remaining ?? "?"}`);

  if (remaining && parseInt(remaining) <= 0) {
    throw new Error("API-Football daily rate limit reached");
  }

  if (!response.ok) {
    throw new Error(`API-Football ${response.status}: ${await response.text()}`);
  }

  const data: ApiFootballResponse<T> = await response.json();

  if (data.errors && Object.keys(data.errors).length > 0) {
    throw new Error(`API-Football errors: ${JSON.stringify(data.errors)}`);
  }

  return data;
}
