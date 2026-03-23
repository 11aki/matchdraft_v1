/**
 * live-fixtures — returns all currently live football matches from SofaScore.
 * Called by the frontend when host clicks "Live Now" on the match selection screen.
 * Proxies SofaScore to avoid CORS.
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SOFA_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  "Accept": "application/json",
  "Referer": "https://www.sofascore.com/",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const res = await fetch(
      "https://api.sofascore.com/api/v1/sport/football/events/live",
      { headers: SOFA_HEADERS }
    );

    if (!res.ok) {
      return new Response(
        JSON.stringify({ error: "SofaScore unavailable", events: [] }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = await res.json();
    const events = (data.events ?? []) as Record<string, unknown>[];

    const fixtures = events.map((e) => {
      const tournament = e.tournament as Record<string, unknown> ?? {};
      const category   = tournament.category as Record<string, unknown> ?? {};
      const homeTeam   = e.homeTeam as Record<string, unknown> ?? {};
      const awayTeam   = e.awayTeam as Record<string, unknown> ?? {};
      const homeScore  = e.homeScore as Record<string, unknown> ?? {};
      const awayScore  = e.awayScore as Record<string, unknown> ?? {};
      const status     = e.status as Record<string, unknown> ?? {};
      const time       = e.time as Record<string, unknown> ?? {};

      return {
        id:               e.id as number,
        league_name:      tournament.name as string ?? "Unknown",
        league_country:   category.name as string ?? "",
        home_team_id:     homeTeam.id as number,
        home_team_name:   homeTeam.name as string ?? "Home",
        away_team_id:     awayTeam.id as number,
        away_team_name:   awayTeam.name as string ?? "Away",
        home_score:       homeScore.current as number ?? 0,
        away_score:       awayScore.current as number ?? 0,
        status:           status.description as string ?? "Live",
        minute:           time.played as number ?? null,
      };
    });

    return new Response(
      JSON.stringify({ fixtures }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[live-fixtures] Error:", err);
    return new Response(
      JSON.stringify({ error: String(err), events: [] }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
