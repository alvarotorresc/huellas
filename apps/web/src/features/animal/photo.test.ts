import { describe, expect, it } from 'vitest';
import { photo } from '../../testing/fixtures';
import { headFirst } from './photo';

describe('the frame of a photo of a shelter', () => {
  it('should keep the face that somebody pointed at', () => {
    expect(headFirst({ ...photo, focal: { x: 0.3, y: 0.7 } }).focal).toEqual({ x: 0.3, y: 0.7 });
  });

  it('should lean to the top when nobody did', () => {
    expect(headFirst({ ...photo, focal: { x: 0.5, y: 0.5 } }).focal).toEqual({ x: 0.5, y: 0.15 });
  });
});
