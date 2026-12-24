import { describe, expect, it } from 'vitest';
import { centredCrop, coverSize, focalPosition, pointInBox, pointInPicture } from './focal';

const box = { width: 200, height: 400 };
const picture = { width: 800, height: 800 };

describe('focal point', () => {
  it('should cover the box keeping the shape of the picture', () => {
    expect(coverSize(box, picture)).toEqual({ width: 400, height: 400 });
  });

  it('should find the point of the picture under a tap on a cropped photo', () => {
    // A quarter of the box from the left is past the 100 px that are cut off.
    expect(pointInPicture({ x: 50, y: 100 }, box, picture)).toEqual({ x: 0.375, y: 0.25 });
  });

  it('should draw it back where it was tapped', () => {
    const focal = pointInPicture({ x: 30, y: 360 }, box, picture);

    expect(pointInBox(focal, box, picture)).toEqual({ x: 30, y: 360 });
  });

  it('should keep the point inside the picture', () => {
    expect(pointInPicture({ x: -900, y: 900 }, box, picture)).toEqual({ x: 0, y: 1 });
  });

  it('should write it as an object position', () => {
    expect(focalPosition({ x: 0.666, y: 1.4 })).toBe('67% 100%');
  });

  it('should centre a crop on the face without leaving a gap at the edges', () => {
    const square = { width: 64, height: 64 };
    expect(centredCrop({ x: 0.5, y: 0.5 }, square, picture, 2)).toEqual({
      width: 128,
      height: 128,
      left: -32,
      top: -32,
    });
    expect(centredCrop({ x: 0, y: 1 }, square, picture, 2)).toMatchObject({ left: 0, top: -64 });
  });
});
