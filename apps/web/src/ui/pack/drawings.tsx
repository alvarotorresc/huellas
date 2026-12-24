/*
 * The six animals share one grammar: a solid silhouette, legs with a doorway
 * between them, two eyes and a nose. No outlines. Each moving part carries a
 * class so that the stylesheet can move it.
 */
import type { CSSProperties, ReactNode } from 'react';
import styles from './PackCharacter.module.css';

// The ones drawn in garnet or ruby change at night; the pale ones are the same always.
const dark = 'var(--pack-dark)';
const onDark = 'var(--pack-on-dark)';
const ear = 'var(--pack-ear)';
const ground = 'var(--pack-ground)';
const ruby = 'var(--pack-ruby)';
const shade = 'var(--pack-shade)';
const white = 'var(--pack-white)';
const blush = 'var(--pack-blush)';
const ink = 'var(--pack-ink)';

const origin = (value: string): CSSProperties => ({ transformOrigin: value });

function Stroke({ d, color, width, className }: StrokeProps) {
  return (
    <path
      className={className}
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

interface StrokeProps {
  d: string;
  color: string;
  width: number;
  className?: string;
}

/** Open, happy and sleeping eyes are all drawn; the stylesheet shows one. */
function Eyes({ left, right, y, rx, ry = rx, color }: EyesProps) {
  const arc = (x: number, dy: number, bend: number, extra: number) =>
    `M${x - rx - extra} ${y + dy}Q${x} ${y + bend} ${x + rx + extra} ${y + dy}`;
  return (
    <g className={styles.eyes}>
      <g className={styles.open}>
        <ellipse cx={left} cy={y} rx={rx} ry={ry} fill={color} />
        <ellipse cx={right} cy={y} rx={rx} ry={ry} fill={color} />
      </g>
      <g className={styles.smiling}>
        <Stroke d={arc(left, 4, -11, 2) + arc(right, 4, -11, 2)} color={color} width={7.5} />
      </g>
      <g className={styles.shut}>
        <Stroke d={arc(left, -1, 8, 1) + arc(right, -1, 8, 1)} color={color} width={7} />
      </g>
    </g>
  );
}

interface EyesProps {
  left: number;
  right: number;
  y: number;
  rx: number;
  ry?: number;
  color: string;
}

function Nose({ x, y, color, rx = 13.5, ry = 10 }: NoseProps) {
  return (
    <g className={styles.nose}>
      <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={color} />
    </g>
  );
}

interface NoseProps {
  x: number;
  y: number;
  color: string;
  rx?: number;
  ry?: number;
}

export interface Drawing {
  /** Width of the view box; all of them are 200 units tall. */
  width: number;
  draw: (options: { id: string; stretch: number }) => ReactNode;
}

const LOAF =
  'M12 200C4 156 14 112 30 96Q70 74 112 92C160 86 200 112 200 164C200 180 199 192 197 200Z';

export const PACK_CHARACTERS = [
  'mongrel',
  'alleycat',
  'loafcat',
  'waterdog',
  'podenco',
  'dachshund',
] as const;
export type PackCharacterName = (typeof PACK_CHARACTERS)[number];

export const DRAWINGS: Record<PackCharacterName, Drawing> = {
  mongrel: {
    width: 200,
    draw: () => (
      <>
        <g className={styles.earLeft} style={origin('35px 124px')}>
          <path d="M34 124V46C34 30 48 27 56 38L88 78Q92 82 100 84L92 124Z" fill={dark} />
        </g>
        <path
          d="M34 192V122L60 88Q76 82 99 82H112C148 82 168 106 168 140V192Q168 200 160 200H134Q126 200 126 192V178C126 164 116 158 102 158C88 158 78 164 78 178V192Q78 200 70 200H42Q34 200 34 192Z"
          fill={dark}
        />
        <g className={styles.earRight} style={origin('130px 86px')}>
          <path
            d="M124 80C156 82 176 104 176 140C176 166 149 166 146 142C143 120 124 110 124 80Z"
            fill={ear}
          />
        </g>
        <Eyes left={66} right={113} y={114} rx={9} color={onDark} />
        <Nose x={89.5} y={131} color={onDark} />
      </>
    ),
  },
  alleycat: {
    width: 200,
    draw: () => (
      <>
        <g className={styles.tail} style={origin('128px 190px')}>
          <Stroke
            d="M126 189C172 192 186 166 168 140C156 122 160 100 180 100"
            color={dark}
            width={18}
          />
        </g>
        <path
          d="M42 200C38 172 52 150 58 126Q92 112 122 126C130 150 142 172 138 200Z"
          fill={dark}
        />
        <g className={styles.head} style={origin('90px 122px')}>
          <g className={styles.earLeft} style={origin('58px 70px')}>
            <path d="M42 82L46 40Q47 33 53 34L66 37Q70 38 72 42L84 62Z" fill={dark} />
          </g>
          <g className={styles.earRight} style={origin('122px 70px')}>
            <path d="M138 82L134 28C133 17 123 15 117 23L96 60Z" fill={dark} />
          </g>
          <path
            d="M42 78Q56 52 90 52Q124 52 138 78C140.5 104 134 134 90 134C46 134 39.5 104 42 78Z"
            fill={dark}
          />
          <Eyes left={69} right={111} y={88} rx={8.5} ry={10.5} color={onDark} />
          <g className={styles.nose}>
            <path d="M82 105h16q-1 9-8 9t-8-9z" fill={ground} />
          </g>
        </g>
        <Stroke d="M90 168V197" color={ground} width={5.5} />
      </>
    ),
  },
  loafcat: {
    width: 210,
    draw: ({ id }) => (
      <>
        <path d={LOAF} fill={ruby} />
        <clipPath id={id}>
          <path d={LOAF} />
        </clipPath>
        <g clipPath={`url(#${id})`}>
          <Stroke d="M138 80V114M161 80V126M184 90V142" color={shade} width={11} />
        </g>
        <g className={styles.head} style={origin('68px 130px')}>
          <g className={styles.earLeft} style={origin('42px 84px')}>
            <path d="M26 108V64C26 53 36 50 43 58L62 80Z" fill={ruby} />
          </g>
          <g className={styles.earRight} style={origin('96px 84px')}>
            <path d="M111 108L110 64C110 53 100 50 93 58L74 80Z" fill={ruby} />
          </g>
          <path
            d="M26 104Q30 71 68 71Q108 71 111 104C112 140 92 156 68 156C44 156 24 140 26 104Z"
            fill={ruby}
          />
          <Stroke d="M58 74V86M68 73V91M78 74V86" color={shade} width={6.5} />
          <Eyes left={47} right={90} y={118} rx={8.5} color={white} />
          <g className={styles.nose}>
            <path d="M60 129h17q-1 9.5-8.5 9.5t-8.5-9.5z" fill={white} />
          </g>
        </g>
      </>
    ),
  },
  waterdog: {
    width: 210,
    draw: () => (
      <>
        <path
          d="M36 200C22 192 22 176 32 170C18 160 20 142 32 136C24 124 30 108 42 104Q104 70 166 104C180 108 186 124 178 136C190 142 192 160 178 170C188 176 188 192 174 200H130V188C130 176 120 171 105 171C90 171 80 176 80 188V200Z"
          fill={white}
        />
        <g className={styles.head} style={origin('105px 130px')}>
          <path
            d="M50 104C50 64 74 46 105 46C136 46 160 64 160 104C160 138 138 156 105 156C72 156 50 138 50 104Z"
            fill={blush}
          />
          <g className={styles.earLeft} style={origin('56px 74px')}>
            <path
              d="M66 58C38 58 24 84 28 114C31 138 56 134 57 114C58 96 62 84 72 76Z"
              fill={white}
            />
          </g>
          <g className={styles.earRight} style={origin('154px 74px')}>
            <path
              d="M144 58C172 58 186 84 182 114C179 138 154 134 153 114C152 96 148 84 138 76Z"
              fill={white}
            />
          </g>
          <Eyes left={82} right={128} y={108} rx={9} color={ink} />
          <Nose x={105} y={130} color={ink} rx={17} ry={12.5} />
          <g className={styles.fringe}>
            <path
              d="M46 86C48 56 72 36 105 36C138 36 162 56 164 86C166 106 156 116 149 116C141 116 139 108 138 104C137 116 131 124 122 124C113 124 109 116 108 108C106 118 100 122 92 122C84 122 79 115 78 106C76 113 71 117 64 117C52 117 45 104 46 86Z"
              fill={white}
            />
          </g>
        </g>
      </>
    ),
  },
  podenco: {
    width: 200,
    draw: () => (
      <>
        <path
          d="M58 200V158Q58 138 78 138H122Q142 138 142 158V200H118V186C118 177 110 173 100 173C90 173 82 177 82 186V200Z"
          fill={blush}
        />
        <g className={styles.head} style={origin('100px 150px')}>
          <g className={styles.earLeft} style={origin('66px 88px')}>
            <path d="M54 104L22 22C18 9 32 1 42 11L88 66Z" fill={blush} />
            <path
              d="M40 31L72 72L60 86Z"
              fill={ruby}
              stroke={ruby}
              strokeWidth={6}
              strokeLinejoin="round"
            />
          </g>
          <g className={styles.earRight} style={origin('134px 88px')}>
            <path d="M146 104L178 22C182 9 168 1 158 11L112 66Z" fill={blush} />
            <path
              d="M160 31L128 72L140 86Z"
              fill={ruby}
              stroke={ruby}
              strokeWidth={6}
              strokeLinejoin="round"
            />
          </g>
          <path
            d="M52 104C54 74 74 58 100 58C126 58 146 74 148 104C150 126 134 140 126 150C120 160 112 163 100 163C88 163 80 160 74 150C66 140 50 126 52 104Z"
            fill={blush}
          />
          <g className={styles.muzzle}>
            <path
              d="M100 58C107 82 121 106 121 132C121 151 112 160 100 160C88 160 79 151 79 132C79 106 93 82 100 58Z"
              fill={white}
            />
          </g>
          <Eyes left={71} right={129} y={108} rx={8.5} color={ink} />
          <Nose x={100} y={139} color={ink} rx={14} />
        </g>
      </>
    ),
  },
  dachshund: {
    width: 350,
    draw: ({ stretch }) => {
      const at = (x: number) => x + stretch;
      return (
        <>
          <g className={styles.tail} style={origin(`${at(312)}px 128px`)}>
            <Stroke
              d={`M${at(310)} 130C${at(334)} 124 ${at(340)} 106 ${at(334)} 86`}
              color={ruby}
              width={17}
            />
          </g>
          <path
            d={`M34 192V120H142V104H${at(280)}C${at(308)} 104 ${at(324)} 120 ${at(324)} 148V192Q${at(324)} 200 ${at(316)} 200H${at(292)}Q${at(284)} 200 ${at(284)} 192V180H142V192Q142 200 134 200H112Q104 200 104 192V186Q102 178 91 178Q80 178 78 186V192Q78 200 70 200H42Q34 200 34 192Z`}
            fill={ruby}
          />
          <g className={styles.head} style={origin('88px 140px')}>
            <path
              d="M34 112C34 74 58 52 88 52C118 52 142 74 142 112C142 144 120 160 88 160C56 160 34 144 34 112Z"
              fill={ruby}
            />
            <g className={styles.earLeft} style={origin('52px 72px')}>
              <path
                d="M48 64C22 68 8 96 12 130C14 153 41 153 44 130C45 106 54 92 64 78Z"
                fill={shade}
              />
            </g>
            <g className={styles.earRight} style={origin('124px 72px')}>
              <path
                d="M128 64C154 68 168 96 164 130C162 153 135 153 132 130C131 106 122 92 112 78Z"
                fill={shade}
              />
            </g>
            <Eyes left={69} right={107} y={104} rx={8.5} color={white} />
            <Nose x={88} y={127} color={white} rx={15.5} ry={11.5} />
          </g>
        </>
      );
    },
  },
};
