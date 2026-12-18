export interface Friend {
  name: string;
  points: number;
  online: boolean;
  invite?: string;
}
export interface Friends {
  friends: Friend[];
  incoming: string[];
  outgoing: string[];
  recent: string[];
  points: number;
  name: string;
}
export type FriendAction = 'request' | 'accept' | 'remove' | 'invite' | 'dismiss';
