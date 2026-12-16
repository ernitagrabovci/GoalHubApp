import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { BlurView } from 'expo-blur';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { activateSeason, createSeason, deleteSeason, getSeasons } from '@/lib/api/club';
import { listCompetitions } from '@/lib/api/competitions';
import { ApiError, loadErrorMessage } from '@/lib/api/errors';
import { listMatches } from '@/lib/api/matches';
import type { ApiCompetition, ApiMatch, ApiSeason } from '@/lib/api/types';
import { MONTHS_SHORT } from '@/lib/domain/date';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, type AppColorsOf } from '@/lib/app-theme';
import { TextInput } from '@/components/ui/translated-text-input';
import { useLanguage } from '@/lib/i18n';

/**
 * Sezoni — page opened from the club profile's "Sezoni" card. Same visual
 * language as the dashboards/competitions: #F7F9F8 canvas, light-blue cards,
 * compact grids. Shows a competition selector + "new season" control, the
 * current season card (info grid, statistics, win-rate bar) and the season
 * history card with per-season actions.
 */

const C_LIGHT = {
  page: '#F7F9F8',
  line: 'rgba(0,0,0,0.025)',
  card: '#F7F9F8',
  border: 'rgba(100,140,190,0.30)',
  headLine: 'rgba(30,40,35,0.10)',
  text: '#17251E',
  title: '#050505',
  gray: '#737373',
  label: '#666666',
  selectBorder: '#777777',
  mint: '#DCEEE8',
  mintBorder: '#7A9B91',
  blue: '#1749B8',
  green: '#059A55',
  barGreen: '#05A85A',
  barGray: '#A8A8A8',
  orange: '#B45309',
  red: '#B91C1C',
  fshiBorder: '#F05252',
  aktivBorder: '#28B889',
  white: '#FFFFFF',
};

const DIVIDER = 'rgba(30,40,35,0.10)';

/* Create-season modal palette (matches the reference popup) */
const MO_LIGHT = {
  card: '#F7FAFA',
  border: '#079B58',
  divider: '#39B887',
  warn: '#EBA748',
  inputBg: '#FAFCFC',
  fieldBorder: '#777777',
  label: '#666666',
  text: '#080808',
  cancel: '#B91C1C',
  create: '#14A51C',
  white: '#FFFFFF',
  selBorder: '#999999',
  selOn: '#079B58',
  err: '#B91C1C',
};

const COMP_TAG: Record<string, string> = {
  league: 'Ligë',
  cup: 'Kupë',
  friendly: 'Miqësore',
};

type Stat = { label: string; value: string; color: string };

/* 4-column info grid rows: label, value, label, value */
type InfoRow = [string, string, string, string];

type Hist = {
  id: number;
  season: string;
  range: string;
  comps: string[];
  closed: boolean;
  active: boolean;
};

/** `2025-07-01` → `01 Jul 2025` — the season history range format. */
function fmtDay(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/** `01/07/2025` → `2025-07-01`, or `null` when incomplete. */
function isoDay(value: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** A match belongs to the season when its kick-off falls inside the range. */
function inSeason(match: ApiMatch, season: ApiSeason | null): boolean {
  if (!season || !match.scheduled_at) return false;
  const day = match.scheduled_at.slice(0, 10);
  if (season.start_date && day < season.start_date.slice(0, 10)) return false;
  if (season.end_date && day > season.end_date.slice(0, 10)) return false;
  return true;
}

function seasonErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 0) return 'Nuk mund të lidhemi me serverin. Kontrollo lidhjen.';
    if (err.status === 422) return 'Të dhënat nuk janë të vlefshme. Kontrollo datat.';
    if (err.status === 403) return 'Nuk keni leje për këtë veprim.';
    if (err.status === 404) return 'Sezoni nuk u gjet.';
  }
  return 'Veprimi nuk mund të kryhet.';
}

export default function SezoniScreen() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  const router = useRouter();
  const { token, signOut } = useSession();

  const [seasons, setSeasons] = useState<ApiSeason[]>([]);
  const [competitions, setCompetitions] = useState<ApiCompetition[]>([]);
  const [matches, setMatches] = useState<ApiMatch[]>([]);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [compOpen, setCompOpen] = useState(false);
  const [pickedComp, setPickedComp] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [actionId, setActionId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const expired = useCallback(() => {
    signOut();
    router.replace('/login');
  }, [router, signOut]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    Promise.allSettled([
      getSeasons(token, controller.signal),
      listCompetitions(token, controller.signal),
      (async () => {
        const all: ApiMatch[] = [];
        for (let p = 1; ; p += 1) {
          const res = await listMatches(token, { page: p }, controller.signal);
          all.push(...res.data);
          if (!res.meta || p >= res.meta.last_page) break;
        }
        return all;
      })(),
    ]).then(([seasonRes, compRes, matchRes]) => {
      if (controller.signal.aborted) return;

      if (seasonRes.status === 'rejected') {
        if (seasonRes.reason instanceof ApiError && seasonRes.reason.status === 401) {
          expired();
          return;
        }
      } else {
        setSeasons(seasonRes.value.data);
      }

      if (compRes.status === 'fulfilled') setCompetitions(compRes.value.data);
      if (matchRes.status === 'fulfilled') setMatches(matchRes.value);

      const failed = [seasonRes, compRes, matchRes].find((r) => r.status === 'rejected');
      setLoadError(
        failed && failed.status === 'rejected'
          ? loadErrorMessage(failed.reason, 'Nuk mund të ngarkohet sezoni. Kontrollo lidhjen.')
          : null,
      );
      setLoading(false);
    });

    return () => controller.abort();
  }, [token, reload, expired]);

  /* Refetch from the error box; the effect cannot reset state synchronously. */
  const retry = () => {
    setLoading(true);
    setLoadError(null);
    setReload((value) => value + 1);
  };

  const active = seasons.find((s) => s.is_active) ?? seasons[0] ?? null;
  const compNames = competitions.map((c) => c.name);
  const currentComp = pickedComp ?? active?.competitions?.[0] ?? compNames[0] ?? null;

  const scoped = matches.filter(
    (m) => inSeason(m, active) && (!currentComp || m.competition === currentComp),
  );
  const played = scoped.filter((m) => m.goals_for !== null && m.goals_against !== null);
  const wins = played.filter((m) => (m.goals_for ?? 0) > (m.goals_against ?? 0)).length;
  const draws = played.filter((m) => m.goals_for === m.goals_against).length;
  const losses = played.length - wins - draws;
  const goalsFor = played.reduce((n, m) => n + (m.goals_for ?? 0), 0);
  const goalsAgainst = played.reduce((n, m) => n + (m.goals_against ?? 0), 0);
  const winRate = played.length ? Math.round((wins / played.length) * 100) : 0;

  const stats: Stat[] = [
    { label: 'Ndeshja', value: String(played.length), color: C.blueText },
    { label: 'Fitore', value: String(wins), color: C.greenText },
    { label: 'Barazime', value: String(draws), color: C.orangeText },
    { label: 'Humbje', value: String(losses), color: C.redText },
    { label: 'Gola', value: String(goalsFor), color: C.blueText },
  ];

  const history: Hist[] = seasons.map((s, i) => ({
    id: s.id ?? i,
    season: s.name,
    range: `${fmtDay(s.start_date)} — ${fmtDay(s.end_date)}`,
    comps: s.competitions ?? [],
    closed: !s.is_active,
    active: s.is_active,
  }));

  const handleCreateSeason = (d: SeasonDraft) => {
    if (!token || createBusy) return;
    setCreateBusy(true);
    setCreateError(null);

    createSeason(token, {
      name: d.name,
      start_date: d.start,
      end_date: d.end,
      competitions: d.comps,
    })
      .then(() => {
        setCreateBusy(false);
        setCreateOpen(false);
        setReload((r) => r + 1);
      })
      .catch((e) => {
        setCreateBusy(false);
        if (e instanceof ApiError && e.status === 401) {
          expired();
          return;
        }
        setCreateError(seasonErrorText(e));
      });
  };

  const runAction = (id: number, run: (t: string, i: number) => Promise<unknown>) => {
    if (!token || actionId !== null) return;
    setActionId(id);
    setActionError(null);

    run(token, id)
      .then(() => {
        setActionId(null);
        setReload((r) => r + 1);
      })
      .catch((e) => {
        setActionId(null);
        if (e instanceof ApiError && e.status === 401) {
          expired();
          return;
        }
        setActionError(seasonErrorText(e));
      });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.canvas}>
        {/* Very subtle circular background pattern in the empty space below */}
        <View pointerEvents="none" style={styles.deco}>
          <View style={styles.decoRingOuter} />
          <View style={styles.decoRingInner} />
          <View style={styles.decoFill} />
        </View>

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
                <Text style={styles.title}>Sezoni</Text>
                <Text style={styles.subtitle}>Menaxhimi i sezoneve sportive</Text>
              </View>
            </View>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          scrollEnabled={!createOpen}
          contentContainerStyle={styles.scroll}
        >
          <View style={styles.colPad}>
            {/* ── Competition control row ────────────────────────── */}
            <View style={styles.controlRow}>
              <Text style={styles.ctlLabel}>Kompeticion</Text>
              <Pressable
                onPress={() => setCompOpen((v) => !v)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.ctlSelect, pressed && styles.pressed]}
              >
                <Text style={styles.ctlSelectText} numberOfLines={1}>
                  {currentComp ?? '—'}
                </Text>
                <MaterialCommunityIcons name="chevron-down" size={I(13)} color={C.grayText} />
              </Pressable>
              <Pressable
                onPress={() => setCreateOpen(true)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.ctlNew, pressed && styles.pressed]}
              >
                <Text style={styles.ctlNewText} numberOfLines={1}>
                  + Hap nje sezon te re
                </Text>
              </Pressable>
            </View>

            {compOpen ? (
              <View style={styles.compOptBox}>
                {compNames.map((c) => {
                  const isCurrent = c === currentComp;
                  return (
                    <Pressable
                      key={c}
                      onPress={() => {
                        setPickedComp(c);
                        setCompOpen(false);
                      }}
                      style={[styles.compOpt, isCurrent && styles.compOptActive]}
                    >
                      <Text style={[styles.compOptText, isCurrent && styles.compOptTextActive]}>
                        {c}
                      </Text>
                    </Pressable>
                  );
                })}
                {compNames.length === 0 ? (
                  <Text style={styles.emptyText}>Nuk ka kompeticione.</Text>
                ) : null}
              </View>
            ) : null}

            {/* ── Current season card ────────────────────────────── */}
            <View style={[styles.card, styles.mainGap]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>{currentComp ?? '—'}</Text>
              </View>
              <View style={styles.cardBody}>
                {/* info grid */}
                <View style={styles.infoTable}>
                  {([
                    ['Sezoni', active?.name ?? '—', 'Kompeticion', currentComp ?? '—'],
                    [
                      'Filloi',
                      fmtDay(active?.start_date),
                      'Mbaron',
                      fmtDay(active?.end_date),
                    ],
                    [
                      'Ndeshje luajtur',
                      `${played.length} / ${scoped.length}`,
                      'Golat',
                      `${goalsFor} shënuar · ${goalsAgainst} pësuar`,
                    ],
                  ] as InfoRow[]).map(([l1, v1, l2, v2], idx) => (
                    <View key={idx} style={styles.iRow}>
                      <Text style={[styles.iLabel, styles.c1]} numberOfLines={1}>
                        {l1}
                      </Text>
                      <Text style={[styles.iValue, styles.c2]} numberOfLines={1}>
                        {v1}
                      </Text>
                      <Text style={[styles.iLabel, styles.c3]} numberOfLines={1}>
                        {l2}
                      </Text>
                      <Text style={[styles.iValue, styles.c4]} numberOfLines={1}>
                        {v2}
                      </Text>
                    </View>
                  ))}
                </View>

                {/* statistics */}
                <Text style={styles.statsTitle}>Statistikat e sezonit</Text>
                <View style={styles.statsRow}>
                  {stats.map((s) => (
                    <View key={s.label} style={styles.stat}>
                      <Text style={[styles.statValue, { color: s.color }]}>{s.value}</Text>
                      <Text style={styles.statLabel}>{s.label}</Text>
                    </View>
                  ))}
                </View>

                {/* win-rate / fitness bar */}
                <View style={styles.fitRow}>
                  <Text style={styles.fitLabel}>Shkalla e fitoreve</Text>
                  <Text style={styles.fitPct}>{`${winRate}%`}</Text>
                </View>
                <View style={styles.bar}>
                  <View style={[styles.barFill, { width: `${winRate}%` }]} />
                </View>
              </View>
            </View>

            {/* ── Season history card ────────────────────────────── */}
            <View style={[styles.card, styles.cardGap]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Historia e sezoneve</Text>
              </View>
              {history.map((h) => (
                <View key={h.id} style={styles.histItem}>
                  <View style={styles.histLeft}>
                    <Text style={[styles.histSeason, h.active && { color: C.greenText }]}>
                      {h.season}
                    </Text>
                    <Text style={styles.histRange}>{h.range}</Text>
                    <View style={styles.histComps}>
                      {h.comps.map((c) => (
                        <Text key={c} style={styles.histComp} numberOfLines={1}>
                          {c}
                        </Text>
                      ))}
                    </View>
                  </View>
                  <View style={styles.histRight}>
                    <View style={styles.statusBtn}>
                      <Text style={styles.statusText} numberOfLines={1}>
                        {h.closed ? 'I mbyllur' : 'I hapur'}
                      </Text>
                    </View>
                    <View style={styles.histActions}>
                      <Pressable
                        onPress={() => {
                          if (!h.active) runAction(h.id, activateSeason);
                        }}
                        disabled={h.active || actionId !== null}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.hBtn,
                          styles.aktivBtn,
                          h.active && styles.aktivBtnOn,
                          (h.active || actionId !== null) && styles.hBtnOff,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[styles.aktivText, h.active && styles.aktivTextOn]}
                          numberOfLines={1}
                        >
                          {h.active ? 'Aktive' : 'Aktivizo'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => runAction(h.id, deleteSeason)}
                        disabled={actionId !== null}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.hBtn,
                          styles.fshiBtn,
                          actionId !== null && styles.hBtnOff,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.fshiText} numberOfLines={1}>
                          Fshi
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ))}
              {loading ? (
                <View style={styles.stateRow}>
                  <ActivityIndicator color={C.greenText} />
                  <Text style={styles.stateText}>Duke ngarkuar sezonin…</Text>
                </View>
              ) : loadError ? (
                <View style={styles.stateRow}>
                  <Text style={styles.stateText}>{loadError}</Text>
                  <Pressable
                    onPress={retry}
                    accessibilityRole="button"
                    accessibilityLabel={tr('Provo përsëri')}
                    style={({ pressed }) => [styles.stateRetry, pressed && styles.pressed]}
                  >
                    <Text style={styles.stateRetryText}>Provo përsëri</Text>
                  </Pressable>
                </View>
              ) : history.length === 0 ? (
                <Text style={styles.emptyText}>Nuk ka sezone ende.</Text>
              ) : null}
              {actionError ? <Text style={styles.actionErr}>{actionError}</Text> : null}
            </View>
          </View>
        </ScrollView>

      </View>

      {/* Overlay sits on the SafeAreaView so the blur covers the whole screen —
          including the top (status bar) and bottom (home indicator) bands that
          otherwise stay white because they fall outside the canvas. */}
      {createOpen ? (
        <View style={styles.ovWrap}>
          <BlurView style={styles.ovFill} intensity={45} tint="dark" />
          <Pressable
            style={[styles.ovFill, styles.ovDim]}
            onPress={() => setCreateOpen(false)}
            accessibilityRole="button"
            accessibilityLabel={tr('Mbylle dritaren')}
          />
          <CreateSeasonModal
            comps={competitions}
            busy={createBusy}
            error={createError}
            onClose={() => {
              if (!createBusy) setCreateOpen(false);
            }}
            onCreate={handleCreateSeason}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

type SeasonDraft = { name: string; start: string; end: string; comps: string[] };

function CreateSeasonModal({
  comps: competitions,
  busy,
  error,
  onClose,
  onCreate,
}: {
  comps: ApiCompetition[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onCreate: (d: SeasonDraft) => void;
}) {
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  const [seasonName, setSeasonName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [showError, setShowError] = useState(false);
  const [anim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [anim]);

  const toggle = (name: string) =>
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    );

  const submit = () => {
    if (busy) return;
    const picked = competitions
      .filter((c) => selected.includes(c.name))
      .map((c) => c.name);
    const start = isoDay(startDate);
    const end = isoDay(endDate);
    if (!seasonName.trim() || !start || !end || picked.length === 0) {
      setShowError(true);
      return;
    }
    setShowError(false);
    onCreate({ name: seasonName.trim(), start, end, comps: picked });
  };

  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] });

  return (
    <Animated.View
      style={[styles.mCard, { opacity: anim, transform: [{ translateY }] }]}
      accessibilityViewIsModal
    >
      <View style={styles.mHeader}>
        <Text style={styles.mTitle}>Hap sezon të ri</Text>
      </View>
      <View style={styles.mDivider} />

      <View style={styles.mContent}>
        <View style={styles.mWarn}>
          <Text style={styles.mWarnText}>
            Sezoni aktual do të mbetet aktiv derisa ta mbyllni manualisht.
          </Text>
        </View>

        <Text style={styles.mFieldLabel}>Emri i sezonit</Text>
        <TextInput
          value={seasonName}
          onChangeText={setSeasonName}
          allowFontScaling={false}
          style={styles.mInput}
        />

        <View style={styles.mDateRow}>
          <View style={styles.mDateCol}>
            <Text style={styles.mDateLabel}>Data e fillimit</Text>
            <TextInput
              value={startDate}
              onChangeText={setStartDate}
              placeholder="DD/MM/YYYY"
              placeholderTextColor={MO.labelText}
              allowFontScaling={false}
              style={styles.mInput}
            />
          </View>
          <View style={styles.mDateCol}>
            <Text style={styles.mDateLabel}>Data e mbarimit</Text>
            <TextInput
              value={endDate}
              onChangeText={setEndDate}
              placeholder="DD/MM/YYYY"
              placeholderTextColor={MO.labelText}
              allowFontScaling={false}
              style={styles.mInput}
            />
          </View>
        </View>

        <View style={styles.mBox}>
          <Text style={styles.mBoxTitle}>Kompeticionet</Text>
          {competitions.map((opt) => {
            const on = selected.includes(opt.name);
            return (
              <Pressable
                key={opt.id}
                onPress={() => toggle(opt.name)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={({ pressed }) => [styles.mOpt, pressed && styles.pressed]}
              >
                <View style={[styles.mRadio, on && styles.mRadioOn]}>
                  {on ? <View style={styles.mRadioDot} /> : null}
                </View>
                <Text style={styles.mOptText} numberOfLines={1}>
                  {`${opt.name} (${COMP_TAG[opt.type] ?? opt.type})`}
                </Text>
              </Pressable>
            );
          })}
          {competitions.length === 0 ? (
            <Text style={styles.mErr}>Nuk ka kompeticione të regjistruara.</Text>
          ) : null}
        </View>

        {showError ? (
          <Text style={styles.mErr}>
            Plotëso të gjitha fushat dhe zgjidh të paktën një kompeticion.
          </Text>
        ) : null}
        {error ? <Text style={styles.mErr}>{error}</Text> : null}

        <View style={styles.mActions}>
          <Pressable
            onPress={onClose}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.mBtn,
              styles.mBtnCancel,
              busy && styles.mBtnOff,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.mBtnText}>Anulo</Text>
          </Pressable>
          <Pressable
            onPress={submit}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.mBtn,
              styles.mBtnCreate,
              busy && styles.mBtnOff,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.mBtnText}>{busy ? '…' : 'Krijo sezonin'}</Text>
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
}

const createStyles = (C: AppColorsOf<typeof C_LIGHT>, MO: AppColorsOf<typeof MO_LIGHT>) => StyleSheet.create(
  scaled({
    safe: {
      flex: 1,
    },

    canvas: {
      flex: 1,
    },

    deco: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: -120,
      height: 340,
      alignItems: 'center',
      justifyContent: 'flex-end',
      zIndex: 0,
    },

    decoRingOuter: {
      position: 'absolute',
      width: 340,
      height: 340,
      borderRadius: 170,
      borderWidth: 1,
      borderColor: 'rgba(21,148,71,0.05)',
      bottom: -120,
    },

    decoRingInner: {
      position: 'absolute',
      width: 220,
      height: 220,
      borderRadius: 110,
      borderWidth: 1,
      borderColor: 'rgba(34,87,122,0.06)',
      bottom: -70,
    },

    decoFill: {
      position: 'absolute',
      width: 130,
      height: 130,
      borderRadius: 65,
      backgroundColor: 'rgba(34,87,122,0.04)',
      bottom: -30,
      left: 30,
    },

    colPad: {
      alignSelf: 'center',
      width: '100%',
      paddingHorizontal: 27,
    },

    header: {
      backgroundColor: 'transparent',
      paddingTop: 16,
      paddingBottom: 14,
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
      paddingBottom: 220,
    },

    /* Competition control row */
    controlRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 14,
    },

    ctlLabel: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.textText,
      marginRight: 6,
    },

    ctlSelect: {
      width: 118,
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: C.selectBorderBorder,
      borderRadius: 10,
      paddingHorizontal: 10,
    },

    ctlSelectText: {
      flex: 1,
      fontFamily: Fonts.bodySemiBold,
      fontSize: 12.5,
      lineHeight: 16,
      color: C.textText,
    },

    ctlNew: {
      height: 44,
      marginLeft: 16,
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: C.mintFill,
      borderWidth: 1,
      borderColor: C.mintBorderBorder,
      borderRadius: 10,
      paddingHorizontal: 10,
    },

    ctlNewText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 12.5,
      lineHeight: 16,
      color: C.textText,
    },

    compOptBox: {
      marginTop: 4,
      marginBottom: 14,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: C.selectBorderBorder,
      borderRadius: 8,
      overflow: 'hidden',
    },

    compOpt: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 12,
    },

    compOptActive: {
      backgroundColor: 'rgba(5, 168, 90, 0.10)',
    },

    compOptText: {
      fontFamily: Fonts.body,
      fontSize: 13,
      lineHeight: 18,
      color: C.textText,
    },

    compOptTextActive: {
      fontFamily: Fonts.bodyBold,
      color: C.greenText,
    },

    /* Cards */
    card: {
      backgroundColor: C.cardFill,
      borderWidth: 2,
      borderColor: C.borderBorder,
      borderRadius: 8,
    },

    mainGap: {
      marginTop: 0,
    },

    cardGap: {
      marginTop: 14,
    },

    cardHead: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
      paddingTop: 11,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: C.headLineBorder,
      borderTopLeftRadius: 7,
      borderTopRightRadius: 7,
    },

    cardHeadText: {
      fontFamily: Fonts.bodyBold,
      fontSize: 13,
      color: C.textText,
      textAlign: 'center',
    },

    cardBody: {
      paddingHorizontal: 16,
      paddingVertical: 14,
    },

    /* Info grid (4 columns) */
    infoTable: {
      marginTop: 2,
    },

    iRow: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 20,
    },

    iLabel: {
      fontFamily: Fonts.body,
      fontSize: 10,
      color: C.labelText,
    },

    iValue: {
      fontFamily: Fonts.bodyBold,
      fontSize: 10,
      color: C.textText,
      textAlign: 'right',
    },

    c1: {
      width: 66,
    },

    c2: {
      width: 60,
    },

    c3: {
      width: 66,
      marginLeft: 14,
    },

    c4: {
      flex: 1,
    },

    /* Statistics */
    statsTitle: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 12,
      color: C.textText,
      marginTop: 18,
      marginBottom: 12,
    },

    statsRow: {
      flexDirection: 'row',
    },

    stat: {
      flex: 1,
      alignItems: 'center',
    },

    statValue: {
      fontFamily: Fonts.bodyBold,
      fontSize: 17,
      lineHeight: 21,
    },

    statLabel: {
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 15,
      color: C.grayText,
      marginTop: 2,
    },

    /* Win-rate bar */
    fitRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 20,
    },

    fitLabel: {
      fontFamily: Fonts.bodyMedium,
      fontSize: 11,
      color: C.textText,
    },

    fitPct: {
      fontFamily: Fonts.bodyBold,
      fontSize: 11,
      color: C.textText,
    },

    bar: {
      marginTop: 7,
      height: 6,
      borderRadius: 1,
      backgroundColor: C.barGrayFill,
      overflow: 'hidden',
    },

    barFill: {
      width: '40%',
      height: 6,
      borderRadius: 1,
      backgroundColor: C.barGreenFill,
    },

    /* History item */
    histItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: DIVIDER,
    },

    histLeft: {
      flex: 1,
      marginRight: 8,
    },

    histSeason: {
      fontFamily: Fonts.bodyBold,
      fontSize: 14,
      color: C.textText,
    },

    histRange: {
      fontFamily: Fonts.body,
      fontSize: 10,
      color: C.grayText,
      marginTop: 2,
    },

    histComps: {
      marginTop: 9,
    },

    histComp: {
      fontFamily: Fonts.body,
      fontSize: 10,
      color: C.grayText,
      lineHeight: 15,
    },

    histRight: {
      alignItems: 'flex-end',
    },

    statusBtn: {
      height: 30,
      minWidth: 78,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: C.selectBorderBorder,
      borderRadius: 2,
      paddingHorizontal: 10,
    },

    statusText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.textText,
    },

    histActions: {
      flexDirection: 'row',
      gap: 6,
      marginTop: 18,
    },

    hBtn: {
      height: 44,
      minWidth: 84,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 12,
    },

    hBtnOff: {
      opacity: 0.5,
    },

    aktivBtn: {
      borderColor: C.aktivBorderBorder,
      backgroundColor: 'transparent',
    },

    aktivBtnOn: {
      backgroundColor: 'rgba(40,184,137,0.14)',
    },

    aktivText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 12,
      lineHeight: 16,
      color: C.greenText,
    },

    aktivTextOn: {
      color: C.greenText,
    },

    fshiBtn: {
      borderColor: C.fshiBorderBorder,
      backgroundColor: 'transparent',
    },

    fshiText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 12,
      lineHeight: 16,
      color: C.redText,
    },

    emptyText: {
      fontFamily: Fonts.body,
      fontSize: 13,
      color: C.grayText,
      textAlign: 'center',
      paddingVertical: 18,
    },

    stateRow: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      minHeight: 96,
      paddingHorizontal: 16,
      paddingVertical: 20,
    },

    stateText: {
      fontFamily: Fonts.body,
      fontSize: 13,
      lineHeight: 18,
      color: C.grayText,
      textAlign: 'center',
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

    actionErr: {
      fontFamily: Fonts.body,
      fontSize: 11,
      color: C.redText,
      paddingHorizontal: 16,
      paddingBottom: 14,
    },

    pressed: {
      opacity: 0.5,
    },

    /* ── Create-season modal ─────────────────────────────────── */
    /* In-tree overlay so BlurView shares the page's native layer and can
       actually frost the content behind the card. Blur + dim are absolute
       siblings; only the card is in flow, so it lands dead-centre. */
    ovWrap: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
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
      backgroundColor: 'rgba(0,0,0,0.28)',
    },

    mCard: {
      width: '94%',
      maxWidth: 380,
      backgroundColor: MO.cardFill,
      borderWidth: 1,
      borderColor: MO.borderBorder,
      borderRadius: 6,
      overflow: 'hidden',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.15,
      shadowRadius: 20,
      elevation: 8,
    },

    mHeader: {
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
    },

    mTitle: {
      fontFamily: Fonts.bodyBold,
      fontSize: 20,
      lineHeight: 24,
      color: MO.textText,
    },

    mDivider: {
      height: 1,
      backgroundColor: MO.dividerFill,
    },

    mContent: {
      paddingHorizontal: 16,
      paddingTop: 4,
      paddingBottom: 16,
    },

    mWarn: {
      marginTop: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: MO.warnFill,
      borderRadius: 6,
      paddingVertical: 7,
      paddingHorizontal: 12,
    },

    mWarnText: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 15,
      color: MO.whiteText,
      textAlign: 'center',
    },

    mFieldLabel: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 15,
      color: MO.labelText,
      marginTop: 12,
      marginBottom: 4,
    },

    mInput: {
      height: 44,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.fieldBorderBorder,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 0,
      fontSize: 14,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    mDateRow: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 8,
    },

    mDateCol: {
      flex: 1,
    },

    mDateLabel: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 15,
      color: MO.labelText,
      marginBottom: 4,
    },

    mBox: {
      marginTop: 12,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: MO.fieldBorderBorder,
      borderRadius: 2,
      padding: 8,
    },

    mBoxTitle: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 15,
      color: MO.labelText,
      marginBottom: 4,
    },

    mOpt: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 40,
    },

    mRadio: {
      width: 13,
      height: 13,
      borderRadius: 6.5,
      borderWidth: 1,
      borderColor: MO.selBorderBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },

    mRadioOn: {
      borderColor: MO.selOnBorder,
    },

    mRadioDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: MO.selOnFill,
    },

    mOptText: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: MO.textText,
    },

    mErr: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 15,
      color: MO.errText,
      marginTop: 10,
      textAlign: 'right',
    },

    mActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10,
      marginTop: 14,
    },

    mBtn: {
      width: 96,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
    },

    mBtnCancel: {
      backgroundColor: MO.cancelFill,
    },

    mBtnCreate: {
      backgroundColor: MO.createFill,
    },

    mBtnOff: {
      opacity: 0.6,
    },

    mBtnText: {
      fontFamily: Fonts.bodyMedium,
      fontSize: 13,
      lineHeight: 18,
      color: MO.whiteText,
    },
  }),
);
