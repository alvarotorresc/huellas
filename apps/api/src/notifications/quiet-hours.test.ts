import { describe, expect, it } from 'vitest';
import { isQuiet, nextTime, quietUntil, wallClock } from './quiet-hours.js';

const MADRID = 'Europe/Madrid';
const CANARY = 'Atlantic/Canary';
const night = { start: 23 * 60, end: 8 * 60 };
const at = (iso: string) => new Date(iso);
const until = (now: string, window = night, zone = MADRID) =>
  quietUntil(window, zone, at(now))?.toISOString() ?? null;

describe('quiet hours', () => {
  it('should cover a window that crosses midnight, from its start and up to its end', () => {
    const minutes = (hour: number, minute = 0) => hour * 60 + minute;

    expect(isQuiet(night, minutes(22, 59))).toBe(false);
    expect(isQuiet(night, minutes(23))).toBe(true);
    expect(isQuiet(night, minutes(0))).toBe(true);
    expect(isQuiet(night, minutes(7, 59))).toBe(true);
    expect(isQuiet(night, minutes(8))).toBe(false);
  });

  it('should cover a window within one day', () => {
    const siesta = { start: 14 * 60, end: 16 * 60 };

    expect(isQuiet(siesta, 13 * 60 + 59)).toBe(false);
    expect(isQuiet(siesta, 14 * 60)).toBe(true);
    expect(isQuiet(siesta, 16 * 60)).toBe(false);
  });

  it('should end at its hour, before and after midnight', () => {
    // Winter: Madrid is an hour ahead of UTC.
    expect(until('2027-01-12T22:30:00Z')).toBe('2027-01-13T07:00:00.000Z');
    expect(until('2027-01-13T03:00:00Z')).toBe('2027-01-13T07:00:00.000Z');
    expect(until('2027-01-13T07:00:00Z')).toBeNull();
    expect(until('2027-01-13T12:00:00Z')).toBeNull();
  });

  it('should follow the clock of the device: the Canary Islands are an hour behind', () => {
    const now = '2027-01-12T22:30:00Z';

    expect(until(now, night, MADRID)).not.toBeNull();
    expect(until(now, night, CANARY)).toBeNull();
    expect(until('2027-01-13T07:30:00Z', night, CANARY)).toBe('2027-01-13T08:00:00.000Z');
    expect(until('2027-01-13T07:30:00Z', night, MADRID)).toBeNull();
  });

  // In 2027 the clocks jump from 02:00 to 03:00 on 28 March and back on 31 October.
  it('should end at eight in the morning on the night that loses an hour', () => {
    expect(until('2027-03-27T22:30:00Z')).toBe('2027-03-28T06:00:00.000Z');
    expect(until('2027-03-28T00:30:00Z')).toBe('2027-03-28T06:00:00.000Z');
    expect(until('2027-03-28T01:30:00Z')).toBe('2027-03-28T06:00:00.000Z');
    expect(until('2027-03-27T23:30:00Z', night, CANARY)).toBe('2027-03-28T07:00:00.000Z');
  });

  it('should end at eight in the morning on the night that gains an hour', () => {
    expect(until('2027-10-30T21:30:00Z')).toBe('2027-10-31T07:00:00.000Z');
    expect(until('2027-10-31T00:30:00Z')).toBe('2027-10-31T07:00:00.000Z');
    expect(until('2027-10-31T01:30:00Z')).toBe('2027-10-31T07:00:00.000Z');
  });

  it('should end when the clock jumps if its end is an hour that does not happen', () => {
    const window = { start: 23 * 60, end: 2 * 60 + 30 };

    const end = quietUntil(window, MADRID, at('2027-03-28T00:00:00Z'))!;

    expect(end.toISOString()).toBe('2027-03-28T01:00:00.000Z');
    expect(wallClock(end, MADRID).minute).toBe(3 * 60);
  });

  it('should end at the first of two equal hours', () => {
    const window = { start: 23 * 60, end: 2 * 60 + 30 };

    expect(until('2027-10-30T23:00:00Z', window)).toBe('2027-10-31T00:30:00.000Z');
  });

  it('should find the next time a clock shows an hour, a whole day later at most', () => {
    const nine = 9 * 60;

    expect(nextTime(nine, MADRID, at('2027-01-12T07:00:00Z')).toISOString()).toBe(
      '2027-01-12T08:00:00.000Z',
    );
    expect(nextTime(nine, MADRID, at('2027-01-12T08:00:00Z')).toISOString()).toBe(
      '2027-01-13T08:00:00.000Z',
    );
  });
});
