// ============================================================
// RoomPage — Single URL: /room/:code
// Renders the correct screen based on room.state:
//   waiting        → WaitingScreen (share code, wait for guest)
//   match_selection → MatchSelectionScreen (host picks fixture)
//   drafting        → DraftScreen (snake draft)
//   match_live      → MatchLiveScreen (waiting for match to finish)
//   results         → ResultsScreen (who drinks?)
//
// CONFLICT RESOLVED: Frontend Agent used separate URLs per state
// with a broken LobbyPage that had host_ready/guest_ready
// (columns that don't exist in the real schema). The spec says
// guest join auto-transitions to match_selection via trigger.
// So there's no ready-up step at all.
// ============================================================

import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../hooks/useAuth';
import { useRoom } from '../hooks/useRoom';
import { useFixtures } from '../hooks/useFixtures';
import { useDraft } from '../hooks/useDraft';
import { useResults } from '../hooks/useResults';
import { PREDICTION_CATALOG, CATEGORIES, getPrediction } from '../lib/predictions';
import {
  PageWrapper, Button, Card, PredictionChip,
  PlayerBadge, TimerRing, Logo, Spinner,
} from '../components/ui';
import type { Room, CachedFixture, PredictionCategory, PredictionOption } from '../types';
import { TOTAL_PICKS, PICK_TIMER_SECONDS } from '../types';

export const RoomPage: React.FC = () => {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { playerId } = useAuth();
  const [roomId, setRoomId] = useState<string | null>(null);

  // Resolve code → room ID on mount
  useEffect(() => {
    if (!code) return;
    supabase
      .from('rooms')
      .select('id')
      .eq('code', code.toUpperCase())
      .single()
      .then(({ data }) => {
        if (data) setRoomId(data.id);
      });
  }, [code]);

  const { room, loading, error, selectFixture, selectLiveFixture } = useRoom(roomId ?? undefined);

  if (loading || !room) {
    return (
      <PageWrapper>
        <div className="flex flex-col items-center justify-center min-h-[100dvh]">
          <Spinner text="Loading room..." />
          {error && <p className="text-red-400 text-sm mt-4">{error}</p>}
        </div>
      </PageWrapper>
    );
  }

  const isHost = playerId === room.host_player_id;
  const isGuest = playerId === room.guest_player_id;
  const isPlayer = isHost || isGuest;

  switch (room.state) {
    case 'waiting':
      return <WaitingScreen room={room} isHost={isHost} />;
    case 'match_selection':
      return (
        <MatchSelectionScreen
          room={room}
          isHost={isHost}
          playerId={playerId}
          selectFixture={selectFixture}
          selectLiveFixture={selectLiveFixture}
          error={error}
        />
      );
    case 'drafting':
      return <DraftScreen room={room} playerId={playerId} isHost={isHost} />;
    case 'match_live':
      return <MatchLiveScreen room={room} playerId={playerId} isHost={isHost} />;
    case 'results':
      return <ResultsScreen room={room} playerId={playerId} isHost={isHost} />;
    default:
      return null;
  }
};

// ============================================================
// WAITING — room exists, waiting for guest
// ============================================================

const WaitingScreen: React.FC<{ room: Room; isHost: boolean }> = ({ room, isHost }) => (
  <PageWrapper>
    <div className="flex flex-col items-center min-h-[100dvh] px-6 py-8">
      <Logo size="sm" />

      <Card className="mt-8 px-8 py-6 text-center">
        <p className="text-white/40 text-xs font-bold uppercase tracking-wider mb-2">
          Room Code
        </p>
        <p className="text-4xl font-mono font-black tracking-[0.3em] text-white">
          {room.code}
        </p>
        <button
          onClick={() => navigator.clipboard.writeText(
            `${window.location.origin}/room/${room.code}`
          )}
          className="mt-2 text-xs text-emerald-400/60 hover:text-emerald-400 transition-colors"
        >
          tap to copy link
        </button>
      </Card>

      <div className="w-full max-w-sm mt-10 space-y-4">
        <Card className="p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-3 h-3 rounded-full bg-emerald-400" />
            <div>
              <p className="font-bold text-lg">{room.host_name}</p>
              <p className="text-white/40 text-xs">Host</p>
            </div>
          </div>
          <span className="text-sm font-bold text-emerald-400">IN</span>
        </Card>

        <div className="flex items-center gap-4">
          <div className="flex-1 h-px bg-white/10" />
          <span className="text-white/20 font-black text-sm">VS</span>
          <div className="flex-1 h-px bg-white/10" />
        </div>

        <Card className="p-5">
          <div className="w-full text-center py-2">
            <div className="flex items-center justify-center gap-2">
              <span className="w-2 h-2 rounded-full bg-white/20 animate-pulse" />
              <span className="text-white/30 font-medium">Waiting for opponent...</span>
            </div>
            <p className="text-white/20 text-xs mt-1">Share the code above</p>
          </div>
        </Card>
      </div>

      {/* WhatsApp share */}
      <div className="mt-8">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(
            `Join my MatchDraft game! Code: ${room.code}\n${window.location.origin}/room/${room.code}`
          )}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-emerald-400/60 hover:text-emerald-400 transition-colors"
        >
          📱 Share via WhatsApp
        </a>
      </div>
    </div>
  </PageWrapper>
);

// ============================================================
// MATCH SELECTION — host browses fixtures, guest waits
// ============================================================

interface LiveFixture {
  id: number;
  league_name: string;
  league_country: string;
  home_team_id: number;
  home_team_name: string;
  away_team_id: number;
  away_team_name: string;
  home_score: number;
  away_score: number;
  status: string;
  minute: number | null;
}

const MatchSelectionScreen: React.FC<{
  room: Room;
  isHost: boolean;
  playerId: string;
  selectFixture: (roomId: string, playerId: string, fixtureId: number) => Promise<unknown>;
  selectLiveFixture: (roomId: string, playerId: string, fixtureId: number, snapshot: {
    fixture_id: number;
    league: { id: number; name: string; country: string };
    home: { id: number; name: string; logo: null };
    away: { id: number; name: string; logo: null };
    kickoff_at: string;
    venue: null;
  }) => Promise<unknown>;
  error: string | null;
}> = ({ room, isHost, playerId, selectFixture, selectLiveFixture, error }) => {
  const { fixtures, loading: fixturesLoading, refreshAll, activeLeague, setActiveLeague } = useFixtures();
  const [selecting, setSelecting] = useState(false);
  const [showLive, setShowLive] = useState(false);
  const [liveFixtures, setLiveFixtures] = useState<LiveFixture[]>([]);
  const [liveLoading, setLiveLoading] = useState(false);

  const fetchLive = async () => {
    setLiveLoading(true);
    try {
      const { data } = await supabase
        .from('fixtures_cache')
        .select('*')
        .eq('status', 'LIVE');

      if (data) {
        const mapped: LiveFixture[] = data.map((row) => {
          let liveInfo = { home_score: 0, away_score: 0, minute: null as number | null, status: 'Live' };
          try { if (row.league_logo) liveInfo = JSON.parse(row.league_logo); } catch (_) {}
          return {
            id: row.id,
            league_name: row.league_name,
            league_country: row.league_country,
            home_team_id: row.home_team_id,
            home_team_name: row.home_team_name,
            away_team_id: row.away_team_id,
            away_team_name: row.away_team_name,
            home_score: liveInfo.home_score,
            away_score: liveInfo.away_score,
            status: liveInfo.status,
            minute: liveInfo.minute,
          };
        });
        setLiveFixtures(mapped);
      }
    } catch (e) {
      console.error('Failed to fetch live fixtures:', e);
    }
    setLiveLoading(false);
  };

  const handleToggleLive = () => {
    const next = !showLive;
    setShowLive(next);
    if (next && liveFixtures.length === 0) fetchLive();
  };

  const handleSelect = async (fixture: CachedFixture) => {
    if (!isHost || selecting) return;
    setSelecting(true);
    await selectFixture(room.id, playerId, fixture.id);
    setSelecting(false);
  };

  const handleSelectLive = async (fixture: LiveFixture) => {
    if (!isHost || selecting) return;
    setSelecting(true);
    const snapshot = {
      fixture_id:  fixture.id,
      league:      { id: 0, name: fixture.league_name, country: fixture.league_country },
      home:        { id: fixture.home_team_id, name: fixture.home_team_name, logo: null },
      away:        { id: fixture.away_team_id, name: fixture.away_team_name, logo: null },
      kickoff_at:  new Date().toISOString(),
      venue:       null,
    };
    await selectLiveFixture(room.id, playerId, fixture.id, snapshot);
    setSelecting(false);
  };

  const leagues = [
    { id: 39, name: 'EPL' }, { id: 140, name: 'La Liga' },
    { id: 78, name: 'Bund.' }, { id: 135, name: 'Serie A' },
    { id: 61, name: 'Ligue 1' }, { id: 2, name: 'UCL' },
  ];

  // Guest sees waiting screen
  if (!isHost) {
    return (
      <PageWrapper>
        <div className="flex flex-col items-center justify-center min-h-[100dvh] px-6">
          <Logo size="sm" />
          <div className="mt-12 text-center">
            <div className="text-5xl mb-4">⚽</div>
            <p className="text-white/60 font-medium text-lg">
              {room.host_name} is picking a match...
            </p>
            <div className="mt-4 flex justify-center gap-1">
              {[0, 1, 2].map(i => (
                <span
                  key={i}
                  className="w-2 h-2 rounded-full bg-emerald-400"
                  style={{
                    animation: 'pulse 1.5s ease-in-out infinite',
                    animationDelay: `${i * 0.3}s`,
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </PageWrapper>
    );
  }

  return (
    <PageWrapper>
      <div className="min-h-[100dvh] px-6 py-8">
        <div className="flex items-center justify-between mb-6">
          <Logo size="sm" />
          <span className="text-white/30 text-sm">
            {room.host_name} vs {room.guest_name}
          </span>
        </div>

        <h2 className="text-2xl font-black mb-1">Pick a Match</h2>
        <p className="text-white/40 text-sm mb-4">Choose the match you'll be predicting</p>

        {/* League filter */}
        <div className="flex gap-2 overflow-x-auto pb-3 mb-4">
          <button
            onClick={() => setActiveLeague(null)}
            className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition-all
              ${!activeLeague ? 'bg-white/15 text-white' : 'bg-white/5 text-white/30'}`}
          >
            All
          </button>
          {leagues.map(l => (
            <button
              key={l.id}
              onClick={() => setActiveLeague(l.id)}
              className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition-all
                ${activeLeague === l.id ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/5 text-white/30'}`}
            >
              {l.name}
            </button>
          ))}
        </div>

        {/* Live Now toggle */}
        <button
          onClick={handleToggleLive}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold mb-4 transition-all border
            ${showLive
              ? 'bg-red-500/20 border-red-500/40 text-red-400'
              : 'bg-white/5 border-white/10 text-white/50 hover:text-white/80'}`}
        >
          <span className={`w-2 h-2 rounded-full ${showLive ? 'bg-red-500 animate-pulse' : 'bg-white/30'}`} />
          Live Now
          {showLive && liveFixtures.length > 0 && (
            <span className="ml-1 text-xs font-normal opacity-70">{liveFixtures.length} matches</span>
          )}
        </button>

        {/* Live fixtures section */}
        {showLive && (
          <div className="mb-6">
            {liveLoading ? (
              <Spinner text="Fetching live matches..." />
            ) : liveFixtures.length === 0 ? (
              <Card className="p-4 text-center mb-4">
                <p className="text-white/40 text-sm">No live matches right now</p>
              </Card>
            ) : (
              <div className="space-y-2 max-w-lg mx-auto mb-4">
                {liveFixtures.map(fixture => (
                  <Card
                    key={fixture.id}
                    onClick={() => handleSelectLive(fixture)}
                    className="p-4 hover:border-red-500/30 border-red-500/10"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-white/40 uppercase tracking-wider">
                        {fixture.league_name}{fixture.league_country ? ` · ${fixture.league_country}` : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                        <span className="text-xs text-red-400 font-bold">
                          {fixture.minute ? `${fixture.minute}'` : fixture.status}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex-1 text-right pr-3">
                        <p className="font-bold text-base">{fixture.home_team_name}</p>
                      </div>
                      <div className="flex-shrink-0 px-3 py-1 rounded-lg bg-white/10 text-center min-w-[60px]">
                        <p className="text-lg font-black tabular-nums">
                          {fixture.home_score} - {fixture.away_score}
                        </p>
                      </div>
                      <div className="flex-1 text-left pl-3">
                        <p className="font-bold text-base">{fixture.away_team_name}</p>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
            <div className="w-full h-px bg-white/10 mb-6" />
          </div>
        )}

        {/* Refresh button */}
        <button
          onClick={refreshAll}
          className="text-xs text-white/30 hover:text-white/60 mb-4 block"
        >
          🔄 Refresh fixtures from API
        </button>

        {error && (
          <div className="mb-4 px-4 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
            {error}
          </div>
        )}

        {fixturesLoading ? (
          <Spinner text="Loading matches..." />
        ) : fixtures.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="text-5xl mb-3">😴</p>
            <p className="text-white/40">No upcoming matches found</p>
            <p className="text-white/20 text-sm mt-1">
              Try refreshing or check back before the next matchday
            </p>
          </Card>
        ) : (
          <div className="space-y-3 max-w-lg mx-auto">
            {fixtures.map(fixture => {
              const kickoff = new Date(fixture.kickoff_at);
              const timeStr = kickoff.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
              const dateStr = kickoff.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });

              return (
                <Card
                  key={fixture.id}
                  onClick={() => handleSelect(fixture)}
                  className="p-4 hover:border-emerald-500/30"
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-white/40 uppercase tracking-wider">
                      {fixture.league_name}
                    </span>
                    <span className="text-xs text-white/30">{dateStr} · {timeStr}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex-1 text-right pr-3">
                      <p className="font-bold text-base">{fixture.home_team_name}</p>
                      <p className="text-white/30 text-xs">Home</p>
                    </div>
                    <div className="flex-shrink-0 w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
                      <span className="text-white/30 font-black text-xs">VS</span>
                    </div>
                    <div className="flex-1 text-left pl-3">
                      <p className="font-bold text-base">{fixture.away_team_name}</p>
                      <p className="text-white/30 text-xs">Away</p>
                    </div>
                  </div>
                  {fixture.venue && (
                    <p className="text-white/20 text-xs text-center mt-2">📍 {fixture.venue}</p>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </PageWrapper>
  );
};

// ============================================================
// DRAFT — the core gameplay screen
// ============================================================

const DraftScreen: React.FC<{ room: Room; playerId: string; isHost: boolean }> = ({
  room, playerId, isHost,
}) => {
  const {
    picks, currentPickNumber, timeLeft, isMyTurn, isDraftComplete,
    availablePredictions, getPlayerPicks, getDrafterForPick, makePick,
  } = useDraft(room, playerId);

  const [categoryFilter, setCategoryFilter] = useState<PredictionCategory | 'all'>('all');
  const [justPicked, setJustPicked] = useState<string | null>(null);

  const myName = isHost ? room.host_name : room.guest_name;
  const opponentName = isHost ? room.guest_name : room.host_name;
  const opponentId = isHost ? room.guest_player_id : room.host_player_id;

  const myPicks = getPlayerPicks(playerId);
  const opponentPicks = opponentId ? getPlayerPicks(opponentId) : [];

  const snapshot = room.fixture_snapshot;

  const handlePick = async (key: string) => {
    if (!isMyTurn) return;
    setJustPicked(key);
    await makePick(key);
    setTimeout(() => setJustPicked(null), 600);
  };

  const filteredPredictions = categoryFilter === 'all'
    ? availablePredictions
    : availablePredictions.filter(p => p.category === categoryFilter);

  const currentDrafterName = room.current_drafter === room.host_player_id
    ? room.host_name
    : room.guest_name;

  return (
    <PageWrapper>
      <div className="min-h-[100dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 pt-6 pb-4 bg-black/30 backdrop-blur-md border-b border-white/5 sticky top-0 z-20">
          {snapshot && (
            <div className="text-center mb-3">
              <p className="text-white/30 text-xs font-bold uppercase tracking-wider">
                {snapshot.home.name} vs {snapshot.away.name}
              </p>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <PlayerBadge name={myName || '???'} isHost={isHost} isActive={isMyTurn} size="sm" />
            {!isDraftComplete ? (
              <TimerRing seconds={timeLeft} maxSeconds={PICK_TIMER_SECONDS} />
            ) : (
              <div className="w-16 h-16 flex items-center justify-center text-2xl">✅</div>
            )}
            <PlayerBadge name={opponentName || '???'} isActive={!isMyTurn && !isDraftComplete} size="sm" />
          </div>

          <div className="mt-3 text-center">
            {isDraftComplete ? (
              <p className="text-emerald-400 font-bold text-sm animate-pulse">
                Draft complete! Locking in picks...
              </p>
            ) : (
              <p className={`text-sm font-bold ${isMyTurn ? 'text-emerald-400' : 'text-white/40'}`}>
                {isMyTurn ? '⚡ YOUR PICK' : `${currentDrafterName} is picking...`}
                <span className="text-white/20 ml-2">
                  Pick {currentPickNumber + 1}/{TOTAL_PICKS}
                </span>
              </p>
            )}
          </div>
        </div>

        {/* Picks summary */}
        <div className="px-4 py-3 border-b border-white/5">
          <div className="flex gap-4">
            <div className="flex-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/30 mb-1.5">
                Your Picks ({myPicks.length}/5)
              </p>
              <div className="space-y-1">
                {myPicks.length === 0 ? (
                  <p className="text-white/15 text-xs">No picks yet</p>
                ) : myPicks.map(p => (
                  <div key={p.id} className="flex items-center gap-1.5 text-xs">
                    <span>{p.prediction.icon}</span>
                    <span className="text-white/60 truncate">{p.prediction.name}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="w-px bg-white/10" />
            <div className="flex-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/30 mb-1.5">
                {opponentName}'s ({opponentPicks.length}/5)
              </p>
              <div className="space-y-1">
                {opponentPicks.length === 0 ? (
                  <p className="text-white/15 text-xs">No picks yet</p>
                ) : opponentPicks.map(p => (
                  <div key={p.id} className="flex items-center gap-1.5 text-xs">
                    <span>{p.prediction.icon}</span>
                    <span className="text-white/60 truncate">{p.prediction.name}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Category filters */}
        <div className="px-4 py-3 overflow-x-auto flex gap-2 border-b border-white/5">
          <button
            onClick={() => setCategoryFilter('all')}
            className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition-all
              ${categoryFilter === 'all' ? 'bg-white/15 text-white' : 'bg-white/5 text-white/30'}`}
          >
            All
          </button>
          {CATEGORIES.map(cat => (
            <button
              key={cat.id}
              onClick={() => setCategoryFilter(cat.id)}
              className="flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition-all"
              style={{
                backgroundColor: categoryFilter === cat.id ? `${cat.color}25` : 'rgba(255,255,255,0.03)',
                color: categoryFilter === cat.id ? 'white' : 'rgba(255,255,255,0.3)',
                borderColor: categoryFilter === cat.id ? `${cat.color}50` : 'transparent',
                borderWidth: '1px',
                borderStyle: 'solid',
              }}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Available predictions */}
        <div className="flex-1 px-4 py-4 pb-24 overflow-y-auto">
          {!isDraftComplete && (
            <div className="space-y-2">
              {filteredPredictions.map(pred => {
                const isPickedByMe = myPicks.some(p => p.prediction_key === pred.key);
                const isPickedByOpp = opponentPicks.some(p => p.prediction_key === pred.key);
                const isPicked = isPickedByMe || isPickedByOpp;

                return (
                  <div
                    key={pred.key}
                    className={`transition-all duration-300 ${justPicked === pred.key ? 'scale-95 opacity-50' : ''}`}
                  >
                    <PredictionChip
                      prediction={pred}
                      onClick={() => handlePick(pred.key)}
                      disabled={!isMyTurn || isPicked}
                      picked={isPicked}
                      pickedBy={isPickedByMe ? 'you' : isPickedByOpp ? 'opponent' : undefined}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom prompt */}
        {isMyTurn && !isDraftComplete && (
          <div className="fixed bottom-0 left-0 right-0 bg-gradient-to-t from-[#0a0a0f] via-[#0a0a0f] to-transparent pt-8 pb-6 px-6 pointer-events-none z-20">
            <div className="text-center pointer-events-auto">
              <p className="text-emerald-400 text-sm font-bold animate-bounce">
                ↑ Tap a prediction to pick it
              </p>
            </div>
          </div>
        )}
      </div>
    </PageWrapper>
  );
};

// ============================================================
// MATCH LIVE — draft done, waiting for match to finish
// ============================================================

interface LiveScore {
  home: number | null;
  away: number | null;
  minute: number | null;
  status: string;
  home_name: string;
  away_name: string;
  updated_at: string;
}

/** Best-effort prediction status based on live score only (goals/result categories). */
function getLivePickStatus(key: string, live: LiveScore): 'winning' | 'losing' | 'pending' {
  const h = live.home ?? 0;
  const a = live.away ?? 0;
  const total = h + a;
  const map: Record<string, boolean> = {
    goals_over_0_5: total >= 1,
    goals_over_1_5: total >= 2,
    goals_over_2_5: total >= 3,
    goals_over_3_5: total >= 4,
    goals_over_4_5: total >= 5,
    btts_yes: h >= 1 && a >= 1,
    clean_sheet_either: h === 0 || a === 0,
    home_win: h > a,
    away_win: a > h,
    draw: h === a,
  };
  if (key in map) return map[key] ? 'winning' : 'losing';
  return 'pending';
}

const MatchLiveScreen: React.FC<{ room: Room; playerId: string; isHost: boolean }> = ({
  room, playerId, isHost,
}) => {
  const { getPlayerPicks } = useDraft(room, playerId);

  // Trigger live-scores immediately on mount so we don't wait up to 60s for the cron
  useEffect(() => {
    supabase.functions.invoke('live-scores');
  }, []);

  const myName = isHost ? room.host_name : room.guest_name;
  const opponentName = isHost ? room.guest_name : room.host_name;
  const opponentId = isHost ? room.guest_player_id : room.host_player_id;

  const myPicks = getPlayerPicks(playerId);
  const opponentPicks = opponentId ? getPlayerPicks(opponentId) : [];

  const snapshot = room.fixture_snapshot;
  const stats = room.match_stats as {
    live_score?: LiveScore;
    pick_results?: Record<string, 'correct' | 'incorrect' | 'pending'>;
  } | null;
  const live = stats?.live_score ?? null;
  const pickResults = stats?.pick_results ?? {};

  const isLive = live && ['In progress', 'Started', '1st half', '2nd half', 'HT'].includes(live.status);

  return (
    <PageWrapper>
      <div className="min-h-[100dvh] px-6 py-8">
        <div className="text-center mb-6">
          <Logo size="sm" />
        </div>

        {/* Live scoreboard */}
        <Card className="mb-6 p-5 text-center">
          {isLive ? (
            <>
              <div className="flex items-center justify-center gap-2 mb-3">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                <span className="text-red-400 text-xs font-bold uppercase tracking-wider">
                  Live {live!.minute ? `· ${live!.minute}'` : ''}
                </span>
              </div>
              <div className="flex items-center justify-center gap-4">
                <p className="font-bold text-base flex-1 text-right">{live!.home_name}</p>
                <div className="bg-white/10 rounded-xl px-5 py-2 min-w-[80px] text-center">
                  <p className="text-3xl font-black tabular-nums">
                    {live!.home ?? 0} - {live!.away ?? 0}
                  </p>
                </div>
                <p className="font-bold text-base flex-1 text-left">{live!.away_name}</p>
              </div>
            </>
          ) : live ? (
            <>
              <p className="text-white/40 text-xs font-bold uppercase tracking-wider mb-2">
                {live.status}
              </p>
              <p className="font-bold">{live.home_name} {live.home ?? '-'} - {live.away ?? '-'} {live.away_name}</p>
            </>
          ) : (
            <>
              <p className="text-white/40 text-xs font-bold uppercase tracking-wider mb-2">
                Picks Locked In
              </p>
              {snapshot && (
                <>
                  <p className="font-bold">{snapshot.home.name} vs {snapshot.away.name}</p>
                  <div className="mt-3 flex items-center justify-center gap-2 text-white/30">
                    <span className="w-1.5 h-1.5 rounded-full bg-white/30 animate-pulse" />
                    <span className="text-xs">Waiting for kick-off...</span>
                  </div>
                </>
              )}
            </>
          )}
        </Card>

        {/* Side by side picks with live status */}
        <div className="grid grid-cols-2 gap-3 max-w-lg mx-auto">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-400/60 mb-3 text-center">
              {myName}'s Picks
            </p>
            <div className="space-y-2">
              {myPicks.map(p => {
                const serverGrade = pickResults[p.id];
                const liveStatus = serverGrade === 'correct' ? 'winning'
                  : serverGrade === 'incorrect' ? 'losing'
                  : live ? getLivePickStatus(p.prediction_key, live)
                  : 'pending';
                return (
                  <div key={p.id} className={`
                    rounded-xl px-3 py-2 border text-xs flex items-center gap-2
                    ${liveStatus === 'winning' ? 'bg-emerald-500/10 border-emerald-500/30' :
                      liveStatus === 'losing' ? 'bg-red-500/10 border-red-500/20' :
                      'bg-white/5 border-white/10'}
                  `}>
                    <span>{p.prediction.icon}</span>
                    <span className="truncate text-white/70">{p.prediction.name}</span>
                    {liveStatus === 'winning' && <span className="ml-auto text-emerald-400">✓</span>}
                    {liveStatus === 'losing' && <span className="ml-auto text-red-400">✗</span>}
                  </div>
                );
              })}
            </div>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-red-400/60 mb-3 text-center">
              {opponentName}'s
            </p>
            <div className="space-y-2">
              {opponentPicks.map(p => {
                const serverGrade = pickResults[p.id];
                const liveStatus = serverGrade === 'correct' ? 'winning'
                  : serverGrade === 'incorrect' ? 'losing'
                  : live ? getLivePickStatus(p.prediction_key, live)
                  : 'pending';
                return (
                  <div key={p.id} className={`
                    rounded-xl px-3 py-2 border text-xs flex items-center gap-2
                    ${liveStatus === 'winning' ? 'bg-emerald-500/10 border-emerald-500/30' :
                      liveStatus === 'losing' ? 'bg-red-500/10 border-red-500/20' :
                      'bg-white/5 border-white/10'}
                  `}>
                    <span>{p.prediction.icon}</span>
                    <span className="truncate text-white/70">{p.prediction.name}</span>
                    {liveStatus === 'winning' && <span className="ml-auto text-emerald-400">✓</span>}
                    {liveStatus === 'losing' && <span className="ml-auto text-red-400">✗</span>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {live && (
          <p className="text-center text-white/20 text-xs mt-6">
            Updated {new Date(live.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </p>
        )}
      </div>
    </PageWrapper>
  );
};

// ============================================================
// RESULTS — who drinks?
// ============================================================

const ResultsScreen: React.FC<{ room: Room; playerId: string; isHost: boolean }> = ({
  room, playerId, isHost,
}) => {
  const navigate = useNavigate();
  const { result, loading } = useResults(room);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (result) {
      const timer = setTimeout(() => setRevealed(true), 1500);
      return () => clearTimeout(timer);
    }
  }, [result]);

  if (loading || !result) {
    return (
      <PageWrapper>
        <div className="flex flex-col items-center justify-center min-h-[100dvh] px-6">
          <Logo size="sm" />
          <div className="mt-12"><Spinner text="Calculating results..." /></div>
        </div>
      </PageWrapper>
    );
  }

  const snapshot = room.fixture_snapshot;
  const stats = room.match_stats as Record<string, unknown> | null;

  const myPicks = isHost ? result.hostPicks : result.guestPicks;
  const theirPicks = isHost ? result.guestPicks : result.hostPicks;
  const myCorrect = isHost ? result.hostCorrect : result.guestCorrect;
  const theirCorrect = isHost ? result.guestCorrect : result.hostCorrect;
  const myName = isHost ? room.host_name : room.guest_name;
  const theirName = isHost ? room.guest_name : room.host_name;

  // Your correct picks = opponent's drinks
  const myDrinks = theirCorrect;
  const theirDrinks = myCorrect;

  const iWon = result.winnerId === playerId;
  const tie = result.winnerId === null;

  return (
    <PageWrapper>
      <div className="min-h-[100dvh] px-6 py-8">
        {/* Match info */}
        {snapshot && (
          <div className="text-center mb-6">
            <p className="text-white/30 text-xs font-bold uppercase tracking-wider">Full Time</p>
            <p className="font-bold text-white/60 mt-1">
              {snapshot.home.name} vs {snapshot.away.name}
            </p>
          </div>
        )}

        {/* Winner declaration */}
        <div className={`
          text-center py-8 mb-8 rounded-3xl border transition-all duration-1000
          ${!revealed ? 'opacity-0 scale-90' : 'opacity-100 scale-100'}
          ${tie ? 'bg-yellow-500/10 border-yellow-500/30'
            : iWon ? 'bg-emerald-500/10 border-emerald-500/30 shadow-[0_0_60px_rgba(16,185,129,0.15)]'
            : 'bg-red-500/10 border-red-500/30'}
        `}>
          <div className="text-6xl mb-3">{tie ? '🤝' : iWon ? '🏆' : '🍺'}</div>
          <h1 className={`text-3xl font-black ${tie ? 'text-yellow-400' : iWon ? 'text-emerald-400' : 'text-red-400'}`}>
            {tie ? "IT'S A TIE!" : iWon ? 'YOU WIN!' : 'YOU LOSE!'}
          </h1>
          <p className="text-white/50 mt-2">
            {tie ? 'Both drink equally. Fair is fair.'
              : iWon ? `${theirName} drinks ${theirDrinks} sips 🍻`
              : `You drink ${myDrinks} sips 🍻`}
          </p>
        </div>

        {/* Tallies */}
        <div className={`
          grid grid-cols-2 gap-4 mb-8 transition-all duration-1000 delay-300
          ${!revealed ? 'opacity-0 translate-y-4' : 'opacity-100 translate-y-0'}
        `}>
          <Card className="p-5 text-center" glow={iWon || tie}>
            <p className="text-white/40 text-xs font-bold uppercase tracking-wider mb-2">{myName}</p>
            <p className="text-4xl font-black text-emerald-400 mb-1">{myCorrect}/5</p>
            <p className="text-white/30 text-xs">predictions hit</p>
          </Card>
          <Card className="p-5 text-center" glow={!iWon && !tie}>
            <p className="text-white/40 text-xs font-bold uppercase tracking-wider mb-2">{theirName}</p>
            <p className="text-4xl font-black text-red-400 mb-1">{theirCorrect}/5</p>
            <p className="text-white/30 text-xs">predictions hit</p>
          </Card>
        </div>

        {/* Pick breakdown */}
        <div className={`
          space-y-6 transition-all duration-1000 delay-500
          ${!revealed ? 'opacity-0 translate-y-4' : 'opacity-100 translate-y-0'}
        `}>
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white/40 mb-3">Your Predictions</h3>
            <div className="space-y-2">
              {myPicks.map(p => (
                <PredictionChip
                  key={p.pick.id}
                  prediction={p.prediction}
                  result={p.pick.result}
                  size="sm"
                />
              ))}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white/40 mb-3">{theirName}'s Predictions</h3>
            <div className="space-y-2">
              {theirPicks.map(p => (
                <PredictionChip
                  key={p.pick.id}
                  prediction={p.prediction}
                  result={p.pick.result}
                  size="sm"
                />
              ))}
            </div>
          </div>
        </div>

        <div className="mt-10 pb-8">
          <Button variant="primary" size="lg" glow className="w-full text-center" onClick={() => navigate('/')}>
            🔄 Play Again
          </Button>
        </div>
      </div>
    </PageWrapper>
  );
};
