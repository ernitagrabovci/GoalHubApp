import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { FilterSelect, type FilterOption } from '@/components/filters/filter-select';
import { Fonts } from '@/constants/theme';
import { ApiError, loadErrorMessage } from '@/lib/api/errors';
import { listPlayers, playerStats } from '@/lib/api/players';
import { listTeams } from '@/lib/api/teams';
import type { ApiPlayer, ApiTeam, PlayerStats } from '@/lib/api/types';
import { POSITIONS, positionLabel } from '@/lib/player-position';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { useGlass } from '@/lib/glass';
import { useLanguage } from '@/lib/i18n';

/**
 * Lista e lojtarëve — the trainer's squad, opened from the "Lojtarët" card on
 * the trainer dashboard.
 *
 * Four orange-framed squares, the team/position filters, the squad table and
 * the Vlerësimet card.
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

  frame: '#DCE5DF',
  headLine: 'rgba(30,40,35,0.10)',
  rowLine: 'rgba(100,140,190,0.22)',

  blueSoft: '#E3EEFB',
  orange: '#B45309',
  green: '#2E7D5B',
  red: '#B91C1C',

  /* The ratings card borrows the "Ndeshjet" card's palette from the trainer
     home — cream ground, sand frame, amber button. */
  sand: '#F8EBD8',
  sandBorder: '#F0D9AE',
  sandBtn: '#D99A4A',
};

/* Same art the trainer home's "Ndeshjet" card uses, mirrored on both sides. */
const IMG = {
  ndeshjet: require('@/assets/dashboard/ndeshjet.png'),
};

/**
 * The squares sit on a near-white page, so a white frost on its own reads as
 * nothing. Shading the pane instead — a very light grey at the top edge
 * sweeping down to white — is what gives the surface its glassy shape.
 */
/* ── Headline squares ──────────────────────────────────────────────── */

type Square = { label: string; value: string };

const POSITION_OPTIONS: FilterOption[] = [
  { label: 'Të gjitha pozicionet', value: '' },
  ...POSITIONS.map((p) => ({ label: p.label, value: p.code })),
];

/* ── Squad table ───────────────────────────────────────────────────── */

type Status = 'Aktiv' | 'I lënduar' | 'I pezulluar';

type Player = {
  id: number;
  nr: string;
  name: string;
  pos: string;
  team: string;
  att: string;
  rating: string;
  status: Status;
};

const STATUS_TONE = (C: AppColorsOf<typeof C_LIGHT>): Record<Status, string> => ({
  Aktiv: C.green,
  'I lënduar': C.red,
  'I pezulluar': C.orange,
});

const COLS: { key: keyof Player; label: string; width: number }[] = [
  { key: 'nr', label: 'NR', width: 38 },
  { key: 'name', label: 'Emri', width: 132 },
  { key: 'pos', label: 'Pozicioni', width: 92 },
  { key: 'att', label: 'Prania në stërvitje', width: 118 },
  { key: 'rating', label: 'Vlerësimi', width: 76 },
  { key: 'status', label: 'Statusi', width: 84 },
];

const ACTION_W = 56;

/** Backend `health_status` → the table's existing labels, reusing the same
 *  three tones. `rehabilitation` reads as a player still out injured. */
function statusOf(health: string): Status {
  if (health === 'suspended') return 'I pezulluar';
  if (health === 'injured' || health === 'rehabilitation') return 'I lënduar';
  return 'Aktiv';
}

/** A fetched squad member → the table's row shape. Attendance and rating carry
 *  no API equivalent on the squad list, so they hold the dash placeholder. */
function toRow(p: ApiPlayer): Player {
  return {
    id: p.id,
    nr: p.jersey_number != null ? String(p.jersey_number) : '—',
    name: p.name ?? '—',
    pos: positionLabel(p.position),
    team: p.team?.name ?? '—',
    att: '—',
    rating: '—',
    status: statusOf(p.health_status),
  };
}

/** One cell of the shared summary pane. */
function SummarySquare({ square }: { square: Square }) {
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  return (
    <View style={styles.sqBody}>
      <Text
        style={styles.sqLabel}
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {square.label}
      </Text>
      <Text
        style={styles.sqValue}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.5}
      >
        {square.value}
      </Text>
    </View>
  );
}

export default function PlayerListScreen() {
  const { tr } = useLanguage();
  const glass = useGlass();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { token, signOut } = useSession();
  const [rows, setRows] = useState<Player[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [teams, setTeams] = useState<ApiTeam[]>([]);
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [teamFilter, setTeamFilter] = useState('');
  const [positionFilter, setPositionFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    playerStats(token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setStats(res);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) {
          signOut();
          router.replace('/login');
        }
      });

    return () => controller.abort();
  }, [token, router, signOut]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    listPlayers(
      token,
      {
        team_id: teamFilter ? Number(teamFilter) : undefined,
        position: positionFilter || undefined,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setRows(res.data.map(toRow));
        setTotal(res.meta.total);
        setLoading(false);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setRows([]);
        setLoading(false);
        setLoadError(loadErrorMessage(e, 'Nuk mund të ngarkohen lojtarët. Kontrollo lidhjen.'));
      });
    return () => controller.abort();
  }, [token, router, signOut, teamFilter, positionFilter, reload]);

  /* The teams fill the first filter's options. */
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    listTeams(token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setTeams(res.data);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) {
          signOut();
          router.replace('/login');
        }
      });
    return () => controller.abort();
  }, [token, router, signOut]);

  const teamOptions: FilterOption[] = [
    { label: 'Të gjitha ekipet', value: '' },
    ...teams.map((t) => ({ label: t.name, value: String(t.id) })),
  ];

  const teamName = teams.find((t) => String(t.id) === teamFilter)?.name;

  /* A refetch is triggered from an event, not the effect body, so the table
     can show its spinner immediately without a cascading render. */
  const restartLoad = () => {
    setLoading(true);
    setLoadError(null);
  };

  const onTeamChange = (value: string) => {
    restartLoad();
    setTeamFilter(value);
  };

  const onPositionChange = (value: string) => {
    restartLoad();
    setPositionFilter(value);
  };

  const retry = () => {
    restartLoad();
    setReload((value) => value + 1);
  };

  /* Every number here is black — no tone colour, unlike the other squares.
     Rehabilitation counts as injured, the same way the table's status does. */
  const summary: Square[] = [
    { label: 'Lojtarë gjithsej', value: stats ? String(stats.total) : '—' },
    { label: 'Lojtarë aktiv', value: stats ? String(stats.active) : '—' },
    {
      label: 'Lojtarët e lënduar',
      value: stats ? String(stats.injured + stats.rehabilitation) : '—',
    },
    { label: 'Lojtarët e pezulluar', value: stats ? String(stats.suspended) : '—' },
  ];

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
                  Lista e lojtarëve
                </Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {stats
                    ? `${teamName ?? 'Të gjithë lojtarët'} · ${total ?? rows.length} lojtarë`
                    : 'Të gjithë lojtarët'}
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
          {/* ── Summary squares ─────────────────────────────────── */}
          <View style={styles.summaryRow}>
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
                  <SummarySquare square={s} />
                </View>
              ))}
            </View>
          </View>

          <View style={styles.colPad}>
            {/* ── Filters ───────────────────────────────────────── */}
            <View style={styles.filterRow}>
              <FilterSelect
                label="Filtro sipas ekipit"
                options={teamOptions}
                value={teamFilter}
                onChange={onTeamChange}
                boxStyle={styles.filterBox}
                textStyle={styles.filterText}
              />
              <FilterSelect
                label="Filtro sipas pozicionit"
                options={POSITION_OPTIONS}
                value={positionFilter}
                onChange={onPositionChange}
                boxStyle={styles.filterBox}
                textStyle={styles.filterText}
              />
            </View>

            {rows.length > 0 && !loading && !loadError ? (
              <View style={styles.scrollHint} accessibilityElementsHidden importantForAccessibility="no">
                <MaterialCommunityIcons name="gesture-swipe-horizontal" size={I(14)} color={C.grayText} />
                <Text style={styles.scrollHintText}>Rrëshqit anash për më shumë kolona</Text>
              </View>
            ) : null}

            {/* ── Squad table ───────────────────────────────────── */}
            <View style={styles.card}>
              {/* The table is wider than the phone. States sit directly in the
                  card so they centre in the viewport; only the data grid
                  scrolls sideways. */}
              {loading || loadError || rows.length === 0 ? (
                <View style={styles.stateRow}>
                  {loading ? (
                    <>
                      <ActivityIndicator color={C.greenText} />
                      <Text style={styles.stateText}>Duke ngarkuar lojtarët…</Text>
                    </>
                  ) : loadError ? (
                    <>
                      <Text style={[styles.stateText, styles.stateErr]}>{loadError}</Text>
                      <Pressable
                        onPress={retry}
                        accessibilityRole="button"
                        accessibilityLabel={tr('Provo përsëri')}
                        style={({ pressed }) => [styles.stateRetry, pressed && styles.pressed]}
                      >
                        <Text style={styles.stateRetryText}>Provo përsëri</Text>
                      </Pressable>
                    </>
                  ) : (
                    <Text style={styles.stateText}>Nuk u gjet asnjë lojtar.</Text>
                  )}
                </View>
              ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                bounces={false}
                contentContainerStyle={[styles.tblInner, styles.tblFill]}
              >
                {/* One wrapper, so the header row and the rows below it stack
                    down the page instead of lining up across it. */}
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

                  {rows.map((p) => (
                    <View key={p.id} style={[styles.tr, styles.trBorder]}>
                      {COLS.map((c) => {
                        const isStatus = c.key === 'status';
                        return (
                          <Text
                            key={c.key}
                            style={[
                              styles.td,
                              c.key === 'name' ? styles.tdName : null,
                              isStatus ? [styles.tdStatus, { color: STATUS_TONE(C)[p.status] }] : null,
                              { width: c.width },
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.75}
                          >
                            {p[c.key]}
                          </Text>
                        );
                      })}

                      <View style={[styles.actions, { width: ACTION_W }]}>
                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: '/lojtari',
                              params: {
                                id: String(p.id),
                                name: p.name,
                                team: p.team,
                                nr: p.nr,
                                pos: p.pos,
                              },
                            })
                          }
                          accessibilityRole="button"
                          accessibilityLabel={tr(`Shiko ${p.name}`)}
                          hitSlop={10}
                          style={({ pressed }) => [styles.actView, pressed && styles.pressed]}
                        >
                          <Text style={styles.actViewText}>Shiko</Text>
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              </ScrollView>
              )}
            </View>

            {/* ── Vlerësimet e lojtarëve ────────────────────────── */}
            <Pressable
              onPress={() => router.push('/vleresimet-lojtareve')}
              accessibilityRole="button"
              accessibilityLabel={tr('Vlerësimet e lojtarëve')}
              style={({ pressed }) => [styles.ratings, pressed && styles.pressed]}
            >
              <Image source={IMG.ndeshjet} style={styles.rateImgLeft} resizeMode="contain" />
              <Image source={IMG.ndeshjet} style={styles.rateImgRight} resizeMode="contain" />

              <Text style={styles.rateTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                Vlerësimet e lojtarëve
              </Text>

              <View style={styles.rateBtnWrap}>
                <View style={styles.rateBtn}>
                  <Text style={styles.rateBtnText}>Vazhdo</Text>
                </View>
              </View>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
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

    /* ── Summary squares ─────────────────────────────────────── */
    summaryRow: {
      flexDirection: 'row',
      paddingHorizontal: 27,
      paddingTop: 8,
    },

    /* One shared glass pane for the whole row, with an orange rim. */
    statsCard: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'stretch',
      height: 92,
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
      top: 50,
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
      top: 10,
      bottom: 10,
      width: StyleSheet.hairlineWidth,
      backgroundColor: C.glassDividerFill,
    },

    /* Content rides above the frost and gloss overlays. */
    sqBody: {
      flex: 1,
      padding: 7,
    },

    sqLabel: {
      minHeight: 26,
      fontFamily: Fonts.bodyBold,
      fontSize: 10,
      lineHeight: 12.5,
      color: C.grayText,
    },

    sqValue: {
      fontFamily: Fonts.bodyBold,
      fontSize: 21,
      lineHeight: 25,
      letterSpacing: -0.5,
      color: C.textText,
      marginTop: 2,
    },

    /* ── Filters ─────────────────────────────────────────────── */
    filterRow: {
      flexDirection: 'row',
      gap: 7,
      marginTop: 14,
    },

    /* Hugs its own label rather than splitting the row evenly. */
    filterBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      height: 44,
      paddingHorizontal: 11,
      backgroundColor: C.blueSoftFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 10,
    },

    filterText: {
      fontFamily: Fonts.bodyBold,
      fontSize: 12.5,
      lineHeight: 16,
      color: C.textText,
    },

    /* ── Squad table ─────────────────────────────────────────── */
    /* Tells sighted users the grid continues sideways on narrow phones. */
    scrollHint: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: 12,
    },

    scrollHintText: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.grayText,
    },

    card: {
      marginTop: 14,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 5,
      overflow: 'hidden',
    },

    tblInner: {
      paddingHorizontal: 10,
    },

    /* Stretches the rows to the card's width, so the rules run the full width
       instead of stopping where the last column ends. */
    tblFill: {
      flexGrow: 1,
    },

    thRow: {
      paddingTop: 10,
      paddingBottom: 8,
      borderBottomWidth: 1,
      borderBottomColor: C.headLineBorder,
    },

    tr: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 44,
    },

    trBorder: {
      borderTopWidth: 1,
      borderTopColor: C.rowLineBorder,
    },

    /* Loading / empty / error occupy the table body so the card keeps its
       shape while the data resolves. */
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

    th: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11,
      lineHeight: 14,
      color: C.grayText,
    },

    td: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: C.textText,
    },

    tdName: {
      fontFamily: Fonts.bodySemiBold,
    },

    tdStatus: {
      fontFamily: Fonts.bodySemiBold,
    },

    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 8,
    },

    /* Transparent, outlined, and sitting on the row itself. */
    actView: {
      height: 32,
      paddingHorizontal: 12,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 6,
    },

    actViewText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11.5,
      color: C.textText,
    },

    /* ── Vlerësimet e lojtarëve ──────────────────────────────── */
    ratings: {
      marginTop: 16,
      height: 92,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: C.sandBorderBorder,
      backgroundColor: C.sandFill,
      overflow: 'hidden',
    },

    rateTitle: {
      position: 'absolute',
      top: 8,
      left: 0,
      right: 0,
      textAlign: 'center',
      fontFamily: Fonts.bodyBold,
      fontSize: 22,
      lineHeight: 26,
      color: C.textText,
      zIndex: 3,
    },

    /* Mirrored pair, both clear of the centred button. */
    rateImgLeft: {
      position: 'absolute',
      width: 104,
      height: 84,
      left: -10,
      bottom: -10,
      zIndex: 1,
    },

    rateImgRight: {
      position: 'absolute',
      width: 104,
      height: 84,
      right: -10,
      bottom: -10,
      zIndex: 1,
    },

    rateBtnWrap: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 9,
      alignItems: 'center',
      zIndex: 5,
    },

    rateBtn: {
      backgroundColor: C.sandBtnFill,
      borderRadius: 6,
      paddingHorizontal: 18,
      paddingVertical: 7,
    },

    rateBtnText: {
      fontFamily: Fonts.bodyBold,
      fontSize: 12.5,
      color: '#FFFFFF',
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
