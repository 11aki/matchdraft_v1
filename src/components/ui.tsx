// ============================================================
// Shared UI Components
// Bold, game-like components. Dark theme.
// Updated to use correct types from the integrated schema.
// ============================================================

import React from 'react';
import type { PredictionOption, PredictionCategory } from '../types';

// ---- BUTTON ----

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  glow?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  glow = false,
  className = '',
  disabled,
  ...props
}) => {
  const base = 'font-bold rounded-2xl transition-all duration-200 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 select-none';

  const variants = {
    primary: 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-black hover:from-emerald-400 hover:to-cyan-400',
    secondary: 'bg-white/10 text-white border border-white/20 hover:bg-white/20',
    danger: 'bg-gradient-to-r from-red-500 to-orange-500 text-black hover:from-red-400 hover:to-orange-400',
    ghost: 'bg-transparent text-white/60 hover:text-white hover:bg-white/5',
  };

  const sizes = {
    sm: 'px-4 py-2 text-sm',
    md: 'px-6 py-3 text-base',
    lg: 'px-8 py-4 text-lg',
  };

  const glowClass = glow ? 'shadow-[0_0_30px_rgba(16,185,129,0.4)]' : '';

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${glowClass} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <span className="flex items-center justify-center gap-2">
          <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
          Loading...
        </span>
      ) : children}
    </button>
  );
};

// ---- PREDICTION CHIP ----

const categoryColors: Record<PredictionCategory, string> = {
  goals: 'from-cyan-500/20 to-cyan-600/20 border-cyan-500/40 text-cyan-300',
  corners: 'from-violet-500/20 to-purple-600/20 border-violet-500/40 text-violet-300',
  cards: 'from-yellow-500/20 to-amber-600/20 border-yellow-500/40 text-yellow-300',
  events: 'from-red-500/20 to-rose-600/20 border-red-500/40 text-red-300',
  result: 'from-emerald-500/20 to-green-600/20 border-emerald-500/40 text-emerald-300',
  shots: 'from-orange-500/20 to-amber-600/20 border-orange-500/40 text-orange-300',
  fouls: 'from-slate-500/20 to-slate-600/20 border-slate-500/40 text-slate-300',
  offsides: 'from-purple-500/20 to-fuchsia-600/20 border-purple-500/40 text-purple-300',
};

interface PredictionChipProps {
  prediction: PredictionOption;
  onClick?: () => void;
  disabled?: boolean;
  picked?: boolean;
  pickedBy?: 'you' | 'opponent';
  result?: 'correct' | 'incorrect' | null;
  size?: 'sm' | 'md';
}

export const PredictionChip: React.FC<PredictionChipProps> = ({
  prediction,
  onClick,
  disabled,
  picked,
  pickedBy,
  result,
  size = 'md',
}) => {
  const colorClasses = categoryColors[prediction.category];
  const isClickable = onClick && !disabled && !picked;

  let stateClasses = '';
  if (picked && pickedBy === 'you') stateClasses = 'ring-2 ring-emerald-400/60';
  if (picked && pickedBy === 'opponent') stateClasses = 'ring-2 ring-red-400/60 opacity-60';
  if (result === 'correct') stateClasses = 'ring-2 ring-emerald-400 bg-emerald-500/20';
  if (result === 'incorrect') stateClasses = 'opacity-40 line-through';

  const sizeClasses = size === 'sm' ? 'px-3 py-2 text-sm' : 'px-4 py-3';

  return (
    <button
      onClick={isClickable ? onClick : undefined}
      disabled={disabled || picked}
      className={`
        w-full flex items-center gap-3 rounded-xl border
        bg-gradient-to-r ${colorClasses} ${stateClasses} ${sizeClasses}
        transition-all duration-200
        ${isClickable ? 'hover:scale-[1.02] hover:brightness-125 active:scale-[0.98] cursor-pointer' : ''}
        ${disabled && !picked ? 'opacity-30 cursor-not-allowed' : ''}
      `}
    >
      <span className="text-xl flex-shrink-0">{prediction.icon}</span>
      <div className="flex-1 text-left">
        <span className="font-medium">{prediction.name}</span>
        {size === 'md' && (
          <p className="text-xs opacity-60 mt-0.5">{prediction.description}</p>
        )}
      </div>
      {result === 'correct' && <span className="text-lg">✅</span>}
      {result === 'incorrect' && <span className="text-lg">❌</span>}
    </button>
  );
};

// ---- PLAYER BADGE ----

interface PlayerBadgeProps {
  name: string;
  isHost?: boolean;
  isActive?: boolean;
  size?: 'sm' | 'md';
}

export const PlayerBadge: React.FC<PlayerBadgeProps> = ({
  name,
  isHost,
  isActive,
  size = 'md',
}) => {
  const sizeClasses = size === 'sm'
    ? 'px-3 py-1.5 text-sm'
    : 'px-4 py-2 text-base';

  return (
    <div className={`
      inline-flex items-center gap-2 rounded-full
      ${isActive ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-300' :
                   'bg-white/5 border border-white/10 text-white/70'}
      ${sizeClasses}
      transition-all duration-300
      ${isActive ? 'shadow-[0_0_15px_rgba(16,185,129,0.2)]' : ''}
    `}>
      {isActive && (
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
      )}
      <span className="font-bold truncate max-w-[80px]">{name}</span>
      {isHost && (
        <span className="text-xs bg-white/10 px-1.5 py-0.5 rounded-full">HOST</span>
      )}
    </div>
  );
};

// ---- CARD WRAPPER ----

interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  glow?: boolean;
}

export const Card: React.FC<CardProps> = ({ children, className = '', onClick, glow }) => (
  <div
    onClick={onClick}
    className={`
      rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm
      ${onClick ? 'cursor-pointer hover:bg-white/10 hover:border-white/20 active:scale-[0.98] transition-all duration-200' : ''}
      ${glow ? 'shadow-[0_0_30px_rgba(16,185,129,0.15)]' : ''}
      ${className}
    `}
  >
    {children}
  </div>
);

// ---- TIMER RING ----

interface TimerRingProps {
  seconds: number;
  maxSeconds: number;
}

export const TimerRing: React.FC<TimerRingProps> = ({ seconds, maxSeconds }) => {
  const pct = seconds / maxSeconds;
  const circumference = 2 * Math.PI * 28;
  const offset = circumference * (1 - pct);
  const color = pct > 0.5 ? '#10b981' : pct > 0.2 ? '#f59e0b' : '#ef4444';

  return (
    <div className="relative w-16 h-16 flex-shrink-0">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r="28" fill="none" stroke="white" strokeOpacity="0.1" strokeWidth="4" />
        <circle
          cx="32" cy="32" r="28" fill="none"
          stroke={color} strokeWidth="4" strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-1000 ease-linear"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-mono font-bold text-lg" style={{ color }}>
        {seconds}
      </span>
    </div>
  );
};

// ---- PAGE WRAPPER ----

export const PageWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-[100dvh] bg-[#0a0a0f] text-white overflow-x-hidden">
    <div
      className="fixed inset-0 opacity-[0.03] pointer-events-none z-0"
      style={{
        backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E")`,
      }}
    />
    <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[600px] h-[400px] bg-emerald-500/8 rounded-full blur-[120px] pointer-events-none z-0" />
    <div className="relative z-10">
      {children}
    </div>
  </div>
);

// ---- LOADING SPINNER ----

export const Spinner: React.FC<{ text?: string }> = ({ text }) => (
  <div className="flex flex-col items-center justify-center gap-3 py-12">
    <div className="w-10 h-10 border-3 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
    {text && <p className="text-white/50 text-sm">{text}</p>}
  </div>
);

// ---- LOGO ----

export const Logo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const textSize = size === 'lg' ? 'text-4xl' : 'text-xl';
  return (
    <div className={`font-black ${textSize} tracking-tighter`}>
      <span className="text-emerald-400">Match</span>
      <span className="text-cyan-400">Draft</span>
      <span className="ml-1 text-lg">⚽</span>
    </div>
  );
};
