// ============================================================
// Prediction Catalog — matches Architecture Spec Section 6.1
// and Appendix B exactly. Keys match is_valid_prediction_key().
// ============================================================

import type { PredictionOption, PredictionCategory } from '../types';

export const PREDICTION_CATALOG: PredictionOption[] = [
  // GOALS
  { key: 'goals_over_0_5', name: '1+ goals in match', category: 'goals', icon: '⚽', description: 'At least one goal is scored' },
  { key: 'goals_over_1_5', name: '2+ goals in match', category: 'goals', icon: '⚽', description: 'Two or more goals total' },
  { key: 'goals_over_2_5', name: '3+ goals in match', category: 'goals', icon: '⚽', description: 'Three or more goals total' },
  { key: 'goals_over_3_5', name: '4+ goals in match', category: 'goals', icon: '⚽', description: 'Four or more goals total' },
  { key: 'goals_over_4_5', name: '5+ goals in match', category: 'goals', icon: '⚽', description: 'Five or more goals total — big game energy' },
  { key: 'btts_yes', name: 'Both teams score', category: 'goals', icon: '⚽', description: 'Each team scores at least once' },
  { key: 'clean_sheet_either', name: 'A clean sheet is kept', category: 'goals', icon: '🧤', description: 'At least one team scores zero' },

  // CORNERS
  { key: 'corners_over_8_5', name: '9+ total corners', category: 'corners', icon: '🚩', description: 'Nine or more corner kicks combined' },
  { key: 'corners_over_10_5', name: '11+ total corners', category: 'corners', icon: '🚩', description: 'Eleven or more corners — an attacking game' },
  { key: 'corners_under_8_5', name: 'Under 9 total corners', category: 'corners', icon: '🚩', description: 'Eight or fewer corner kicks combined' },

  // CARDS
  { key: 'cards_over_3_5', name: '4+ total cards', category: 'cards', icon: '🟨', description: 'Four or more cards shown (yellow + red)' },
  { key: 'cards_over_5_5', name: '6+ total cards', category: 'cards', icon: '🟨', description: 'Six or more cards — a fiery match' },
  { key: 'red_card_shown', name: 'A red card is shown', category: 'cards', icon: '🟥', description: 'At least one straight red or second yellow' },

  // EVENTS
  { key: 'penalty_awarded', name: 'A penalty is awarded', category: 'events', icon: '🎯', description: 'A penalty kick is given (scored or missed)' },

  // RESULT
  { key: 'home_win', name: 'Home team wins', category: 'result', icon: '🏠', description: 'Home side wins in 90 minutes' },
  { key: 'away_win', name: 'Away team wins', category: 'result', icon: '✈️', description: 'Away side wins in 90 minutes' },
  { key: 'draw', name: 'Match ends in a draw', category: 'result', icon: '🤝', description: 'Level after 90 minutes' },

  // SHOTS
  { key: 'shots_over_22_5', name: '23+ total shots', category: 'shots', icon: '💥', description: 'Twenty-three or more shots combined' },

  // FOULS
  { key: 'fouls_over_21_5', name: '22+ total fouls', category: 'fouls', icon: '⛏️', description: 'Twenty-two or more fouls — a physical game' },

  // OFFSIDES
  { key: 'offsides_over_3_5', name: '4+ total offsides', category: 'offsides', icon: '🏃', description: 'Four or more offside calls combined' },
];

/** Lookup prediction by key */
export function getPrediction(key: string): PredictionOption | undefined {
  return PREDICTION_CATALOG.find(p => p.key === key);
}

/** Category labels + colors for the draft filter bar */
export const CATEGORIES: { id: PredictionCategory; label: string; color: string }[] = [
  { id: 'goals', label: 'Goals', color: '#22d3ee' },
  { id: 'corners', label: 'Corners', color: '#a78bfa' },
  { id: 'cards', label: 'Cards', color: '#facc15' },
  { id: 'events', label: 'Events', color: '#f87171' },
  { id: 'result', label: 'Result', color: '#34d399' },
  { id: 'shots', label: 'Shots', color: '#fb923c' },
  { id: 'fouls', label: 'Fouls', color: '#94a3b8' },
  { id: 'offsides', label: 'Offsides', color: '#c084fc' },
];
