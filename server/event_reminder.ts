import type { Gathering } from '../src/net/social';

// Only invoked for a single reminder requested by the linked account.
// https://docs.discord.com/developers/resources/user#create-dm
// https://docs.discord.com/developers/resources/message#create-message
export async function sendEventReminder(
  token: string,
  recipient: string,
  event: Gathering,
  origin: string,
  post: typeof fetch = fetch,
): Promise<boolean> {
  const request = (route: string, data: object) =>
    post(`https://discord.com/api/v10/${route}`, {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify(data),
    });
  try {
    const dm = await request('users/@me/channels', { recipient_id: recipient });
    if (!dm.ok) return false;
    const channel = ((await dm.json()) as { id?: unknown }).id;
    if (typeof channel !== 'string' || !/^\d+$/.test(channel)) return false;
    const sent = await request(`channels/${channel}/messages`, {
      content: `${event.title} starts <t:${Math.floor(event.at / 1000)}:R>. ${origin}`,
      allowed_mentions: { parse: [] },
    });
    return sent.ok;
  } catch {
    return false;
  }
}
