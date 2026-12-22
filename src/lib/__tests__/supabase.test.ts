import { describe, expect, it } from 'vitest';
import { getFunctionErrorMessage } from '../supabase';

function httpError(body: string): Error {
  return Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    context: new Response(body, { status: 409 }),
  });
}

describe('getFunctionErrorMessage', () => {
  it("shows the server's own message from a failed response", async () => {
    const error = httpError(JSON.stringify({ error: 'Already linked.' }));
    expect(await getFunctionErrorMessage(null, error, 'fallback')).toBe('Already linked.');
  });

  it('falls back when the response has no readable message', async () => {
    expect(await getFunctionErrorMessage(null, httpError('<html>'), 'fallback')).toBe(
      'Edge Function returned a non-2xx status code',
    );
    expect(await getFunctionErrorMessage(null, null, 'fallback')).toBe('fallback');
  });
});
