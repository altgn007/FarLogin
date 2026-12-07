import { describe, expect, it } from 'vitest';
import { formatDuration, timeAgo } from './format';

describe('formatDuration', () => {
  it.each([
    [0, '0s'],
    [45, '45s'],
    [12 * 60 + 5, '12m'],
    [3 * 3600 + 20 * 60, '3h 20m'],
    [4 * 86400 + 2 * 3600, '4d 2h'],
    [-5, '0s'],
  ])('%i seconds → %s', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});

describe('timeAgo', () => {
  const now = Date.parse('2026-01-01T12:00:00Z');
  const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();

  it('describes recent and older times', () => {
    expect(timeAgo(ago(2), now)).toBe('just now');
    expect(timeAgo(ago(30), now)).toBe('30 seconds ago');
    expect(timeAgo(ago(5 * 60), now)).toBe('5 minutes ago');
    expect(timeAgo(ago(3 * 3600), now)).toBe('3 hours ago');
    expect(timeAgo(ago(2 * 86400), now)).toBe('2 days ago');
  });
});
