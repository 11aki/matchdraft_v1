// ============================================================
// useDraft — Snake draft engine with real-time sync
//
// CONFLICT RESOLVED: Frontend Agent read from `draft_picks`
// table with columns `prediction_id` and `pick_order`.
// The real table is `picks` with columns `prediction_key`
// and `pick_number`. Turn state comes from the `rooms` row
// (current_drafter, draft_pick_number, draft_deadline_at)
// which is set by the advance_draft trigger.
// ============================================================

import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { PREDICTION_CATALOG, getPrediction } from '../lib/predictions';
import type { Room, Pick, PredictionOption } from '../types';
import { isHostTurn, TOTAL_PICKS, PICK_TIMER_SECONDS } from '../types';

export function useDraft(room: Room | null, playerId: string | null) {
  const [picks, setPicks] = useState<Pick[]>([]);
  const [timeLeft, setTimeLeft] = useState(PICK_TIMER_SECONDS);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const roomId = room?.id;

  // Derived state from room row (set by triggers)
  const currentPickNumber = room?.draft_pick_number ?? 0;
  const currentDrafter = room?.current_drafter ?? null;
  const draftDeadline = room?.draft_deadline_at ?? null;
  const isDraftComplete = room?.state === 'match_live' || currentPickNumber >= TOTAL_PICKS;

  // Is it this player's turn?
  const isMyTurn = !isDraftComplete && currentDrafter === playerId;

  // Which predictions are still available?
  const pickedKeys = new Set(picks.map(p => p.prediction_key));
  const availablePredictions = PREDICTION_CATALOG.filter(p => !pickedKeys.has(p.key));

  // Get picks for a specific player, enriched with prediction metadata
  const getPlayerPicks = useCallback((pid: string) => {
    return picks
      .filter(p => p.player_id === pid)
      .map(p => ({
        ...p,
        prediction: getPrediction(p.prediction_key)!,
      }))
      .sort((a, b) => a.pick_number - b.pick_number);
  }, [picks]);

  // Who picks at a given pick_number?
  const getDrafterForPick = useCallback((pickNum: number): string | null => {
    if (!room) return null;
    return isHostTurn(pickNum) ? room.host_player_id : room.guest_player_id;
  }, [room]);

  // Subscribe to picks table for this room
  useEffect(() => {
    if (!roomId) return;

    // Fetch existing picks
    supabase
      .from('picks')
      .select('*')
      .eq('room_id', roomId)
      .order('pick_number', { ascending: true })
      .then(({ data }) => {
        if (data) setPicks(data as Pick[]);
      });

    // Real-time subscription for new picks
    const channel = supabase
      .channel(`draft:${roomId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'picks',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const newPick = payload.new as Pick;
          setPicks(prev => {
            // Deduplicate (in case we get our own insert back)
            if (prev.some(p => p.id === newPick.id)) return prev;
            return [...prev, newPick].sort((a, b) => a.pick_number - b.pick_number);
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [roomId]);

  // Countdown timer based on draft_deadline_at from the room
  useEffect(() => {
    if (isDraftComplete || !draftDeadline) {
      setTimeLeft(PICK_TIMER_SECONDS);
      return;
    }

    const updateTimer = () => {
      const deadline = new Date(draftDeadline).getTime();
      const now = Date.now();
      const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
      setTimeLeft(remaining);
    };

    updateTimer();
    timerRef.current = setInterval(updateTimer, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [draftDeadline, isDraftComplete]);

  // Make a pick — INSERT into picks, triggers validate + advance
  const makePick = useCallback(async (predictionKey: string) => {
    if (!roomId || !playerId || !isMyTurn) return;
    if (pickedKeys.has(predictionKey)) return;

    const { error } = await supabase
      .from('picks')
      .insert({
        room_id: roomId,
        player_id: playerId,
        prediction_key: predictionKey,
        pick_number: currentPickNumber,
      });

    if (error) {
      console.error('Failed to make pick:', error.message);
    }
  }, [roomId, playerId, isMyTurn, currentPickNumber, pickedKeys]);

  return {
    picks,
    currentPickNumber,
    currentDrafter,
    timeLeft,
    isMyTurn,
    isDraftComplete,
    availablePredictions,
    getPlayerPicks,
    getDrafterForPick,
    makePick,
  };
}
