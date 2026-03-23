// ============================================================
// useRoom — Room lifecycle management
//
// CONFLICT RESOLVED: Frontend Agent used direct INSERT with
// host_id/guest_id/status columns. Backend Agent created RPCs
// (create_room, join_room, select_fixture) that handle code
// generation, validation, and state transitions via triggers.
// This hook now uses the RPCs.
// ============================================================

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import type { Room } from '../types';

export function useRoom(roomId?: string) {
  const [room, setRoom] = useState<Room | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch room and subscribe to realtime changes
  useEffect(() => {
    if (!roomId) return;

    setLoading(true);
    supabase
      .from('rooms')
      .select('*')
      .eq('id', roomId)
      .single()
      .then(({ data, error: fetchError }) => {
        if (fetchError) setError(fetchError.message);
        else setRoom(data as Room);
        setLoading(false);
      });

    // Real-time subscription for room state changes
    const channel = supabase
      .channel(`room:${roomId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'rooms',
          filter: `id=eq.${roomId}`,
        },
        (payload) => {
          setRoom(payload.new as Room);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [roomId]);

  // Create room via RPC — generates code server-side
  const createRoom = useCallback(async (hostPlayerId: string, hostName: string) => {
    setLoading(true);
    setError(null);

    const { data, error: rpcError } = await supabase.rpc('create_room', {
      p_host_player_id: hostPlayerId,
      p_host_name: hostName,
    });

    setLoading(false);
    if (rpcError) {
      setError(rpcError.message);
      return null;
    }
    // RPC returns jsonb — data is already the object
    const roomData = data as { id: string; code: string; state: string; host_player_id: string; host_name: string };
    return roomData;
  }, []);

  // Join room via RPC — trigger auto-transitions to match_selection
  const joinRoom = useCallback(async (code: string, guestPlayerId: string, guestName: string) => {
    setLoading(true);
    setError(null);

    const { data, error: rpcError } = await supabase.rpc('join_room', {
      p_code: code.toUpperCase(),
      p_guest_player_id: guestPlayerId,
      p_guest_name: guestName,
    });

    setLoading(false);
    if (rpcError) {
      // Parse the exception message from the trigger
      const msg = rpcError.message;
      if (msg.includes('not found')) setError('Room not found — check the code');
      else if (msg.includes('already full')) setError('Room is already full');
      else if (msg.includes('own room')) setError("You can't join your own room");
      else setError(msg);
      return null;
    }
    return data as { id: string; code: string; state: string };
  }, []);

  // Select fixture via RPC — host only, transitions to drafting
  const selectFixture = useCallback(async (roomId: string, playerId: string, fixtureId: number) => {
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('select_fixture', {
      p_room_id: roomId,
      p_player_id: playerId,
      p_fixture_id: fixtureId,
    });

    if (rpcError) {
      setError(rpcError.message);
      return null;
    }
    return data;
  }, []);

  // Select a live fixture — skips fixtures_cache lookup and kickoff time check
  const selectLiveFixture = useCallback(async (
    roomId: string,
    playerId: string,
    fixtureId: number,
    snapshot: {
      fixture_id: number;
      league: { id: number; name: string; country: string };
      home: { id: number; name: string; logo: null };
      away: { id: number; name: string; logo: null };
      kickoff_at: string;
      venue: null;
    }
  ) => {
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('select_live_fixture', {
      p_room_id:    roomId,
      p_player_id:  playerId,
      p_fixture_id: fixtureId,
      p_snapshot:   snapshot,
    });

    if (rpcError) {
      setError(rpcError.message);
      return null;
    }
    return data;
  }, []);

  return {
    room,
    loading,
    error,
    createRoom,
    joinRoom,
    selectFixture,
    selectLiveFixture,
  };
}
