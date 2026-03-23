// ============================================================
// Landing Page — Create or join a room
// Uses ephemeral sessionStorage UUID (no Supabase Auth)
// ============================================================

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useRoom } from '../hooks/useRoom';
import { PageWrapper, Button, Card, Logo } from '../components/ui';

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { playerId, setName } = useAuth();
  const { createRoom, joinRoom, loading, error } = useRoom();

  const [name, setNameInput] = useState('');
  const [mode, setMode] = useState<'idle' | 'join'>('idle');
  const [joinCode, setJoinCode] = useState('');

  const handleCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setName(trimmed);
    const room = await createRoom(playerId, trimmed);
    if (room) navigate(`/room/${room.code}`);
  };

  const handleJoin = async () => {
    const trimmed = name.trim();
    if (!trimmed || !joinCode.trim()) return;
    setName(trimmed);
    const room = await joinRoom(joinCode.trim(), playerId, trimmed);
    if (room) navigate(`/room/${room.code}`);
  };

  return (
    <PageWrapper>
      <div className="flex flex-col items-center justify-center min-h-[100dvh] px-6 py-12">
        {/* Hero */}
        <div className="mb-12 text-center">
          <Logo size="lg" />
          <p className="mt-3 text-white/40 text-sm font-medium tracking-wide uppercase">
            Draft predictions. Watch the match. Loser drinks.
          </p>
        </div>

        {/* Name input */}
        <Card className="w-full max-w-sm p-6 mb-6">
          <label className="block text-white/50 text-xs font-bold uppercase tracking-wider mb-2">
            Your Name
          </label>
          <input
            type="text"
            value={name}
            onChange={e => setNameInput(e.target.value)}
            placeholder="e.g. Ronaldo69"
            maxLength={20}
            className="
              w-full bg-white/5 border border-white/10 rounded-xl
              px-4 py-3 text-white placeholder:text-white/20
              focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/30
              transition-all text-lg font-medium
            "
          />
        </Card>

        {/* Actions */}
        <div className="w-full max-w-sm space-y-3">
          <Button
            variant="primary"
            size="lg"
            glow
            className="w-full text-center"
            onClick={handleCreate}
            disabled={!name.trim()}
            loading={loading && mode === 'idle'}
          >
            ⚡ Create Room
          </Button>

          {mode === 'idle' ? (
            <Button
              variant="secondary"
              size="lg"
              className="w-full text-center"
              onClick={() => setMode('join')}
              disabled={!name.trim()}
            >
              🔗 Join with Code
            </Button>
          ) : (
            <Card className="p-4 space-y-3">
              <input
                type="text"
                value={joinCode}
                onChange={e => setJoinCode(e.target.value.toUpperCase())}
                placeholder="ENTER CODE"
                maxLength={6}
                className="
                  w-full bg-white/5 border border-white/10 rounded-xl
                  px-4 py-3 text-white text-center placeholder:text-white/20
                  focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/30
                  transition-all text-2xl font-mono font-bold tracking-[0.3em]
                "
                autoFocus
              />
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="flex-1"
                  onClick={() => { setMode('idle'); setJoinCode(''); }}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  className="flex-1"
                  onClick={handleJoin}
                  disabled={joinCode.length < 6}
                  loading={loading}
                >
                  Join →
                </Button>
              </div>
            </Card>
          )}
        </div>

        {/* Error */}
        {error && (
          <div className="mt-4 px-4 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm text-center max-w-sm">
            {error}
          </div>
        )}

        <p className="mt-12 text-white/20 text-xs text-center">
          Pick a match. Draft your predictions. Loser drinks. 🍻
        </p>
      </div>
    </PageWrapper>
  );
};
