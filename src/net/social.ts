import type { Mode } from './progress';

export const HONORS = ['GG', 'Teamwork', 'Fair play'] as const;
export type Honor = (typeof HONORS)[number];
export const QUICK_CHAT = ['👋 Hello!', '👏 Well played!', '⚔ Rematch?', '✨ GG!'];
export const REPORTS = ['Harassment', 'Spam', 'Cheating'] as const;
export const EVENT_BANNER = 'Starlight';
export const BANNERS = ['Midnight', 'Ember', 'Verdant'] as const;
export const AVATARS = ['♜', '♞', '♛', '✦', '☾', '⚔'] as const;
export const EVENTS = [
  { hour: 18, mode: 'respawn', title: 'Battle Royale Rush', badge: 'Skyrider' },
  { hour: 20, mode: 'classic', title: '5v5 Community Night', badge: 'Vanguard' },
  { hour: 22, mode: 'thornfray', title: 'Thornfray Challenge', badge: 'Briarheart' },
] as const;
export function eventSetComplete(badges: readonly string[]) {
  return EVENTS.every((e) => badges.includes(e.badge));
}

export interface PublicFinish {
  at: number;
  mode: Mode;
  champion: string;
  points: number;
  won: boolean;
  takedowns: number | null;
  highlight: string | null;
}
export interface Activity extends PublicFinish {
  name: string;
  ref: string;
}
export interface Gathering {
  title: string;
  mode: (typeof EVENTS)[number]['mode'];
  badge: string;
  at: number;
  earned: boolean;
  reminder?: boolean;
}

export type Link = 'friend' | 'sent' | 'received' | 'none' | 'self' | 'blocked';
export interface Person {
  ref: string;
  name: string;
  link: Link;
  online?: 'In game' | 'Online';
  unread?: number;
  invite?: string;
}
export interface Duel {
  person: Person;
  wins: number;
  losses: number;
  form: string;
}
export interface Community {
  me: Person;
  contacts: Person[];
  recent: Person[];
  together: Person[];
  available: Person[];
  availableUntil?: number;
  invites: { person: Person; outgoing: boolean; code?: string }[];
  events: Gathering[];
  feed: Activity[];
  sentHonors: Record<string, string>;
  clan?: { name: string; leader: boolean; members: Person[] };
  invitations: { name: string; from: Person }[];
  rival?: Duel;
  honors: number;
}
export interface PlayerCard {
  player: Person;
  rank: number | null;
  points: number;
  avatar: string;
  banner: string;
  clan?: string;
  favorite?: string;
  champions: { id: string; games: number; wins: number }[];
  milestones: string[];
  canRequest: boolean;
  games: number;
  wins: number;
  badges: string[];
  honors: { label: Honor; count: number }[];
  recent: PublicFinish[];
  duel?: Duel;
  met: boolean;
  honored?: string;
}
export interface Note {
  mine: boolean;
  text: string;
  at: number;
}
export interface SocialAnswer {
  view: Community;
  profile?: PlayerCard;
  notes?: Note[];
}
export type SocialRequest = {
  action: string;
  ref?: string;
  name?: string;
  rank?: number;
  value?: string;
  banner?: string;
};
