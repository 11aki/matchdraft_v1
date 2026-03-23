// ============================================================
// useAuth — Ephemeral player identity via sessionStorage
//
// CONFLICT RESOLVED: The Frontend Agent built this using
// supabase.auth.signInAnonymously(). The architecture spec
// explicitly says NO AUTH. Players generate a UUID on first
// page load, stored in sessionStorage. Display name is passed
// when creating/joining a room. That's it.
// ============================================================

import { useState, useCallback } from 'react';
import type { Player } from '../types';

const PLAYER_ID_KEY = 'matchdraft_player_id';

function getOrCreatePlayerId(): string {
  let id = sessionStorage.getItem(PLAYER_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(PLAYER_ID_KEY, id);
  }
  return id;
}

export function useAuth() {
  const [player, setPlayer] = useState<Player | null>(null);
  const playerId = getOrCreatePlayerId();

  /** Set the display name — the only "sign in" action */
  const setName = useCallback((displayName: string) => {
    setPlayer({ id: playerId, display_name: displayName });
  }, [playerId]);

  return {
    playerId,
    player,
    setName,
  };
}
