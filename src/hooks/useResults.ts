// ============================================================
// useResults — Read resolved picks from the database
//
// CONFLICT RESOLVED: Frontend Agent computed results client-side
// using match events. The architecture spec says the resolve-match
// Edge Function writes `result` ('correct'/'incorrect') directly
// to each pick row. This hook just reads those values.
// ============================================================

import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { getPrediction } from '../lib/predictions';
import type { Room, Pick, GameResult, ResolvedPick } from '../types';

export function useResults(room: Room | null) {
  const [result, setResult] = useState<GameResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!room || room.state !== 'results') {
      setLoading(false);
      return;
    }

    async function compute() {
      const { data: picks } = await supabase
        .from('picks')
        .select('*')
        .eq('room_id', room!.id)
        .order('pick_number');

      if (!picks) {
        setLoading(false);
        return;
      }

      const enrichPicks = (playerPicks: Pick[]): ResolvedPick[] =>
        playerPicks.map(pick => ({
          pick,
          prediction: getPrediction(pick.prediction_key)!,
        }));

      const hostPicks = enrichPicks(picks.filter(p => p.player_id === room!.host_player_id));
      const guestPicks = enrichPicks(picks.filter(p => p.player_id === room!.guest_player_id));

      const hostCorrect = hostPicks.filter(p => p.pick.result === 'correct').length;
      const guestCorrect = guestPicks.filter(p => p.pick.result === 'correct').length;

      // More correct picks = you win (opponent drinks more)
      let winnerId: string | null = null;
      if (hostCorrect > guestCorrect) winnerId = room!.host_player_id;
      else if (guestCorrect > hostCorrect) winnerId = room!.guest_player_id;

      setResult({
        room: room!,
        hostPicks,
        guestPicks,
        hostCorrect,
        guestCorrect,
        winnerId,
      });
      setLoading(false);
    }

    compute();
  }, [room?.id, room?.state]);

  return { result, loading };
}
