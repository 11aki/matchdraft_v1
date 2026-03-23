// ============================================================
// useFixtures — Browse upcoming matches from fixtures_cache
//
// CONFLICT RESOLVED: Frontend Agent read from a `soccer_matches`
// table that doesn't exist in the real schema. The actual table
// is `fixtures_cache`, populated by the `fetch-fixtures` Edge
// Function from API-Football.
//
// Flow: Component mounts → read from fixtures_cache → if stale
// or empty, invoke the fetch-fixtures Edge Function → re-read.
// ============================================================

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import type { CachedFixture } from '../types';

const SUPPORTED_LEAGUES = [39, 140, 78, 135, 61, 2, 3, 45, 48];

export function useFixtures() {
  const [fixtures, setFixtures] = useState<CachedFixture[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeLeague, setActiveLeague] = useState<number | null>(null);

  const fetchFromCache = useCallback(async () => {
    setLoading(true);
    const now = new Date().toISOString();

    let query = supabase
      .from('fixtures_cache')
      .select('*')
      .gt('kickoff_at', now)
      .eq('status', 'NS')
      .order('kickoff_at', { ascending: true })
      .limit(30);

    if (activeLeague) {
      query = query.eq('league_id', activeLeague);
    }

    const { data, error: fetchError } = await query;

    if (fetchError) {
      setError(fetchError.message);
    } else {
      setFixtures((data || []) as CachedFixture[]);
    }
    setLoading(false);
  }, [activeLeague]);

  // Trigger the Edge Function to refresh a league's fixtures
  const refreshLeague = useCallback(async (leagueId: number) => {
    try {
      await supabase.functions.invoke('fetch-fixtures', {
        body: { league_id: leagueId },
      });
      // Re-fetch from cache after refresh
      await fetchFromCache();
    } catch (e) {
      console.error('Failed to refresh fixtures:', e);
    }
  }, [fetchFromCache]);

  // Refresh all supported leagues (use sparingly — burns API calls)
  const refreshAll = useCallback(async () => {
    setLoading(true);
    for (const leagueId of SUPPORTED_LEAGUES) {
      try {
        await supabase.functions.invoke('fetch-fixtures', {
          body: { league_id: leagueId },
        });
      } catch (e) {
        console.error(`Failed to refresh league ${leagueId}:`, e);
      }
    }
    await fetchFromCache();
  }, [fetchFromCache]);

  useEffect(() => {
    fetchFromCache();
  }, [fetchFromCache]);

  return {
    fixtures,
    loading,
    error,
    activeLeague,
    setActiveLeague,
    refreshLeague,
    refreshAll,
    refetch: fetchFromCache,
  };
}
