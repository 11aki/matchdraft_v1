import { getSupabaseClient } from "../_shared/supabase-client.ts";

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
    const now = new Date();

    const staleWaiting = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const { count: deletedWaiting } = await supabase
      .from("rooms")
      .delete({ count: "exact" })
      .eq("state", "waiting")
      .lt("created_at", staleWaiting);

    const staleMatchLive = new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString();
    const { count: deletedMatchLive } = await supabase
      .from("rooms")
      .delete({ count: "exact" })
      .eq("state", "match_live")
      .lt("created_at", staleMatchLive);

    const { count: deletedFixtures } = await supabase
      .from("fixtures_cache")
      .delete({ count: "exact" })
      .lt("kickoff_at", now.toISOString());

    const result = {
      deletedWaitingRooms: deletedWaiting ?? 0,
      deletedMatchLiveRooms: deletedMatchLive ?? 0,
      deletedFixtures: deletedFixtures ?? 0,
    };

    console.log("[cleanup-rooms]", result);

    return new Response(
      JSON.stringify(result),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[cleanup-rooms] Error:", err);
    return new Response(
      JSON.stringify({ error: String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
