// Development-only gallery of every screen, rendered from fixture data (not bundled in production).
// /preview lists them; /preview?screen=tv&phase=judging renders one.
import { Link, useSearchParams } from 'react-router-dom';
import { useSurface } from '../lib/surface';
import { PhoneScreen } from '../screens/PhoneScreen';
import { TvScreen } from '../screens/TvScreen';

const svg = (body, w, h) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;

const PHOTOS = [
  {
    id: 'photo-beach',
    w: 1600,
    h: 1200,
    url: svg(
      '<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb36b"/><stop offset="1" stop-color="#ff6f91"/></linearGradient></defs><rect width="1600" height="1200" fill="url(#s)"/><circle cx="1150" cy="420" r="170" fill="#ffe27a"/><rect y="760" width="1600" height="440" fill="#2b5fa8"/><path d="M0 900 Q400 820 800 900 T1600 900 V1200 H0Z" fill="#f2d39b"/><ellipse cx="560" cy="930" rx="150" ry="60" fill="#3a2a1d"/><circle cx="560" cy="790" r="95" fill="#3a2a1d"/><circle cx="525" cy="770" r="14" fill="#fff"/><circle cx="595" cy="770" r="14" fill="#fff"/>',
      1600,
      1200,
    ),
  },
  {
    id: 'photo-kitchen',
    w: 1200,
    h: 1600,
    url: svg(
      '<rect width="1200" height="1600" fill="#d9e4dd"/><rect y="1050" width="1200" height="550" fill="#8a6a4f"/><rect x="120" y="180" width="420" height="520" fill="#9ec5d6" stroke="#fff" stroke-width="24"/><circle cx="760" cy="860" r="230" fill="#f4c095"/><circle cx="690" cy="820" r="26" fill="#222"/><circle cx="830" cy="820" r="26" fill="#222"/><path d="M680 960 Q760 900 840 960" stroke="#222" stroke-width="18" fill="none"/><rect x="600" y="1080" width="320" height="420" fill="#e94f37"/>',
      1200,
      1600,
    ),
  },
  {
    id: 'photo-party',
    w: 1600,
    h: 900,
    url: svg(
      '<rect width="1600" height="900" fill="#2d1b4e"/><g fill="#ffd000"><circle cx="200" cy="140" r="12"/><circle cx="420" cy="90" r="9"/><circle cx="1280" cy="160" r="14"/><circle cx="1460" cy="70" r="8"/></g><circle cx="560" cy="520" r="150" fill="#f1b48a"/><circle cx="1040" cy="540" r="150" fill="#c98a5e"/><rect x="420" y="660" width="280" height="240" fill="#38e0a6"/><rect x="900" y="680" width="280" height="220" fill="#ff4fa3"/><path d="M500 560 Q560 610 620 560" stroke="#222" stroke-width="14" fill="none"/><path d="M980 600 Q1040 560 1100 600" stroke="#222" stroke-width="14" fill="none"/>',
      1600,
      900,
    ),
  },
];

/** A simple face on a coloured wall, for caption-first hands that need more photos than the three above. */
const face = (id, w, h, wall, skin, shirt) => ({
  id,
  w,
  h,
  url: svg(
    `<rect width="${w}" height="${h}" fill="${wall}"/><circle cx="${w / 2}" cy="${h * 0.45}" r="${Math.min(w, h) * 0.22}" fill="${skin}"/><circle cx="${w / 2 - Math.min(w, h) * 0.08}" cy="${h * 0.42}" r="${Math.min(w, h) * 0.025}" fill="#222"/><circle cx="${w / 2 + Math.min(w, h) * 0.08}" cy="${h * 0.42}" r="${Math.min(w, h) * 0.025}" fill="#222"/><rect x="${w * 0.22}" y="${h * 0.72}" width="${w * 0.56}" height="${h * 0.28}" rx="${w * 0.08}" fill="${shirt}"/>`,
    w,
    h,
  ),
});

const MORE_PHOTOS = [
  face('photo-selfie', 900, 1600, '#7a5c3e', '#e8b58f', '#1d1d1d'),
  face('photo-office', 1600, 1200, '#d9dce8', '#c98a5e', '#3a6df0'),
  face('photo-square', 1200, 1200, '#2d6e4f', '#f1c9a5', '#ff8a3d'),
  face('photo-night', 1200, 1600, '#1a1440', '#d99c78', '#ff4fa3'),
];

const HAND_PHOTOS = [...PHOTOS, ...MORE_PHOTOS].slice(0, 6);

const PROMPT = 'Ο φίλος που λέει «ένα ποτό μόνο» στις 11 και φεύγει τελευταίος στις 6';

const PLAYERS = [
  { id: 'p1', name: 'Anna', color: '#FFD000', score: 3, connected: true },
  { id: 'p2', name: 'Bob', color: '#FF4FA3', score: 1, connected: true },
  { id: 'p3', name: 'Chris', color: '#38E0A6', score: 2, connected: true },
  { id: 'p4', name: 'Dimitra', color: '#FF8A3D', score: 0, connected: true },
  { id: 'p5', name: 'Eleni', color: '#7FD6FF', score: 1, connected: false },
];

const CAPTIONS = [
  'When the group chat goes quiet right after your joke',
  'Me pretending I didn’t see the dishes',
  'POV: you said “just one drink”',
  'My face when the bill gets split 12 ways and I only had water',
  'When someone says the Wi-Fi password is on the router',
  'Monday me meeting Friday me’s plans',
  'That moment you realise the meeting could have been an email',
];

const SUBMISSIONS = [
  { id: 's1', text: CAPTIONS[2], playerId: 'p1', name: 'Anna', votes: 2 },
  { id: 's2', text: CAPTIONS[3], playerId: 'p2', name: 'Bob', votes: 0 },
  { id: 's3', text: 'When you finally sit down and the dog wants to go out again', playerId: 'p3', name: 'Chris', votes: 1 },
  { id: 's4', text: CAPTIONS[5], playerId: 'p4', name: 'Dimitra', votes: 0 },
];

const DECK = { id: 'deck1', name: 'Ski trip 2026', photoCount: 48, captionCount: 120, cover: PHOTOS[0].url, updatedAt: 0 };

function fixture(phase, { voting = false, me = null, meJudge = false, submitted = false, voted = false, timer = true, captionFirst = false } = {}) {
  const now = Date.now();
  const judgeId = voting ? null : meJudge ? 'p3' : 'p2';
  const base = {
    code: 'KXPD',
    phase,
    serverNow: now,
    settings: {
      deckId: 'deck1',
      prompt: captionFirst ? 'caption' : 'photo',
      mode: 'both',
      judging: voting ? 'vote' : 'judge',
      pointsToWin: 5,
      submitSeconds: timer ? 60 : 0,
    },
    handSize: 7,
    deck: DECK,
    vipId: 'p1',
    startProblem: null,
    players: PLAYERS.map((p) => ({ ...p, submitted: false, voted: false })),
    round: null,
    promptsLeft: 30,
    history: [],
    endReason: null,
    me: null,
  };

  if (phase === 'lobby') {
    base.players = base.players.map((p) => ({ ...p, score: 0 }));
  }
  if (phase === 'submit') {
    base.players = base.players.map((p) => ({ ...p, submitted: ['p1', 'p4'].includes(p.id) || (submitted && p.id === 'p3') }));
    base.round = {
      number: 4,
      photo: PHOTOS[0],
      judgeId,
      deadline: timer ? now + 42_000 : null,
      submittedCount: submitted ? 3 : 2,
      waitingOn: submitted ? 0 : 1,
      votesIn: 0,
      votersExpected: 0,
      submissions: [],
      winners: [],
    };
  }
  if (phase === 'judging') {
    base.round = {
      number: 4,
      photo: PHOTOS[0],
      judgeId,
      deadline: voting && timer ? now + 31_000 : null,
      submittedCount: 4,
      waitingOn: 0,
      votesIn: 2,
      votersExpected: 4,
      submissions: SUBMISSIONS.map(({ id, text }) => ({ id, text })),
      winners: [],
    };
  }
  if (phase === 'result') {
    base.round = {
      number: 4,
      photo: PHOTOS[0],
      judgeId,
      deadline: null,
      submittedCount: 4,
      waitingOn: 0,
      votesIn: 3,
      votersExpected: 4,
      submissions: SUBMISSIONS,
      winners: ['s1'],
    };
  }
  if (phase === 'gameover') {
    base.players = base.players.map((p) => (p.id === 'p1' ? { ...p, score: 5 } : p));
    base.endReason = 'points';
    base.history = [
      { round: 1, photo: PHOTOS[1], captions: [{ text: CAPTIONS[1], name: 'Anna' }] },
      { round: 2, photo: PHOTOS[2], captions: [{ text: CAPTIONS[0], name: 'Chris' }] },
      { round: 3, photo: PHOTOS[0], captions: [{ text: CAPTIONS[2], name: 'Anna' }] },
      { round: 4, photo: PHOTOS[1], captions: [{ text: CAPTIONS[6], name: 'Bob' }] },
    ];
  }

  if (captionFirst && base.round) {
    base.round.photo = null;
    base.round.caption = PROMPT;
    base.round.submissions = base.round.submissions.map((s, i) => {
      const { text, ...rest } = s;
      return { ...rest, photo: [MORE_PHOTOS[0], PHOTOS[2], MORE_PHOTOS[1], PHOTOS[1]][i] };
    });
  }
  if (captionFirst && phase === 'gameover') {
    base.history = base.history.map((entry, i) => ({ ...entry, photo: HAND_PHOTOS[i + 1], captions: [{ ...entry.captions[0], text: PROMPT }] }));
  }

  if (me) {
    base.me = {
      id: 'p3',
      name: 'Chris',
      isVip: me === 'vip',
      isJudge: meJudge,
      hand: captionFirst ? HAND_PHOTOS.map((photo, card) => ({ card, photo })) : CAPTIONS.map((text, card) => ({ card, text })),
      submissionId: submitted || phase === 'judging' || phase === 'result' ? 's3' : null,
      votedFor: voted ? 's2' : null,
      canWrite: !captionFirst,
    };
    if (me === 'vip') base.vipId = 'p3';
  }
  return base;
}

// A variant is a dash-separated mix of: vip, judge, submitted, vote, voted, caption (each round starts with a caption).
const SCREENS = [
  ['tv', 'lobby'],
  ['tv', 'lobby', 'caption'],
  ['tv', 'submit'],
  ['tv', 'submit', 'caption'],
  ['tv', 'judging'],
  ['tv', 'judging', 'vote'],
  ['tv', 'judging', 'caption'],
  ['tv', 'result'],
  ['tv', 'result', 'caption'],
  ['tv', 'gameover'],
  ['tv', 'gameover', 'caption'],
  ['phone', 'lobby'],
  ['phone', 'lobby', 'vip'],
  ['phone', 'lobby', 'vip-caption'],
  ['phone', 'submit'],
  ['phone', 'submit', 'judge'],
  ['phone', 'submit', 'submitted'],
  ['phone', 'submit', 'caption'],
  ['phone', 'judging'],
  ['phone', 'judging', 'judge'],
  ['phone', 'judging', 'vote'],
  ['phone', 'judging', 'judge-caption'],
  ['phone', 'judging', 'vote-caption'],
  ['phone', 'judging', 'vote-voted-caption'],
  ['phone', 'result'],
  ['phone', 'result', 'caption'],
  ['phone', 'gameover'],
];

function optionsFor(screen, variant = '') {
  const tags = variant.split('-');
  return {
    voting: tags.includes('vote'),
    meJudge: tags.includes('judge'),
    submitted: tags.includes('submitted'),
    voted: tags.includes('voted'),
    captionFirst: tags.includes('caption'),
    me: screen === 'phone' ? (tags.includes('vip') ? 'vip' : 'player') : null,
  };
}

const noop = async () => ({ ok: true });

export default function PreviewPage() {
  const [params] = useSearchParams();
  const screen = params.get('screen');
  const phase = params.get('phase');
  const variant = params.get('variant') ?? '';
  useSurface(screen === 'tv' ? 'tv' : 'phone');

  // /preview?board=phones lays every phone screen out at 390px, like a row of real phones.
  if (params.get('board') === 'phones') {
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, padding: 16, background: '#333' }}>
        {SCREENS.filter(([s]) => s === 'phone').map(([, p, v]) => {
          const state = fixture(p, optionsFor('phone', v));
          return (
            <div key={`${p}${v ?? ''}`} style={{ width: 390, height: 844, overflow: 'auto', background: 'var(--table)', flex: 'none' }}>
              <PhoneScreen state={state} act={noop} onLeave={noop} />
            </div>
          );
        })}
      </div>
    );
  }

  if (!screen || !phase) {
    return (
      <main className="manage">
        <h1 className="manage-title">Screen previews</h1>
        <ul>
          {SCREENS.map(([s, p, v]) => (
            <li key={`${s}${p}${v ?? ''}`}>
              <Link to={`/preview?screen=${s}&phase=${p}${v ? `&variant=${v}` : ''}`}>
                {s} / {p} {v ?? ''}
              </Link>
            </li>
          ))}
        </ul>
      </main>
    );
  }

  const state = fixture(phase, optionsFor(screen, variant));
  return screen === 'tv' ? (
    <TvScreen state={state} role="tv" act={noop} joinUrl="https://your-app.vercel.app/play?room=KXPD" joinLabel="your-app.vercel.app/play" />
  ) : (
    <PhoneScreen state={state} act={noop} onLeave={noop} />
  );
}
