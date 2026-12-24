// The picture that a message shows of a link: half photo and half words, large enough
// to be understood in a chat. It is drawn on the server, without a stylesheet: every
// box says that it is `flex`, which is all that the drawing knows.
import type { Species } from '@huellas/shared';
import { Cat, Dog } from '@phosphor-icons/react/dist/ssr';
import { BLACK, CORAL } from '../../ui/brand/drawings';
import { ON_DARK, ON_LIGHT } from '../../ui/brand/large';
import { Logo } from '../../ui/brand/Logo';
import { fitting } from './words';

export const PICTURE = { width: 1200, height: 630 };
/** The photo takes the left half. */
export const HALF = PICTURE.width / 2;

const PADDING = 50;
const ROOM = HALF - 2 * PADDING;
/** The garnet that reads on coral. */
const GARNET = '#430a1d';

/** The colour of each state, as on the web, and how large its word can be. */
const LOOKS = {
  lost: { ground: '#b4213f', ink: '#ffffff', shade: '#8e1730', word: 118 },
  found: { ground: '#1b5e9e', ink: '#ffffff', shade: '#134a7f', word: 79 },
  seen: { ground: '#ffc247', ink: BLACK, shade: '#eda91f', word: 150 },
  shelter: { ground: CORAL, ink: GARNET, shade: '#f57d67', word: 0 },
} as const;

export interface CardContent {
  look: keyof typeof LOOKS;
  /** `PERDIDO`: what is read from afar. A shelter has only its name. */
  word?: string;
  name: string;
  lines: string[];
  /** Drawn where the photo would be when there is none to show. */
  species: Species;
  photo: boolean;
}

export function Card({ look, word, name, lines, species, photo }: CardContent) {
  const { ground, ink, shade, word: size } = LOOKS[look];
  const Silhouette = species === 'CAT' ? Cat : Dog;
  const most = word ? (name.length > 6 ? 74 : 92) : 76;
  const rows = word ? 2 : 4;

  return (
    <div style={{ display: 'flex', ...PICTURE, background: ground, color: ink }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: HALF,
          height: '100%',
          background: shade,
        }}
      >
        {!photo && <Silhouette weight="fill" size={380} color={ground} />}
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: HALF,
          height: '100%',
          padding: `48px ${PADDING}px 46px`,
          fontFamily: 'Gabarito',
        }}
      >
        {word && (
          <div style={{ fontSize: size, fontWeight: 900, lineHeight: 0.95, letterSpacing: -2 }}>
            {word}
          </div>
        )}
        <div
          style={{
            display: 'block',
            marginTop: word ? 22 : 0,
            fontSize: fitting(name, ROOM, most, rows),
            fontWeight: word ? 800 : 900,
            lineHeight: 1,
            letterSpacing: -1.5,
            wordBreak: 'break-word',
            lineClamp: rows,
          }}
        >
          {name}
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            marginTop: word ? 18 : 26,
            fontSize: 45,
            fontWeight: 600,
            lineHeight: 1.18,
          }}
        >
          {lines.map((line) => (
            <div
              key={line}
              style={{ display: 'block', wordBreak: 'break-word', lineClamp: word ? 2 : 3 }}
            >
              {line}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', marginTop: 'auto' }}>
          {look === 'shelter' ? (
            <Logo drawing={ON_LIGHT} height={92} />
          ) : (
            <Logo drawing={look === 'seen' ? ON_LIGHT : ON_DARK} ink={ink} height={86} />
          )}
        </div>
      </div>
    </div>
  );
}
