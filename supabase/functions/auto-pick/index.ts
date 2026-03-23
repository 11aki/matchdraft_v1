import { getSupabaseClient } from "../_shared/supabase-client.ts";
import { PREDICTION_KEYS } from "../_shared/constants.ts";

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

    const { data: overdueRooms } = await supabase
      .from("rooms")
      .select("id, current_drafter, draft_pick_number")
      .eq("state", "drafting")
      .not("current_drafter", "is", null)
      .lt("draft_deadline_at", new Date().toISOString());

    if (!overdueRooms || overdueRooms.length === 0) {
      return new Response(
        JSON.stringify({ autoPicked: 0 }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let autoPicked = 0;

    for (const room of overdueRooms) {
      const { data: existingPicks } = await supabase
        .from("picks")
        .select("prediction_key")
        .eq("room_id", room.id);

      const pickedKeys = new Set((existingPicks || []).map((p) => p.prediction_key));
      const available = PREDICTION_KEYS.filter((k) => !pickedKeys.has(k));

      if (available.length === 0) {
        console.warn(`[auto-pick] Room ${room.id}: no available predictions`);
        continue;
      }

      const autoKey = available[0];
      console.log(`[auto-pick] Room ${room.id}: auto-picking '${autoKey}' for ${room.current_drafter}`);

      const { error } = await supabase.from("picks").insert({
        room_id: room.id,
        player_id: room.current_drafter,
        prediction_key: autoKey,
        pick_number: room.draft_pick_number,
      });

      if (error) console.error(`[auto-pick] Failed for room ${room.id}:`, error.message);
      else autoPicked++;
    }

    return new Response(
      JSON.stringify({ autoPicked }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[auto-pick] Error:", err);
    return new Response(
      JSON.stringify({ error: String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
