import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { ApiError } from '@/lib/api/errors';
import { listInjuries } from '@/lib/api/injuries';
import { myFinance, myPlayer, myStatistics } from '@/lib/api/players';
import { listMyTrainings } from '@/lib/api/trainings';
import type {
  ApiFinanceSummary,
  ApiInjury,
  ApiPlayer,
  ApiPlayerStatistics,
  ApiTraining,
} from '@/lib/api/types';
import { positionLabel } from '@/lib/player-position';
import { statusLabel } from '@/lib/player-status';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';

/**
 * Profili i lojtarit — opened from "Profile" on the bottom pill. The player's
 * own single page: the administrator's `player-profile` screen minus the
 * "Zgjidh lojtarin" picker, which only makes sense when browsing other people.
 * Identity + season numbers, finances, latest ratings, attendance, personal
 * details and the injury history. Keep the two files in step when either side
 * changes.
 */

const C_LIGHT = {
  white: '#FFFFFF',
  page: '#F7F9F8',
  line: 'rgba(0,0,0,0.025)',

  text: '#17251E',
  gray: '#52645A',
  hint: '#6E6E6E',
  hintSoft: '#E2E2E2',

  /* blue1 = the deeper blue of the dropdown button; blue2 = the pale blue of
     the cards/tables. Card heads sit on blue2, card bodies on blue1. */
  blue1: '#E3EEFB',
  blue2: '#F7F9F8',

  border: '#DCE5DF',
  rowLine: '#000000',
  headLine: '#000000',
  /* Black affordances (avatar glyph, star outline). */
  ink: '#000000',

  green: '#2E7D5B',
  greenSoft: '#DDF6E7',
  redDark: '#9E1B1B',
  red: '#B91C1C',
  redSoft: '#B91C1C',
  orange: '#B45309',
  blue: '#1749B8',
};

const IMG = {
  star: require('@/assets/dashboard/star.png'),
};


const MONTHS = [
  'janar',
  'shkurt',
  'mars',
  'prill',
  'maj',
  'qershor',
  'korrik',
  'gusht',
  'shtator',
  'tetor',
  'nëntor',
  'dhjetor',
];

/** `2026-08-25` → `25 gusht 2026`; empty/unparseable dates render as a dash. */
function formatContract(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

const INJURY_LABEL: Record<string, string> = {
  injured: 'i lënduar',
  rehabilitation: 'në rehabilitim',
  recovered: 'i shëruar',
};

/** `health_status` → the existing pill tones; anything unknown stays green. */
const STATUS_TONE = (C: AppColorsOf<typeof C_LIGHT>): Record<string, string> => ({
  active: C.green,
  injured: C.red,
  rehabilitation: C.orange,
  suspended: C.redDark,
});

export default function PlayerOwnProfileScreen() {
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { token, signOut } = useSession();

  const params = useLocalSearchParams<{ name?: string; team?: string; nr?: string; pos?: string }>();
  const [player, setPlayer] = useState<ApiPlayer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [trainings, setTrainings] = useState<ApiTraining[] | null>(null);
  const [stats, setStats] = useState<ApiPlayerStatistics | null>(null);
  const [finance, setFinance] = useState<ApiFinanceSummary | null>(null);
  const [injuries, setInjuries] = useState<ApiInjury[] | null>(null);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    myPlayer(token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setPlayer(res.data);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setError(
          err instanceof ApiError && err.status === 0
            ? 'Nuk mund të lidhemi me serverin. Kontrollo lidhjen.'
            : 'Nuk mund të ngarkohet profili.',
        );
      });

    return () => controller.abort();
  }, [token, router, signOut]);

  /* Lifetime match totals and the player's own fee status. */
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    myStatistics(token, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setStats(res);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
        }
      });

    myFinance(token, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setFinance(res);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
        }
      });

    return () => controller.abort();
  }, [token, router, signOut]);

  /* The player's own attendance, across every training of their team. */
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    (async () => {
      try {
        const all: ApiTraining[] = [];
        for (let p = 1; ; p += 1) {
          const res = await listMyTrainings(token, { page: p }, controller.signal);
          all.push(...res.data);
          if (!res.meta || p >= res.meta.last_page) break;
        }
        if (!controller.signal.aborted) setTrainings(all);
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
        }
      }
    })();

    return () => controller.abort();
  }, [token, router, signOut]);

  const playerId = player?.id ?? null;

  useEffect(() => {
    if (!token || !playerId) return;
    const controller = new AbortController();

    listInjuries(token, { player_id: playerId }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setInjuries(res.data);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
        }
      });

    return () => controller.abort();
  }, [token, playerId, router, signOut]);

  const name = player?.name ?? params.name ?? '—';
  const team = player?.team?.name ?? params.team ?? '—';
  const nr = player?.jersey_number != null ? String(player.jersey_number) : params.nr ?? '';
  const pos = player?.position ? positionLabel(player.position) : params.pos ?? '—';

  const present = trainings
    ? trainings.filter((t) => t.my_attendance === 'present').length
    : null;
  const absent = trainings
    ? trainings.filter((t) => t.my_attendance === 'absent').length
    : null;
  const unknown = trainings ? trainings.length - (present ?? 0) - (absent ?? 0) : null;
  const presentPct =
    trainings && trainings.length > 0
      ? Math.round(((present ?? 0) / trainings.length) * 100)
      : 0;

  const attendance = [
    { label: 'prezent', value: present == null ? '—' : String(present), dot: C.green },
    { label: 'mungesë', value: absent == null ? '—' : String(absent), dot: C.red },
    {
      label: 'pa status',
      value: unknown == null ? '—' : String(unknown),
      dot: C.hintSoft,
    },
  ];

  const num = (v: number | null | undefined) => (v == null ? '—' : String(v));
  const totals = stats?.statistics;

  const statsRows = [
    { label: 'Ndeshjet', value: num(totals?.matches), tone: C.text },
    { label: 'Golat', value: num(totals?.goals), tone: C.green },
    { label: 'Asiste', value: num(totals?.assists), tone: C.blue },
  ];

  const statsRows2 = [
    { label: 'K.verdha', value: num(totals?.yellow_cards), tone: C.orange },
    { label: 'K.kuq', value: num(totals?.red_cards), tone: C.red },
    { label: 'Minuta', value: num(totals?.minutes), tone: C.text },
  ];

  const money = [
    { key: 'unpaid', label: 'e papaguar', value: num(finance?.unpaid), tone: C.green },
    { key: 'overdue', label: 'skaduar', value: num(finance?.overdue), tone: C.redDark },
    { key: 'delayed', label: 'me vonesë', value: num(finance?.delayed), tone: C.orange },
    { key: 'critical', label: 'kritike', value: num(finance?.critical), tone: C.redSoft },
  ];

  const details = [
    { label: 'Mosha', value: player?.age != null ? `${player.age} vjeç` : '—' },
    { label: 'Kombësia', value: player?.nationality ?? '—' },
    { label: 'Email', value: player?.email ?? '—' },
    { label: 'Licensa FFK', value: player?.ffk_license ?? '—' },
    { label: 'Kontrata nga', value: player ? formatContract(player.contract_start) : '—' },
    { label: 'Kontrata deri', value: player ? formatContract(player.contract_end) : '—' },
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
                accessibilityLabel="Kthehu prapa"
                style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons name="chevron-left" size={I(24)} color={C.textText} />
              </Pressable>
              <View style={styles.headerText}>
                <Text style={styles.title} numberOfLines={1}>
                  {name}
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
            {/* The rows below fall back to the design's static values, so a
                failed load is named rather than passed off as real data. */}
            {error ? (
              <Text style={styles.loadError} numberOfLines={2}>
                {error}
              </Text>
            ) : null}

            {/* ── Identity + finances ───────────────────────────── */}
            <View style={styles.duo}>
              {/* Identity card */}
              <View style={[styles.duoCard, styles.card]}>
                <View style={styles.identityTop}>
                  <View style={styles.profileBox}>
                    {player?.avatar ? (
                      <Image
                        source={{ uri: player.avatar }}
                        style={styles.profileImg}
                        resizeMode="cover"
                      />
                    ) : (
                      <MaterialCommunityIcons name="account" size={I(34)} color={C.inkText} />
                    )}
                  </View>
                  <View style={styles.identityText}>
                    <Text style={styles.playerName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                      {name}
                    </Text>
                    <Text style={styles.playerSub} numberOfLines={1}>
                      {[nr ? `Nr.${nr}` : null, pos].filter(Boolean).join(' ')}
                    </Text>
                    <Text style={styles.playerTeam} numberOfLines={1}>
                      {team}
                    </Text>
                    <View
                      style={[
                        styles.activePill,
                        {
                          backgroundColor: player
                            ? STATUS_TONE(C)[player.health_status] ?? C.green
                            : C.green,
                        },
                      ]}
                    >
                      <Text style={styles.activePillText}>
                        {player ? statusLabel(player.health_status) : 'Aktiv'}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.blackRule} />

                <View style={styles.body}>
                  <View style={styles.statRow}>
                    {statsRows.map((s) => (
                      <View key={s.label} style={styles.statCol}>
                        <Text style={[styles.statValue, { color: s.tone }]}>{s.value}</Text>
                        <Text style={styles.statLabel} numberOfLines={1}>
                          {s.label}
                        </Text>
                      </View>
                    ))}
                  </View>

                  <View style={[styles.statRow, styles.statRowLast]}>
                    {statsRows2.map((s) => (
                      <View key={s.label} style={styles.statCol}>
                        <Text style={[styles.statValue, { color: s.tone }]}>{s.value}</Text>
                        <Text style={styles.statLabel} numberOfLines={1}>
                          {s.label}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>

              {/* Financial card */}
              <View style={[styles.duoCard, styles.card]}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  Gjendja financiare
                </Text>
                <View style={styles.thinRule} />

                <View style={styles.body}>
                  <View style={styles.moneyRow}>
                    {money.slice(0, 2).map((m) => (
                      <View key={m.key} style={styles.moneySq}>
                        <Text style={[styles.moneyValue, { color: m.tone }]}>{m.value}</Text>
                        <Text style={styles.moneyLabel} numberOfLines={1}>
                          {m.label}
                        </Text>
                      </View>
                    ))}
                  </View>

                  <View style={styles.moneyRow}>
                    {money.slice(2).map((m) => (
                      <View key={m.key} style={styles.moneySq}>
                        <Text style={[styles.moneyValue, { color: m.tone }]}>{m.value}</Text>
                        <Text style={styles.moneyLabel} numberOfLines={1}>
                          {m.label}
                        </Text>
                      </View>
                    ))}
                  </View>

                  <View style={styles.totalBox}>
                    <Text style={styles.totalLabel}>Totali i paguar</Text>
                    <Text style={styles.totalValue}>
                      {finance ? `€${finance.total_paid.toFixed(2)}` : '—'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* ── Vlerësimet e fundit ───────────────────────────── */}
            <View style={[styles.wideCard, styles.card]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Vlerësimet e fundit</Text>
              </View>
              <View style={[styles.bodyFlat, styles.empty]}>
                <View style={styles.starWrap}>
                  {/* Same artwork scaled up and tinted black, sitting behind the
                      star — gives a uniform outline that keeps the sharp tips. */}
                  <Image source={IMG.star} style={styles.starOutline} tintColor={C.inkText} />
                  <Image source={IMG.star} style={styles.starImg} resizeMode="contain" />
                </View>
                <Text style={styles.emptyText}>Nuk ka vlerësime akoma.</Text>
              </View>
            </View>

            {/* ── Prezenca + details ────────────────────────────── */}
            <View style={styles.duo}>
              {/* Attendance card */}
              <View style={[styles.duoCard, styles.card]}>
                <View style={styles.prezencaTop}>
                  <Text style={styles.cardTitle}>Prezenca</Text>
                  <Text style={styles.prezencaPct}>{`${presentPct}%`}</Text>
                </View>
                <View style={styles.grayRule} />

                <View style={styles.body}>
                  {attendance.map((a) => (
                    <View key={a.label} style={styles.attRow}>
                      <View style={styles.attLeft}>
                        <View style={[styles.dot, { backgroundColor: a.dot }]} />
                        <Text style={styles.attLabel} numberOfLines={1}>
                          {a.label}
                        </Text>
                      </View>
                      <Text style={styles.attValue}>{a.value}</Text>
                    </View>
                  ))}

                  <View style={styles.totalRow}>
                    <Text style={styles.totalRowLabel}>total stërvitje</Text>
                    <Text style={styles.totalRowValue}>
                      {trainings ? String(trainings.length) : '—'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Personal details card */}
              <View style={[styles.duoCard, styles.card]}>
                {details.map((d, i) => (
                  <View
                    key={d.label}
                    style={[styles.detRow, i < details.length - 1 && styles.detRowLine]}
                  >
                    <Text style={styles.detLabel} numberOfLines={1}>
                      {d.label}
                    </Text>
                    <Text style={styles.detValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                      {d.value}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            {/* ── Historiku i lëndimeve ─────────────────────────── */}
            <View style={[styles.wideCard, styles.card]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Historiku i lëndimeve</Text>
              </View>

              {injuries && injuries.length > 0 ? (
                injuries.map((inj, i) => (
                  <View
                    key={inj.id}
                    style={[styles.bodyFlat, styles.injuryRow, i > 0 && styles.injuryRowLine]}
                  >
                    <View style={styles.injuryText}>
                      <Text style={styles.injuryName} numberOfLines={1}>
                        {inj.injury_type}
                      </Text>
                      <Text style={styles.injurySub} numberOfLines={2}>
                        Lënduar: {formatContract(inj.injury_date)}
                        {inj.expected_return
                          ? ` - Kthimi i pritshëm: ${formatContract(inj.expected_return)}`
                          : ''}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.healedPill,
                        {
                          backgroundColor:
                            inj.status === 'recovered'
                              ? C.greenFill
                              : inj.status === 'rehabilitation'
                                ? C.orange
                                : C.red,
                        },
                      ]}
                    >
                      <Text style={styles.healedPillText}>
                        {INJURY_LABEL[inj.status] ?? inj.status}
                      </Text>
                    </View>
                  </View>
                ))
              ) : (
                <View style={[styles.bodyFlat, styles.empty]}>
                  <Text style={styles.emptyText}>
                    {injuries === null
                      ? 'Duke ngarkuar…'
                      : 'Nuk ka lëndime të regjistruara.'}
                  </Text>
                </View>
              )}
            </View>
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

    scroll: {
      paddingBottom: 24,
    },

    /* The load error, above the cards. */
    loadError: {
      marginTop: 10,
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 16,
      color: C.redDarkText,
    },

    /* ── Parallel card rows ──────────────────────────────────── */
    duo: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: 8,
      marginTop: 12,
    },

    /* Shared shell for the column cards and the full-width ones. */
    card: {
      backgroundColor: C.blue2Fill,
      borderWidth: 1,
      borderColor: C.borderBorder,
      borderRadius: 7,
      overflow: 'hidden',
    },

    /* Card body: pulled out to the card's edges so blue1 reads as a filled
       lower half rather than an inset panel. flexGrow lets it take up the
       slack when the parallel card in the row is taller, so blue1 always
       reaches the bottom edge. */
    body: {
      flex: 1,
      marginHorizontal: -10,
      marginBottom: -10,
      paddingHorizontal: 10,
      paddingTop: 8,
      paddingBottom: 8,
      backgroundColor: C.blue1Fill,
    },

    /* Same, for the full-width cards that have no inner padding. */
    bodyFlat: {
      backgroundColor: C.blue1Fill,
    },

    duoCard: {
      flex: 1,
      paddingHorizontal: 10,
      paddingTop: 10,
      paddingBottom: 10,
    },

    wideCard: {
      marginTop: 12,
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
      fontSize: 15,
      lineHeight: 19,
      color: C.textText,
    },

    cardTitle: {
      fontFamily: Fonts.bodyBold,
      fontSize: 12.5,
      lineHeight: 16,
      color: C.textText,
    },

    /* The rules close the blue2 head and run edge to edge so each card reads
       as one long line splitting head from body; the body's paddingTop
       supplies the space underneath. */
    thinRule: {
      height: 1,
      marginHorizontal: -10,
      backgroundColor: C.textFill,
      marginTop: 6,
    },

    blackRule: {
      height: 1,
      marginHorizontal: -10,
      backgroundColor: C.textFill,
      marginTop: 8,
    },

    grayRule: {
      height: 1,
      marginHorizontal: -10,
      backgroundColor: C.hintSoftFill,
      marginTop: 6,
    },

    /* ── Identity card ───────────────────────────────────────── */
    identityTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },

    profileBox: {
      width: 64,
      height: 64,
      borderRadius: 8,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: C.borderBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },

    profileImg: {
      width: 62,
      height: 62,
      borderRadius: 7,
    },

    identityText: {
      flex: 1,
    },

    playerName: {
      fontFamily: Fonts.bodyBold,
      fontSize: 13,
      lineHeight: 16,
      color: C.textText,
    },

    playerSub: {
      fontFamily: Fonts.body,
      fontSize: 10,
      lineHeight: 13,
      color: C.hintText,
      marginTop: 1,
    },

    playerTeam: {
      fontFamily: Fonts.body,
      fontSize: 10.5,
      lineHeight: 13,
      color: C.hintText,
      marginTop: 5,
    },

    activePill: {
      alignSelf: 'flex-start',
      marginTop: 4,
      paddingHorizontal: 9,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: C.greenFill,
    },

    activePillText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 9.5,
      lineHeight: 12,
      color: '#FFFFFF',
    },

    statRow: {
      flexDirection: 'row',
      marginBottom: 6,
    },

    statRowLast: {
      marginBottom: 0,
    },

    statCol: {
      flex: 1,
      alignItems: 'center',
    },

    statValue: {
      fontFamily: Fonts.bodyBold,
      fontSize: 18,
      lineHeight: 22,
    },

    statLabel: {
      fontFamily: Fonts.body,
      fontSize: 9,
      lineHeight: 12,
      color: C.hintText,
      marginTop: 1,
    },

    /* ── Financial card ──────────────────────────────────────── */
    moneyRow: {
      flexDirection: 'row',
      gap: 6,
      marginBottom: 6,
    },

    moneySq: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 6,
      borderWidth: 1,
      borderColor: C.borderBorder,
      borderRadius: 5,
    },

    moneyValue: {
      fontFamily: Fonts.bodyBold,
      fontSize: 17,
      lineHeight: 21,
    },

    moneyLabel: {
      fontFamily: Fonts.body,
      fontSize: 8.5,
      lineHeight: 11,
      color: C.hintText,
      marginTop: 1,
    },

    totalBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: 46,
      paddingHorizontal: 8,
      borderWidth: 1,
      borderColor: C.borderBorder,
      borderRadius: 5,
    },

    totalLabel: {
      fontFamily: Fonts.body,
      fontSize: 9.5,
      color: C.hintText,
    },

    totalValue: {
      fontFamily: Fonts.bodyBold,
      fontSize: 11.5,
      color: C.greenText,
    },

    /* ── Empty state ─────────────────────────────────────────── */
    empty: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 22,
    },

    starWrap: {
      width: 64,
      height: 64,
      alignItems: 'center',
      justifyContent: 'center',
    },

    starOutline: {
      position: 'absolute',
      width: 64,
      height: 64,
    },

    starImg: {
      width: 58,
      height: 58,
    },

    emptyText: {
      marginTop: 10,
      fontFamily: Fonts.body,
      fontSize: 12,
      color: C.hintText,
    },

    /* ── Prezenca ────────────────────────────────────────────── */
    prezencaTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },

    prezencaPct: {
      fontFamily: Fonts.bodyBold,
      fontSize: 13,
      color: C.redText,
    },

    attRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 5,
    },

    attLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flex: 1,
    },

    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },

    attLabel: {
      fontFamily: Fonts.body,
      fontSize: 10.5,
      color: C.hintText,
    },

    attValue: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 10.5,
      color: C.textText,
    },

    totalRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: 40,
      marginTop: 12,
      paddingHorizontal: 8,
      borderWidth: 1,
      borderColor: C.borderBorder,
      borderRadius: 4,
      backgroundColor: C.blue2Fill,
    },

    totalRowLabel: {
      fontFamily: Fonts.body,
      fontSize: 9.5,
      color: C.hintText,
    },

    totalRowValue: {
      fontFamily: Fonts.bodyBold,
      fontSize: 11.5,
      color: C.textText,
    },

    /* ── Details ─────────────────────────────────────────────── */
    detRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 6,
      gap: 6,
    },

    detRowLine: {
      borderBottomWidth: 1,
      borderBottomColor: C.rowLineBorder,
    },

    detLabel: {
      fontFamily: Fonts.body,
      fontSize: 10,
      color: C.hintText,
    },

    detValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontFamily: Fonts.bodyBold,
      fontSize: 10,
      color: C.textText,
    },

    /* ── Injury history ──────────────────────────────────────── */
    injuryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 12,
    },

    injuryRowLine: {
      borderTopWidth: 1,
      borderTopColor: 'rgba(23,37,30,0.08)',
    },

    injuryText: {
      flex: 1,
    },

    injuryName: {
      fontFamily: Fonts.bodyBold,
      fontSize: 13,
      lineHeight: 16,
      color: C.textText,
    },

    injurySub: {
      fontFamily: Fonts.body,
      fontSize: 10,
      lineHeight: 13,
      color: C.hintText,
      marginTop: 2,
    },

    healedPill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: C.greenFill,
    },

    healedPillText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 10,
      lineHeight: 13,
      color: '#FFFFFF',
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
