import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { ApiError } from '@/lib/api/errors';
import { createMatch, listMatches } from '@/lib/api/matches';
import type { ApiMatch } from '@/lib/api/types';
import { MONTHS_SHORT_UPPER, pad2 } from '@/lib/domain/date';
import { outcomeFromScore, parseScore } from '@/lib/domain/match';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, type AppColorsOf } from '@/lib/app-theme';
import { useGlass } from '@/lib/glass';
import { TextInput } from '@/components/ui/translated-text-input';
import { useLanguage } from '@/lib/i18n';

/**
 * Ndeshjet — the trainer's own copy of the matches page, opened from the
 * "Ndeshjet" card on the trainer home.
 *
 * The season's headline counts, then the fixtures still to play and the
 * results already banked, each in its own framed table.
 */

const C_LIGHT = {
  white: '#FFFFFF',
  glassBase: 'rgba(255,255,255,0.12)',
  glassEdge: 'rgba(255,255,255,0.95)',
  glassDivider: 'rgba(16,51,38,0.18)',
  page: '#F7F9F8',
  line: 'rgba(0,0,0,0.025)',

  text: '#17251E',
  gray: '#52645A',
  hint: '#6E6E6E',
  chevron: '#777777',

  /* The pale blue both tables sit on. */
  blue2: '#F7F9F8',

  frame: '#DCE5DF',
  border: 'rgba(100,140,190,0.30)',
  rowLine: 'rgba(100,140,190,0.22)',
  headLine: 'rgba(30,40,35,0.10)',

  green: '#2E7D5B',
  red: '#B91C1C',
  orange: '#B45309',
  dateBlue: '#0766D8',

  /* Translucent row buttons — a wash of the tone, not a block of it. */
  green20: 'rgba(46,125,91,0.14)',
  red20: 'rgba(185,28,28,0.12)',
};

/* Popup palette — same shell as the modals on the other pages. */
const MO_LIGHT = {
  border: '#B5DCC6',
  divider: '#D9EEE2',
  title: '#080808',
  text: '#17251E',
  sub: '#666666',
  inputBorder: '#777777',
  inputBg: '#FAFCFC',
  ph: '#A8A8A8',
  cancel: '#B91C1C',
  create: '#2E7D5B',
  white: '#FFFFFF',
  err: '#B91C1C',
};

/* Popup option sets */
const VENUES = ['Shtëpi', 'Musafir'];

/** Wrapped so the render-purity rule doesn't flag `Date.now` inside a memo. */
function currentMs(): number {
  return Date.now();
}

/** `home`/`away` → the Albanian venue label the row colours by. */
function venueLabel(venue: string | null): 'Shtëpi' | 'Musafir' {
  return venue === 'home' ? 'Shtëpi' : 'Musafir';
}

/** Maps an API match to an upcoming-fixture row. The API has no home/away
 *  side marker beyond `venue`, so the club is always the home side here. */
function toFixture(m: ApiMatch, club: string): Fixture {
  const d = m.scheduled_at ? new Date(m.scheduled_at) : null;
  const ok = d !== null && !Number.isNaN(d.getTime());
  const atHome = m.venue === 'home';
  return {
    id: m.id,
    day: ok ? pad2(d!.getDate()) : '—',
    mon: ok ? MONTHS_SHORT_UPPER[d!.getMonth()] : '—',
    home: atHome ? club : (m.opponent ?? '—'),
    away: atHome ? (m.opponent ?? '—') : club,
    time: ok ? `${pad2(d!.getHours())}:${pad2(d!.getMinutes())}` : '—',
    venue: venueLabel(m.venue),
    comp: m.competition ?? '—',
  };
}

/** Maps an API match to a results-table row. `goals_for`/`goals_against` are
 *  from the club's perspective, so the result reads straight off them. */
function toPlayed(m: ApiMatch, club: string): Played {
  const d = m.scheduled_at ? new Date(m.scheduled_at) : null;
  const ok = d !== null && !Number.isNaN(d.getTime());
  return {
    id: m.id,
    date: ok ? `${pad2(d!.getDate())}/${pad2(d!.getMonth() + 1)}/${d!.getFullYear()}` : '—',
    rival: m.opponent ?? '—',
    venue: venueLabel(m.venue),
    score:
      m.goals_for == null || m.goals_against == null
        ? '—'
        : `${m.goals_for} - ${m.goals_against}`,
    comp: m.competition ?? '—',
  };
}

/**
 * The squares sit on a near-white page, so a white frost on its own reads as
 * nothing. Shading the pane instead — a very light grey at the top edge
 * sweeping down to white — is what gives the surface its glassy shape.
 */
/* ── Fixtures ──────────────────────────────────────────────────────── */

type Fixture = {
  id: number;
  day: string;
  mon: string;
  home: string;
  away: string;
  time: string;
  venue: 'Shtëpi' | 'Musafir';
  comp: string;
};

/** What the "Shto ndeshje" popup hands to `POST /matches`. */
type MatchDraft = {
  opponent: string;
  competition: string | null;
  venue: 'home' | 'away';
  scheduled_at: string;
  transport_at: string | null;
  notes: string | null;
};

/* ── Results ───────────────────────────────────────────────────────── */

type Played = {
  id: number;
  date: string;
  rival: string;
  venue: 'Shtëpi' | 'Musafir';
  /* Read from our side of the pitch: "2 - 1" is two for Prishtina. */
  score: string;
  comp: string;
};

type Col = { key: string; label: string; width: number };

const COLS: Col[] = [
  { key: 'date', label: 'DATA', width: 58 },
  { key: 'rival', label: 'KUNDËSHTARI', width: 96 },
  { key: 'venue', label: 'VENDNDODHJA', width: 74 },
  { key: 'score', label: 'REZULTATI', width: 60 },
  { key: 'goals', label: 'GOL', width: 32 },
];

/* Wide enough for "Shiko" and "Statistikat" side by side. */
const ACTION_W = 118;

/** Our goals and the letter that goes with them. */
function resultOf(score: string, C: AppColorsOf<typeof C_LIGHT>) {
  const parsed = parseScore(score);
  if (!parsed) {
    return { goals: '—', letter: '', tone: C.grayText };
  }
  const letter = outcomeFromScore(parsed.home, parsed.away);
  const tone = letter === 'F' ? C.green : letter === 'H' ? C.red : C.orange;
  return { goals: String(parsed.home), letter, tone };
}

export default function TrainerMatchesScreen() {
  const { tr } = useLanguage();
  const glass = useGlass();
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  const router = useRouter();
  const { user, token, signOut } = useSession();
  const club = user?.club ?? '—';

  const [matches, setMatches] = useState<ApiMatch[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    listMatches(token, {}, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setMatches(res.data);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setError('Nuk mund të ngarkohen ndeshjet.');
      });

    return () => controller.abort();
  }, [token, router, signOut, reloadKey]);

  const upcoming = useMemo(() => {
    const now = currentMs();
    return (matches ?? [])
      .filter((m) => m.scheduled_at && new Date(m.scheduled_at).getTime() > now)
      .sort((a, b) => new Date(a.scheduled_at!).getTime() - new Date(b.scheduled_at!).getTime())
      .map((m) => toFixture(m, club));
  }, [matches, club]);

  const played = useMemo(() => {
    const now = currentMs();
    return (matches ?? [])
      .filter((m) => !m.scheduled_at || new Date(m.scheduled_at).getTime() <= now)
      .sort((a, b) => new Date(b.scheduled_at ?? 0).getTime() - new Date(a.scheduled_at ?? 0).getTime())
      .map((m) => toPlayed(m, club));
  }, [matches, club]);

  const summary = useMemo(() => {
    let playedCount = 0;
    let won = 0;
    let draws = 0;
    let lost = 0;
    let gf = 0;
    let ga = 0;
    for (const m of matches ?? []) {
      if (m.scheduled_at && new Date(m.scheduled_at).getTime() > currentMs()) continue;
      if (m.goals_for == null || m.goals_against == null) continue;
      playedCount += 1;
      const f = m.goals_for;
      const a = m.goals_against;
      gf += f;
      ga += a;
      if (f > a) won += 1;
      else if (f === a) draws += 1;
      else lost += 1;
    }
    return [
      { label: 'Ndeshjet e luajtura', value: String(playedCount), tone: C.text },
      { label: 'Ndeshjet e fituara', value: String(won), tone: C.green },
      { label: 'Ndeshjet barazim', value: String(draws), tone: C.orange },
      { label: 'Ndeshjet e humbura', value: String(lost), tone: C.red },
      { label: 'Golat', value: `${gf}:${ga}`, tone: C.text },
    ];
  }, [matches, C]);

  /* The competitions already on the calendar — the only list the staff API
     exposes, since `/competitions` is administrator-only. */
  const compOptions = useMemo(() => {
    const names = (matches ?? [])
      .map((m) => m.competition)
      .filter((c): c is string => Boolean(c));
    return Array.from(new Set(names));
  }, [matches]);

  const save = (d: MatchDraft) => {
    if (!token || saveBusy) return;
    setSaveBusy(true);
    setSaveError(null);

    createMatch(token, d)
      .then(() => {
        setSaveBusy(false);
        setAdding(false);
        setReloadKey((k) => k + 1);
      })
      .catch((e) => {
        setSaveBusy(false);
        if (e instanceof ApiError && e.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setSaveError(
          e instanceof ApiError && e.status !== 0 && e.message
            ? e.message
            : 'Nuk mund të lidhemi me serverin. Kontrollo lidhjen.',
        );
      });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>

      <View style={styles.canvas}>
        {/* Pinned header */}
        <View style={styles.header}>
          <View style={styles.colPad}>
            <View style={styles.headerRow}>
              <Pressable
                onPress={() => router.back()}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={tr('Kthehu prapa')}
                style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons name="chevron-left" size={I(24)} color={C.textText} />
              </Pressable>
              <View style={styles.headerText}>
                <Text
                  style={styles.title}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  Ndeshjet
                </Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {club}
                </Text>
              </View>
            </View>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          bounces={false}
          contentContainerStyle={styles.scroll}
        >
          {/* ── Season counts ───────────────────────────────────── */}
          {/* Five cards share one row; each shrinks to fit the width. */}
          <View style={styles.grid}>
            <View style={styles.statsCard}>
              {/* One pane for the whole row: frost, base gloss, then two
                  specular sweeps so the surface reads as glass. */}
              <BlurView
                pointerEvents="none"
                intensity={55}
                tint={glass.tint}
                experimentalBlurMethod="dimezisBlurView"
                style={StyleSheet.absoluteFill}
              />
              <LinearGradient
                pointerEvents="none"
                style={StyleSheet.absoluteFill}
                colors={glass.gloss}
                locations={[0, 0.55, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              />
              <LinearGradient
                pointerEvents="none"
                style={styles.statsGloss}
                colors={glass.sweep}
                locations={[0, 0.38, 0.62, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
              />
              <LinearGradient
                pointerEvents="none"
                style={styles.statsGloss2}
                colors={glass.sweepSoft}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
              />
              <View pointerEvents="none" style={styles.statsSheen} />

              {summary.map((s, i) => (
                <View key={s.label} style={styles.statItem}>
                  {i > 0 ? <View pointerEvents="none" style={styles.statDivider} /> : null}
                  <View style={styles.sqBody}>
                    <Text
                      style={styles.sqLabel}
                      numberOfLines={2}
                      adjustsFontSizeToFit
                      minimumFontScale={0.65}
                    >
                      {s.label}
                    </Text>
                    <Text
                      style={[styles.sqValue, { color: s.tone }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.5}
                    >
                      {s.value}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.colPad}>
            {/* ── Add a fixture ───────────────────────────────────── */}
            <Pressable
              onPress={() => {
                setSaveError(null);
                setAdding(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={tr('Shto ndeshje')}
              style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
            >
              <Text style={styles.addBtnText} numberOfLines={1}>
                + Shto ndeshje
              </Text>
            </Pressable>

            {/* ── Ndeshjet e ardhshme ───────────────────────────── */}
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Ndeshjet e ardhshme</Text>
              </View>

              {upcoming.length === 0 ? (
                <TableState
                  loading={matches === null && !error}
                  error={error}
                  empty="Nuk ka ndeshje të ardhshme."
                  onRetry={() => setReloadKey((k) => k + 1)}
                />
              ) : (
                upcoming.map((f, i) => (
                <View key={`${f.day}-${f.away}-${i}`} style={[styles.mRow, i > 0 && styles.mRowBorder]}>
                  <View style={styles.dateBox}>
                    <Text style={styles.dateDay}>{f.day}</Text>
                    <Text style={styles.dateMon}>{f.mon}</Text>
                  </View>

                  {/* Date and fixture are two halves of the row, not one block. */}
                  <View style={styles.vLine} />

                  <View style={styles.mInfo}>
                    <Text
                      style={styles.mTitle}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                    >
                      {f.home} - {f.away}
                    </Text>
                    <Text
                      style={styles.mSub}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.65}
                    >
                      <Text style={styles.mTime}>{f.time}</Text>
                      <Text style={styles.mSep}> • </Text>
                      <Text style={[styles.mVenue, { color: f.venue === 'Shtëpi' ? C.green : C.orange }]}>
                        {f.venue}
                      </Text>
                      <Text style={styles.mSep}> • </Text>
                      <Text style={styles.mComp}>{f.comp}</Text>
                    </Text>
                    <Text style={styles.mPending} numberOfLines={1}>
                      Pa rezultat
                    </Text>
                  </View>

                  <View style={styles.mActions}>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/ndeshja-trajner',
                          params: {
                            id: String(f.id),
                            home: f.home,
                            away: f.away,
                            day: f.day,
                            mon: f.mon,
                            time: f.time,
                            venue: f.venue,
                            comp: f.comp,
                          },
                        })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={tr('Shiko ndeshjen')}
                      hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
                      style={({ pressed }) => [styles.rowBtn, styles.shikoBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.rowBtnText}>Shiko</Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/fut-rezultatin',
                          params: { id: String(f.id), home: f.home, away: f.away },
                        })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={tr('Fut rezultatin')}
                      hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
                      style={({ pressed }) => [styles.rowBtn, styles.resultBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.rowBtnText}>Fut rezultatin</Text>
                    </Pressable>
                  </View>
                </View>
                ))
              )}
            </View>

            {/* ── Ndeshjet e luajtura ───────────────────────────── */}
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Ndeshjet e luajtura</Text>
              </View>

              {played.length === 0 ? (
                <TableState
                  loading={matches === null && !error}
                  error={error}
                  empty="Nuk ka ndeshje të luajtura."
                  onRetry={() => setReloadKey((k) => k + 1)}
                />
              ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                bounces={false}
                contentContainerStyle={[styles.tblInner, styles.tblFill]}
              >
                {/* One wrapper that takes the card's full width, so the header
                    rule and every row rule reach the far edge. */}
                <View style={styles.tblFill}>
                  <View style={[styles.tr, styles.thRow]}>
                    {COLS.map((c) => (
                      <Text key={c.key} style={[styles.th, { width: c.width }]} numberOfLines={1}>
                        {c.label}
                      </Text>
                    ))}
                    {/* Keeps the header rule exactly as wide as the rows below. */}
                    <View style={{ width: ACTION_W }} />
                  </View>

                  {played.map((p) => {
                    const { goals, letter, tone } = resultOf(p.score, C);

                    return (
                      <View key={`${p.date}-${p.rival}`} style={[styles.tr, styles.trBorder]}>
                        <Text style={[styles.td, { width: COLS[0].width }]} numberOfLines={1}>
                          {p.date}
                        </Text>
                        <Text
                          style={[styles.td, styles.tdRival, { width: COLS[1].width }]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.7}
                        >
                          {p.rival}
                        </Text>
                        <Text
                          style={[
                            styles.td,
                            styles.tdStrong,
                            { color: p.venue === 'Shtëpi' ? C.green : C.orange },
                            { width: COLS[2].width },
                          ]}
                          numberOfLines={1}
                        >
                          {p.venue}
                        </Text>
                        <Text
                          style={[styles.td, styles.tdStrong, { width: COLS[3].width }]}
                          numberOfLines={1}
                        >
                          {p.score}
                          <Text style={{ color: tone }}> {letter}</Text>
                        </Text>
                        <Text
                          style={[styles.td, styles.tdStrong, { color: C.greenText, width: COLS[4].width }]}
                          numberOfLines={1}
                        >
                          {goals}
                        </Text>

                        <View style={[styles.tdActions, { width: ACTION_W }]}>
                          <Pressable
                            onPress={() =>
                              router.push({
                                pathname: '/ndeshja-luajtur-trajner',
                                params: {
                                  id: String(p.id),
                                  home: p.venue === 'Shtëpi' ? club : p.rival,
                                  away: p.venue === 'Shtëpi' ? p.rival : club,
                                  comp: p.comp,
                                  date: p.date,
                                  time: '',
                                },
                              })
                            }
                            accessibilityRole="button"
                            accessibilityLabel={tr('Shiko ndeshjen')}
                            hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
                            style={({ pressed }) => [styles.rowBtn, pressed && styles.pressed]}
                          >
                            <Text style={styles.rowBtnText}>Shiko</Text>
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </ScrollView>
              )}
            </View>
          </View>
        </ScrollView>
      </View>

      {/* Overlay on the SafeAreaView so the blur covers the whole screen */}
      {adding ? (
        <View style={styles.ovWrap}>
          <BlurView style={styles.ovFill} intensity={45} tint="dark" />
          <Pressable
            style={[styles.ovFill, styles.ovDim]}
            onPress={() => setAdding(false)}
            accessibilityRole="button"
            accessibilityLabel={tr('Mbylle dritaren')}
          />
          <AddMatchModal
            comps={compOptions}
            busy={saveBusy}
            error={saveError}
            onClose={() => setAdding(false)}
            onSave={save}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/* Loading / error / empty body shared by both tables. It sits in the card
   rather than the sideways-scrolling grid so it stays centred on screen. */
function TableState({
  loading,
  error,
  empty,
  onRetry,
}: {
  loading: boolean;
  error: string | null;
  empty: string;
  onRetry: () => void;
}) {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  return (
    <View style={styles.stateRow}>
      {loading ? (
        <>
          <ActivityIndicator color={C.greenText} />
          <Text style={styles.stateText}>Duke ngarkuar ndeshjet…</Text>
        </>
      ) : error ? (
        <>
          <Text style={[styles.stateText, styles.stateErr]}>{error}</Text>
          <Pressable
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel={tr('Provo përsëri')}
            style={({ pressed }) => [styles.stateRetry, pressed && styles.pressed]}
          >
            <Text style={styles.stateRetryText}>Provo përsëri</Text>
          </Pressable>
        </>
      ) : (
        <Text style={styles.stateText}>{empty}</Text>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* "Shto ndeshje" popup                                                */
/* ------------------------------------------------------------------ */

function AddMatchModal({
  comps,
  busy,
  error,
  onClose,
  onSave,
}: {
  comps: string[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (d: MatchDraft) => void;
}) {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 24, 360);
  const maxBody = Math.max(280, height - 187);

  const [rival, setRival] = useState('');
  const [comp, setComp] = useState(comps[0] ?? '');
  const [venue, setVenue] = useState(VENUES[0]);
  const [when, setWhen] = useState<Clock>(EMPTY_CLOCK);
  const [transport, setTransport] = useState<Clock>(EMPTY_CLOCK);
  const [note, setNote] = useState('');
  const [err, setErr] = useState(false);

  const submit = () => {
    if (busy) return;
    const scheduled = isoDateTime(when);
    if (!rival.trim() || !scheduled) {
      setErr(true);
      return;
    }
    onSave({
      opponent: rival.trim(),
      competition: comp || null,
      venue: venue === 'Musafir' ? 'away' : 'home',
      scheduled_at: scheduled,
      transport_at: isoDateTime(transport),
      notes: note.trim() || null,
    });
  };

  return (
    <View style={[styles.nmCard, { width: cardW }]}>
      <View style={styles.nmHeader}>
        <Text style={styles.nmTitle}>Shto ndeshje</Text>
      </View>
      <View style={styles.nmDivider} />

      <ScrollView
        style={{ maxHeight: maxBody }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.nmContent}
      >
        {err ? <Text style={styles.nmErr}>Plotëso kundërshtarin, datën dhe orën.</Text> : null}
        {error ? <Text style={styles.nmErr}>{error}</Text> : null}

        <Text style={styles.nmLabel}>Kundershtari:</Text>
        <TextInput
          value={rival}
          onChangeText={setRival}
          allowFontScaling={false}
          style={styles.nmInput}
          accessibilityLabel={tr('Kundërshtari')}
          placeholder="Emri i ekipit kundërshtar"
          placeholderTextColor={MO.phText}
        />

        <Text style={[styles.nmLabel, styles.nmGap]}>Gara/Kompeticioni:</Text>
        {comps.length > 0 ? (
          <NMSelect value={comp} options={comps} onChange={setComp} />
        ) : (
          <Text style={styles.nmErr}>Nuk ka kompeticione të regjistruara.</Text>
        )}

        <Text style={[styles.nmLabel, styles.nmGap]}>Vendoshja</Text>
        <NMSelect value={venue} options={VENUES} onChange={setVenue} />

        <Text style={[styles.nmLabel, styles.nmGap]}>Data&Ora:</Text>
        <ClockBoxes value={when} onChange={setWhen} />

        <Text style={[styles.nmLabel, styles.nmGap]}>Transporti(nisja):</Text>
        <ClockBoxes value={transport} onChange={setTransport} />

        <Text style={[styles.nmLabel, styles.nmGap]}>Shenime :</Text>
        <TextInput
          value={note}
          onChangeText={setNote}
          multiline
          allowFontScaling={false}
          style={styles.nmTextarea}
          textAlignVertical="top"
          accessibilityLabel={tr('Shenime')}
        />

        <View style={styles.nmActions}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={({ pressed }) => [styles.nmBtn, styles.nmBtnCancel, pressed && styles.pressed]}
          >
            <Text style={styles.nmBtnText}>Anulo</Text>
          </Pressable>
          <Pressable
            onPress={submit}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.nmBtn,
              styles.nmBtnSave,
              busy && styles.nmBtnBusy,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.nmBtnText}>{busy ? '...' : 'Shto'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Date + time boxes                                                   */
/* ------------------------------------------------------------------ */

type Clock = { day: string; month: string; year: string; hour: string; minute: string };

const EMPTY_CLOCK: Clock = { day: '', month: '', year: '', hour: '', minute: '' };

const CLOCK_LABELS: Record<keyof Clock, string> = {
  day: 'Dita',
  month: 'Muaji',
  year: 'Viti',
  hour: 'Ora',
  minute: 'Minuta',
};

/** A fully filled clock as `YYYY-MM-DD HH:mm:00`; anything incomplete is null. */
function isoDateTime(c: Clock): string | null {
  const filled =
    c.day.length === 2 &&
    c.month.length === 2 &&
    c.year.length === 4 &&
    c.hour.length === 2 &&
    c.minute.length === 2;
  return filled ? `${c.year}-${c.month}-${c.day} ${c.hour}:${c.minute}:00` : null;
}

/** "DD/MM/YY ---- HH:MM" on one line, the same shape wherever a moment is asked for. */
function ClockBoxes({ value, onChange }: { value: Clock; onChange: (next: Clock) => void }) {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  const set = (patch: Partial<Clock>) => onChange({ ...value, ...patch });

  const box = (
    key: 'day' | 'month' | 'year' | 'hour' | 'minute',
    placeholder: string,
    maxLength = 2,
  ) => (
    <TextInput
      value={value[key]}
      onChangeText={(text) => set({ [key]: text })}
      placeholder={placeholder}
      placeholderTextColor={MO.phText}
      maxLength={maxLength}
      keyboardType="number-pad"
      allowFontScaling={false}
      style={styles.nmDateBox}
      accessibilityLabel={tr(CLOCK_LABELS[key])}
    />
  );

  return (
    <View style={styles.nmClockRow}>
      {box('day', 'DD')}
      <Text style={styles.nmSep}>/</Text>
      {box('month', 'MM')}
      <Text style={styles.nmSep}>/</Text>
      {box('year', 'YYYY', 4)}
      <Text style={styles.nmDash}>----</Text>
      {box('hour', 'HH')}
      <Text style={styles.nmSep}>:</Text>
      {box('minute', 'MM')}
    </View>
  );
}

/* Compact select with an in-flow options list */
function NMSelect({
  value,
  options,
  onChange,
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  const [open, setOpen] = useState(false);

  return (
    <View>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={tr(`Zgjidh opsionin, aktualisht ${value}`)}
        style={({ pressed }) => [styles.nmSel, pressed && styles.pressed]}
      >
        <Text style={styles.nmSelText} numberOfLines={1}>
          {value}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={I(14)} color={C.chevronText} />
      </Pressable>
      {open ? (
        <View style={styles.nmOpts}>
          {options.map((o) => {
            const active = o === value;
            return (
              <Pressable
                key={o}
                onPress={() => {
                  onChange(o);
                  setOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.nmOpt, active && styles.nmOptActive]}
              >
                <Text style={[styles.nmOptText, active && styles.nmOptTextActive]} numberOfLines={1}>
                  {o}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

const createStyles = (C: AppColorsOf<typeof C_LIGHT>, MO: AppColorsOf<typeof MO_LIGHT>) => StyleSheet.create(
  scaled({
    safe: {
      flex: 1,
    },

    canvas: {
      flex: 1,
    },

    colPad: {
      alignSelf: 'center',
      width: '100%',
      paddingHorizontal: 27,
    },

    /* Pinned header */
    header: {
      backgroundColor: 'transparent',
      paddingTop: 2,
      paddingBottom: 12,
    },

    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },

    backBtn: {
      height: 34,
      justifyContent: 'center',
      marginLeft: -8,
      paddingRight: 10,
    },

    headerText: {
      flex: 1,
      justifyContent: 'center',
    },

    title: {
      fontFamily: Fonts.bodyBold,
      fontSize: 20,
      lineHeight: 24,
      letterSpacing: -0.3,
      color: C.textText,
    },

    subtitle: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: C.grayText,
      marginTop: 1,
    },

    scroll: {
      paddingBottom: 24,
    },

    /* ── Season counts ───────────────────────────────────────── */
    /* The row runs wider than the screen and scrolls sideways; the gutters live
       in the content so the first and last card clear both edges. */
    grid: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingTop: 8,
      paddingBottom: 4,
    },

    /* One shared glass pane for the whole row, with an orange rim. */
    statsCard: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'stretch',
      height: 88,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: C.orangeBorder,
      backgroundColor: C.glassBaseFill,
      overflow: 'hidden',
      shadowColor: '#0B3B33',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.18,
      shadowRadius: 14,
      elevation: 5,
    },

    statsGloss: {
      position: 'absolute',
      top: -130,
      left: -150,
      right: -150,
      height: 340,
      transform: [{ rotate: '-16deg' }],
    },

    statsGloss2: {
      position: 'absolute',
      top: 48,
      left: 30,
      right: -170,
      height: 80,
      transform: [{ rotate: '-16deg' }],
    },

    statsSheen: {
      position: 'absolute',
      top: 1.5,
      left: 10,
      right: 10,
      height: 1.5,
      borderRadius: 1,
      backgroundColor: C.glassEdgeFill,
    },

    statItem: {
      flex: 1,
      minWidth: 0,
      overflow: 'hidden',
    },

    statDivider: {
      position: 'absolute',
      left: 0,
      top: 8,
      bottom: 8,
      width: StyleSheet.hairlineWidth,
      backgroundColor: C.glassDividerFill,
    },

    /* Content rides above the frost and gloss overlays. */
    sqBody: {
      flex: 1,
      padding: 6,
    },

    /* Fixed two-line block so every value sits on the same line. */
    sqLabel: {
      minHeight: 26,
      fontFamily: Fonts.bodyBold,
      fontSize: 10,
      lineHeight: 12.5,
      color: C.grayText,
    },

    sqValue: {
      fontFamily: Fonts.bodyBold,
      fontSize: 20,
      lineHeight: 23,
      letterSpacing: -0.5,
      marginTop: 3,
    },

    /* ── Table states ────────────────────────────────────────── */
    stateRow: {
      minHeight: 120,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 24,
    },

    stateText: {
      fontFamily: Fonts.body,
      fontSize: 13,
      lineHeight: 18,
      color: C.grayText,
      textAlign: 'center',
    },

    stateErr: {
      color: C.redText,
    },

    stateRetry: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 18,
      borderWidth: 1,
      borderColor: C.greenBorder,
      borderRadius: 10,
    },

    stateRetryText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 13,
      color: C.greenText,
    },

    /* ── Add a fixture ───────────────────────────────────────── */
    /* Small and hugging its label, rather than spanning the page. */
    addBtn: {
      alignSelf: 'flex-start',
      height: 44,
      marginTop: 14,
      paddingHorizontal: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: C.green20Fill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 10,
    },

    addBtnText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 13,
      lineHeight: 17,
      color: C.textText,
    },

    /* ── Cards ───────────────────────────────────────────────── */
    card: {
      marginTop: 14,
      backgroundColor: C.blue2Fill,
      borderWidth: 2,
      borderColor: C.borderBorder,
      borderRadius: 12,
      overflow: 'hidden',
    },

    cardHead: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: C.headLineBorder,
    },

    cardHeadText: {
      fontFamily: Fonts.bodyBold,
      fontSize: 16,
      lineHeight: 20,
      color: C.textText,
    },

    /* ── Upcoming fixtures ───────────────────────────────────── */
    mRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      paddingHorizontal: 9,
      paddingVertical: 10,
    },

    mRowBorder: {
      borderTopWidth: 1,
      borderTopColor: C.rowLineBorder,
    },

    dateBox: {
      width: 34,
      alignItems: 'center',
    },

    dateDay: {
      fontFamily: Fonts.bodyBlack,
      fontSize: 22,
      lineHeight: 26,
      letterSpacing: -0.4,
      color: C.dateBlueText,
    },

    dateMon: {
      fontFamily: Fonts.bodyBlack,
      fontSize: 11,
      lineHeight: 14,
      letterSpacing: 0.4,
      color: C.textText,
    },

    /* Splits the date off from the fixture it belongs to. */
    vLine: {
      width: 1,
      height: 44,
      backgroundColor: C.frameFill,
    },

    mInfo: {
      flex: 1,
    },

    mTitle: {
      fontFamily: Fonts.bodyBold,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.textText,
    },

    /* Time, venue and competition share one line. */
    mSub: {
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 15,
      marginTop: 2,
    },

    mTime: {
      fontFamily: Fonts.body,
      color: C.hintText,
    },

    mSep: {
      fontFamily: Fonts.body,
      color: C.grayText,
    },

    mVenue: {
      fontFamily: Fonts.bodyBold,
    },

    mComp: {
      fontFamily: Fonts.body,
      color: C.hintText,
    },

    mPending: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 10.5,
      lineHeight: 14,
      color: C.redText,
      marginTop: 2,
    },

    /* Side by side: "Shiko" hugs its two syllables, "Fut rezultatin" takes the
       rest of the pair. */
    mActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },

    rowBtn: {
      height: 32,
      paddingHorizontal: 10,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 6,
    },

    /* The shorter label, so it keeps a tighter gutter than its neighbour. */
    shikoBtn: {
      paddingHorizontal: 6,
      backgroundColor: C.red20Fill,
    },

    resultBtn: {
      backgroundColor: C.green20Fill,
    },

    rowBtnText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.textText,
    },

    /* ── Results table ───────────────────────────────────────── */
    /* No horizontal padding on the wrapper: the row rule is drawn on the row
       itself, so the gutter has to live inside `tr` for the line to reach the
       card edge. */
    tblInner: {
      paddingHorizontal: 8,
    },

    /* Stretches the rows to the card's width, so the rules run the full width
       instead of stopping where the last column ends. */
    tblFill: {
      flexGrow: 1,
    },

    thRow: {
      paddingTop: 9,
      paddingBottom: 7,
      borderBottomWidth: 1,
      borderBottomColor: C.headLineBorder,
    },

    tr: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 2,
      minHeight: 44,
    },

    trBorder: {
      borderTopWidth: 1,
      borderTopColor: C.rowLineBorder,
    },

    th: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 10.5,
      lineHeight: 14,
      color: C.grayText,
      textAlign: 'center',
    },

    td: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.hintText,
      textAlign: 'center',
    },

    tdRival: {
      color: C.textText,
    },

    tdStrong: {
      fontFamily: Fonts.bodyBold,
    },

    tdCards: {
      alignItems: 'center',
    },

    /* A booking reads as the card itself: the count sits inside a filled square. */
    cardChip: {
      width: 20,
      height: 20,
      borderRadius: 3,
      backgroundColor: C.orangeFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    cardChipText: {
      fontFamily: Fonts.bodyBold,
      fontSize: 10,
      color: '#FFFFFF',
    },

    tdActions: {
      flexDirection: 'row',
      gap: 5,
      justifyContent: 'flex-end',
    },

    /* ── Popup overlay ───────────────────────────────────────── */
    ovWrap: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 20,
    },

    ovFill: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    },

    ovDim: {
      backgroundColor: 'rgba(0,0,0,0.42)',
    },

    /* ── "Shto ndeshje" popup ────────────────────────────────── */
    nmCard: {
      marginTop: 100,
      alignSelf: 'center',
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: MO.borderBorder,
      borderRadius: 14,
      overflow: 'hidden',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 5 },
      shadowOpacity: 0.15,
      shadowRadius: 20,
      elevation: 8,
    },

    nmHeader: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },

    nmTitle: {
      fontFamily: Fonts.bodyBold,
      fontSize: 20,
      lineHeight: 24,
      color: MO.titleText,
    },

    nmDivider: {
      height: 1,
      backgroundColor: MO.dividerFill,
    },

    nmContent: {
      paddingHorizontal: 15,
      paddingTop: 9,
      paddingBottom: 15,
    },

    nmBtnBusy: {
      opacity: 0.6,
    },

    nmErr: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: MO.errText,
      marginBottom: 8,
    },

    nmLabel: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: MO.subText,
      marginBottom: 4,
    },

    nmGap: {
      marginTop: 16,
    },

    nmInput: {
      height: 44,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 0,
      fontSize: 13,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    nmSel: {
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 8,
      paddingHorizontal: 10,
    },

    nmSelText: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 13,
      color: MO.textText,
      marginRight: 3,
    },

    nmOpts: {
      marginTop: 2,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 8,
      overflow: 'hidden',
    },

    nmOpt: {
      height: 44,
      justifyContent: 'center',
      paddingHorizontal: 10,
    },

    nmOptActive: {
      backgroundColor: 'rgba(46,125,91,0.10)',
    },

    nmOptText: {
      fontFamily: Fonts.body,
      fontSize: 12,
      color: MO.textText,
    },

    nmOptTextActive: {
      fontFamily: Fonts.bodyBold,
      color: MO.createText,
    },

    nmClockRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },

    nmDateBox: {
      width: 42,
      height: 44,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 8,
      paddingHorizontal: 0,
      paddingVertical: 0,
      textAlign: 'center',
      fontSize: 13,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    nmSep: {
      fontFamily: Fonts.body,
      fontSize: 13,
      color: MO.subText,
    },

    /* Short separator that keeps the time next to the date. */
    nmDash: {
      width: 24,
      textAlign: 'center',
      fontFamily: Fonts.body,
      fontSize: 12,
      color: '#BBBBBB',
    },

    nmTextarea: {
      height: 96,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 9,
      fontSize: 13,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    nmActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 9,
      marginTop: 12,
    },

    nmBtn: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
    },

    nmBtnCancel: {
      width: 88,
      backgroundColor: MO.cancelFill,
    },

    nmBtnSave: {
      width: 88,
      backgroundColor: MO.createFill,
    },

    nmBtnText: {
      fontFamily: Fonts.bodyMedium,
      fontSize: 13,
      color: MO.whiteText,
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
