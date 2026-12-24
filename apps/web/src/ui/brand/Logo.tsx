import { LETTERS } from './drawings';
import type { Drawing } from './drawings';

interface Props {
  drawing: Drawing;
  /** Everything in one colour, for a photocopy or a coloured ground: the face is a hole. */
  ink?: string;
  /** For pictures, which have no stylesheet to size it with. */
  height?: number;
}

/** One version of the logo. It says nothing by itself: whoever places it names it. */
export function Logo({ drawing, ink, height }: Props) {
  const { viewBox, cat, lift, letters } = drawing;
  const [, , width = 0, tall = 1] = viewBox.split(' ').map(Number);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      aria-hidden="true"
      {...(height !== undefined && { height, width: (height * width) / tall })}
    >
      <g transform={`translate(0 ${lift})`}>
        {ink ? (
          <path fillRule="evenodd" d={cat.map(([d]) => d).join('')} fill={ink} />
        ) : (
          cat.map(([d, fill]) => <path key={d} d={d} fill={fill} />)
        )}
      </g>
      {LETTERS.map(([x, d]) => (
        <path
          key={x}
          transform={`translate(${Number((letters + x).toFixed(1))})`}
          d={d}
          fill={ink ?? drawing.ink}
        />
      ))}
    </svg>
  );
}
