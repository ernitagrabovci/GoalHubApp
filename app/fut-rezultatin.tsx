import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import {
  useEffect,
  useState,
} from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { ApiError } from '@/lib/api/errors';
import { getMatch, saveMatchResult, type MatchStatInput } from '@/lib/api/matches';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { TextInput } from '@/components/ui/translated-text-input';
import { useLanguage } from '@/lib/i18n';

/**
 * Fut rezultatin — opened from the button of the same name on the trainer's
 * fixtures, both on the match page and on the row of the fixtures table. The
 * trainer sets the final score and each player's line, then saves.
 */

const C_LIGHT = {
  white: '#FFFFFF',
  page: '#F7F9F8',
  line: 'rgba(0,0,0,0.025)',

  text: '#17251E',
  gray: '#52645A',
  hint: '#6E6E6E',

  /* Every card and control is rimmed in a thin black line. */
  frame: '#DCE5DF',
  headLine: 'rgba(30,40,35,0.10)',
  rowLine: 'rgba(100,140,190,0.22)',

  blue1: '#E3EEFB',
  blue2: '#F7F9F8',

  green: '#2E7D5B',
  red: '#B91C1C',
  green10: 'rgba(21,148,71,0.10)',
  green20: 'rgba(21,148,71,0.20)',
};

/* The score in each of the two boxes below the team names. */
const SCORES = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

type ColKey = 'goals' | 'assists' | 'minutes' | 'yellow' | 'red' | 'nota';

const COLS: { key: ColKey | 'name'; label: string; width: number }[] = [
  { key: 'name', label: 'Lojtari', width: 118 },
  { key: 'goals', label: 'Gola', width: 58 },
  { key: 'assists', label: 'Asiste', width: 64 },
  { key: 'minutes', label: 'Minuta', width: 62 },
  { key: 'yellow', label: 'K. verdhë', width: 62 },
  { key: 'red', label: 'K. kuq', width: 62 },
  { key: 'nota', label: 'Nota', width: 58 },
];

type StatRow = {
  /* The backend player id, or null for the static fallback rows. */
  playerId: number | null;
  name: string;
  goals: string;
  assists: string;
  minutes: string;
  yellow: string;
  red: string;
  nota: string;
};

/** A number out of a text box; empty or invalid falls back. */
function numOr(value: string, fallback: number): number {
  const n = Number(value.replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}

export default function EnterResultScreen() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { token, signOut, club } = useSession();

  const params = useLocalSearchParams<{ id?: string; home?: string; away?: string }>();

  const matchId = params.id ? Number(params.id) : null;
  const hasId = matchId !== null && !Number.isNaN(matchId);

  const home = params.home ?? '—';
  const away = params.away ?? '';
  const clubName = club?.name ?? '';
  /* The side we are not: the fixture lists the club alongside its opponent. */
  const rival = clubName && home.includes(clubName) ? away : home;

  const [homeScore, setHomeScore] = useState('0');
  const [awayScore, setAwayScore] = useState('0');
  /* The match's venue, once loaded — decides which box is our own goals. */
  const [venue, setVenue] = useState<string | null>(null);
  const [stats, setStats] = useState<StatRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* Which score box is unrolled, or null when both are shut. */
  const [openBox, setOpenBox] = useState<'home' | 'away' | null>(null);

  /* Whichever side is the club is `goals_for`. The match's `venue` tells us the
     club's own side (`home` → club is the home team); without a loaded match we
     fall back to whether the fixture lists the club first. */
  const clubIsHome =
    venue != null ? venue === 'home' : clubName !== '' && home.includes(clubName);

  const setStat = (index: number, key: ColKey, value: string) =>
    setStats((prev) => prev.map((r, i) => (i === index ? { ...r, [key]: value } : r)));

  /* Load the match, then its per-player line. `lineup` is the fallback order:
     call-ups first, then any saved stats, then nothing. */
  useEffect(() => {
    if (!token || !hasId) return;
    const controller = new AbortController();

    getMatch(token, matchId as number, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const match = res.data;
        const atHome = match.venue === 'home';
        setVenue(match.venue);
        setHomeScore(String(atHome ? match.goals_for ?? 0 : match.goals_against ?? 0));
        setAwayScore(String(atHome ? match.goals_against ?? 0 : match.goals_for ?? 0));

        if (match.lineup && match.lineup.length > 0) {
          setStats(
            match.lineup
              .filter((l) => l.type !== 'out')
              .map((l) => ({
                playerId: l.player_id,
                name: l.player_name ?? '—',
                goals: '0',
                assists: '0',
                minutes: l.type === 'starter' ? '90' : '0',
                yellow: '0',
                red: '0',
                nota: '',
              })),
          );
        } else if (match.player_stats && match.player_stats.length > 0) {
          setStats(
            match.player_stats.map((s) => ({
              playerId: s.player_id,
              name: s.player_name ?? '—',
              goals: String(s.goals ?? 0),
              assists: String(s.assists ?? 0),
              minutes: s.minutes_played != null ? String(s.minutes_played) : '',
              yellow: String(s.yellow_cards ?? 0),
              red: String(s.red_cards ?? 0),
              nota: s.rating != null ? String(s.rating) : '',
            })),
          );
        } else {
          setStats([]);
        }
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setError('Nuk mund të ngarkohen statistikat.');
      });

    return () => controller.abort();
  }, [token, matchId, hasId, router, signOut]);

  const save = () => {
    if (saving) return;
    /* No match id: there is nothing to save the stats against. */
    if (!hasId || !token) {
      setError('Ndeshja nuk u identifikua. Kthehu dhe provo përsëri.');
      return;
    }

    const payload: Record<number, MatchStatInput> = {};
    for (const row of stats) {
      if (row.playerId == null) continue;
      payload[row.playerId] = {
        goals: Math.max(0, Math.trunc(numOr(row.goals, 0))),
        assists: Math.max(0, Math.trunc(numOr(row.assists, 0))),
        minutes_played: row.minutes.trim() === '' ? null : Math.max(0, Math.trunc(numOr(row.minutes, 0))),
        yellow_cards: Math.max(0, Math.trunc(numOr(row.yellow, 0))),
        red_cards: Math.max(0, Math.trunc(numOr(row.red, 0))),
        rating: row.nota.trim() === '' ? null : numOr(row.nota, 0),
      };
    }

    setSaving(true);
    setError(null);

    saveMatchResult(token, matchId as number, {
      goals_for: numOr(clubIsHome ? homeScore : awayScore, 0),
      goals_against: numOr(clubIsHome ? awayScore : homeScore, 0),
      stats: Object.keys(payload).length ? payload : undefined,
    })
      .then(() => router.back())
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setSaving(false);
        if (err instanceof ApiError && err.status === 0) {
          setError('Nuk mund të lidhemi me serverin. Kontrollo lidhjen.');
        } else if (err instanceof ApiError && err.status === 422) {
          setError('Të dhënat nuk janë të vlefshme.');
        } else {
          setError('Nuk mund të ruhet rezultati.');
        }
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
                  {rival ? `Statistikat - vs ${rival}` : 'Statistikat'}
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
          <View style={styles.colPad}>
            {/* ── Rezultati final ───────────────────────────────── */}
            {/* Lifted while a box is unrolled, so the options fall over the
                table below instead of under it. */}
            <View
              style={[
                styles.card,
                styles.scoreCard,
                openBox && styles.cardLift,
              ]}
            >
              <View style={styles.head}>
                <Text style={styles.headTextBlack} numberOfLines={1}>
                  Rezultati final
                </Text>
              </View>
              <View style={styles.headLine} />

              <View style={styles.scoreBody}>
                <View style={styles.namesRow}>
                  <Text
                    style={styles.teamName}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                  >
                    {home}
                  </Text>
                  <View style={styles.dashGap} />
                  <Text
                    style={styles.teamName}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                  >
                    {away}
                  </Text>
                </View>

                <View style={styles.scoreRow}>
                  <View style={styles.scoreCol}>
                    <ScoreBox
                      value={homeScore}
                      tone={C.green}
                      label={`Golat e ${home}`}
                      open={openBox === 'home'}
                      setOpen={(v) => setOpenBox(v ? 'home' : null)}
                      onChange={setHomeScore}
                    />
                  </View>
                  <Text style={styles.scoreDash}>-</Text>
                  <View style={styles.scoreCol}>
                    <ScoreBox
                      value={awayScore}
                      tone={C.red}
                      label={`Golat e ${away}`}
                      open={openBox === 'away'}
                      setOpen={(v) => setOpenBox(v ? 'away' : null)}
                      onChange={setAwayScore}
                    />
                  </View>
                </View>
              </View>
            </View>

            {/* ── Statistikat e lojtarëve ───────────────────────── */}
            <View style={[styles.card, styles.cardGap]}>
              <View style={styles.head}>
                <Text style={styles.headTextBlack} numberOfLines={1}>
                  Statistikat e lojtarëve
                </Text>
              </View>
              <View style={styles.headLine} />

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
                  </View>

                  {stats.map((row, i) => (
                    <View
                      key={`${row.playerId ?? 'row'}-${i}`}
                      style={[styles.tr, i > 0 && styles.trBorder]}
                    >
                      {COLS.map((c) =>
                        c.key === 'name' ? (
                          <Text
                            key={c.key}
                            style={[styles.tdName, { width: c.width }]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.8}
                          >
                            {row.name}
                          </Text>
                        ) : (
                          <TextInput
                            key={c.key}
                            value={row[c.key]}
                            onChangeText={(text) => setStat(i, c.key as ColKey, text)}
                            keyboardType={c.key === 'nota' ? 'decimal-pad' : 'number-pad'}
                            allowFontScaling={false}
                            style={[styles.tdInput, { width: c.width }]}
                          />
                        ),
                      )}
                    </View>
                  ))}

                  {stats.length === 0 ? (
                    <View style={[styles.tr, styles.trBorder]}>
                      <Text style={[styles.tdName, { width: 300 }]} numberOfLines={1}>
                        Nuk ka lojtarë të regjistruar për këtë ndeshje.
                      </Text>
                    </View>
                  ) : null}
                </View>
              </ScrollView>
            </View>

            {/* ── Save ──────────────────────────────────────────── */}
            {error ? (
              <Text style={styles.errorText} numberOfLines={2}>
                {error}
              </Text>
            ) : null}

            <Pressable
              onPress={save}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={tr('Ruaj rezultatin')}
              style={({ pressed }) => [
                styles.saveBtn,
                saving && styles.saveBtnOff,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.saveText} numberOfLines={1}>
                Ruaj rezultatin
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

/* ------------------------------------------------------------------ */
/* One score box                                                       */
/* ------------------------------------------------------------------ */

function ScoreBox({
  value,
  tone,
  label,
  open,
  setOpen,
  onChange,
}: {
  value: string;
  tone: string;
  label: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  onChange: (v: string) => void;
}) {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  return (
    <View style={styles.scoreWrap}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityLabel={tr(label)}
        style={({ pressed }) => [styles.scoreBox, { borderColor: tone }, pressed && styles.pressed]}
      >
        <Text style={styles.scoreValue} numberOfLines={1}>
          {value}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={I(13)} color={C.textText} />
      </Pressable>

      {open ? (
        <View style={styles.scoreOpts}>
          {SCORES.map((s) => {
            const active = s === value;
            return (
              <Pressable
                key={s}
                onPress={() => {
                  onChange(s);
                  setOpen(false);
                }}
                accessibilityRole="button"
                accessibilityLabel={tr(s)}
                style={[styles.scoreOpt, active && styles.scoreOptActive]}
              >
                <Text
                  style={[styles.scoreOptText, active && styles.scoreOptTextActive]}
                  numberOfLines={1}
                >
                  {s}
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

const createStyles = (C: AppColorsOf<typeof C_LIGHT>) => StyleSheet.create(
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

    scroll: {
      paddingBottom: 24,
    },

    /* ── Cards ───────────────────────────────────────────────── */
    card: {
      backgroundColor: C.blue2Fill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 5,
      overflow: 'hidden',
    },

    cardGap: {
      marginTop: 14,
    },

    /* The score box unrolls past this card's foot, so nothing may clip it. */
    scoreCard: {
      overflow: 'visible',
    },

    cardLift: {
      zIndex: 30,
      elevation: 30,
    },

    head: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      paddingVertical: 9,
    },

    headTextBlack: {
      textAlign: 'center',
      fontFamily: Fonts.bodyBold,
      fontSize: 13,
      lineHeight: 17,
      color: C.textText,
    },

    headLine: {
      height: 1,
      backgroundColor: C.headLineFill,
    },

    /* ── Rezultati final ─────────────────────────────────────── */
    scoreBody: {
      backgroundColor: C.blue1Fill,
      borderBottomLeftRadius: 4,
      borderBottomRightRadius: 4,
    },

    /* The two names sit centred over their own box below. */
    namesRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      paddingHorizontal: 10,
      paddingTop: 12,
    },

    teamName: {
      flex: 1,
      textAlign: 'center',
      fontFamily: Fonts.bodyBold,
      fontSize: 12.5,
      lineHeight: 16,
      color: C.textText,
    },

    dashGap: {
      width: 18,
    },

    scoreRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingTop: 9,
      paddingBottom: 14,
    },

    scoreCol: {
      flex: 1,
      alignItems: 'center',
    },

    scoreDash: {
      width: 18,
      textAlign: 'center',
      fontFamily: Fonts.bodyBold,
      fontSize: 15,
      color: C.textText,
    },

    /* The two rectangles carry the tone on their rim only — the inside stays
       clear, so the body colour shows through. */
    scoreWrap: {
      width: 96,
    },

    scoreBox: {
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderRadius: 10,
    },

    scoreValue: {
      fontFamily: Fonts.bodyBold,
      fontSize: 16,
      color: C.textText,
    },

    /* Floats over the statistics table so opening it moves nothing. */
    scoreOpts: {
      position: 'absolute',
      top: 46,
      left: 0,
      right: 0,
      zIndex: 40,
      elevation: 12,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 8,
      overflow: 'hidden',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.18,
      shadowRadius: 8,
    },

    scoreOpt: {
      minHeight: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },

    scoreOptActive: {
      backgroundColor: C.green10Fill,
    },

    scoreOptText: {
      fontFamily: Fonts.body,
      fontSize: 12.5,
      color: C.textText,
    },

    scoreOptTextActive: {
      fontFamily: Fonts.bodyBold,
      color: C.greenText,
    },

    /* ── Statistikat e lojtarëve ─────────────────────────────── */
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
      fontSize: 10,
      lineHeight: 13,
      color: C.hintText,
    },

    tdName: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11,
      lineHeight: 14,
      color: C.textText,
    },

    /* A bare box per figure, ruled in grey so the rows read lighter than the
       headings above them. */
    tdInput: {
      height: 26,
      paddingHorizontal: 0,
      paddingVertical: 0,
      textAlign: 'center',
      fontFamily: Fonts.body,
      fontSize: 11,
      color: C.textText,
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: C.grayBorder,
      borderRadius: 3,
    },

    /* ── Save ────────────────────────────────────────────────── */
    errorText: {
      marginTop: 12,
      textAlign: 'center',
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 15,
      color: C.redText,
    },

    saveBtnOff: {
      opacity: 0.5,
    },

    saveBtn: {
      minHeight: 44,
      marginTop: 14,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
      backgroundColor: C.green20Fill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 10,
    },

    saveText: {
      fontFamily: Fonts.bodyBold,
      fontSize: 13,
      lineHeight: 18,
      color: C.textText,
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
