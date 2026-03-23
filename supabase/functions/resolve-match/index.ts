import { getSupabaseClient } from "../_shared/supabase-client.ts";
import {
  apiFootballFetch,
  type ApiFixture,
  type ApiTeamStatistics,
  type ApiEvent,
} from "../_shared/api-football-client.ts";
import { FINISHED_STATUSES, type PredictionKey } from "../_shared/constants.ts";
import { buildMatchData, resolvePrediction } from "../_shared/resolver.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabase = getSupabaseClient();

    const { data: rooms, error: roomsErr } = await supabase
      .from("rooms")
      .select("id, fixture_id")
      .eq("state", "match_live")
      .not("fixture_id", "is", null);

    if (roomsErr) throw roomsErr;
    if (!rooms || rooms.length === 0) {
      return new Response(
        JSON.stringify({ resolved: 0, message: "No match_live rooms" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const fixtureIds = [...new Set(rooms.map((r) => r.fixture_id!))];
    console.log(`[resolve-match] Checking ${fixtureIds.length} fixtures for ${rooms.length} rooms`);

    const idsParam = fixtureIds.slice(0, 20).join("-");
    const statusData = await apiFootballFetch<ApiFixture>("/fixtures", { ids: idsParam });

    let resolved = 0;

    for (const fixture of statusData.response) {
      const fixtureStatus = fixture.fixture.status.short;
      if (!(FINISHED_STATUSES as readonly string[]).includes(fixtureStatus)) {
        console.log(`[resolve-match] Fixture ${fixture.fixture.id}: ${fixtureStatus} (not finished)`);
        continue;
      }

      console.log(`[resolve-match] Fixture ${fixture.fixture.id} is ${fixtureStatus}, resolving...`);

      const statsData = await apiFootballFetch<ApiTeamStatistics>(
        "/fixtures/statistics",
        { fixture: fixture.fixture.id }
      );
      const eventsData = await apiFootballFetch<ApiEvent>(
        "/fixtures/events",
        { fixture: fixture.fixture.id }
      );

      const matchData = buildMatchData(fixture, statsData.response, eventsData.response);
      const affectedRooms = rooms.filter((r) => r.fixture_id === fixture.fixture.id);

      for (const room of affectedRooms) {
        const { data: picks } = await supabase
          .from("picks")
          .select("id, prediction_key")
          .eq("room_id", room.id);

        if (!picks) continue;

        for (const pick of picks) {
          const result = resolvePrediction(pick.prediction_key as PredictionKey, matchData);
          await supabase.from("picks").update({ result }).eq("id", pick.id);
        }

        await supabase
          .from("rooms")
          .update({
            state: "results",
            match_stats: {
              fixture,
              statistics: statsData.response,
              events: eventsData.response,
            },
          })
          .eq("id", room.id);

        resolved++;
        console.log(`[resolve-match] Room ${room.id} resolved`);
      }
    }

    return new Response(
      JSON.stringify({ resolved, checked: fixtureIds.length }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[resolve-match] Error:", err);
    return new Response(
      JSON.stringify({ error: String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
