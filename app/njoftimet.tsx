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
import { ApiError, loadErrorMessage } from '@/lib/api/errors';
import {
  badges,
  listNotifications,
  markNotificationsRead,
  sendNotification,
  type BroadcastInput,
  type BroadcastRole,
} from '@/lib/api/notifications';
import { listTeams } from '@/lib/api/teams';
import type { ApiNotification, ApiTeam, Paginated } from '@/lib/api/types';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, type AppColorsOf } from '@/lib/app-theme';
import { useGlass } from '@/lib/glass';
import { TextInput } from '@/components/ui/translated-text-input';
import { appAlert } from '@/lib/app-alert';
import { useLanguage } from '@/lib/i18n';

/**
 * The admin's system notifications — opened from the bell in the home header.
 */

const C_LIGHT = {
  glassBase: 'rgba(255,255,255,0.12)',
  glassEdge: 'rgba(255,255,255,0.95)',
  glassDivider: 'rgba(16,51,38,0.18)',
  page: '#F7F9F8',
  line: 'rgba(0,0,0,0.025)',

  text: '#17251E',
  gray: '#52645A',
  hint: '#6E6E6E',

  /* Cards are two-tone: a lighter title strip over a deeper body. */
  cardBg: '#E3EEFB',
  headBg: '#F7F9F8',
  frame: '#DCE5DF',
  headLine: 'rgba(30,40,35,0.10)',
  /* The row table sits on the palest card, where the faint rule above washes
     out — its rules go darker instead. */
  tableLine: 'rgba(0,0,0,0.35)',

  blue: '#2F80ED',
  blueSoft: '#E3EEFB',
  blueBtn: '#86BCFD',
  green: '#2E7D5B',
  red: '#B91C1C',
};

/** Popup palette — the same white card and green rim the other dialogs use. */
const MO_LIGHT = {
  border: '#B5DCC6',
  divider: '#D9EEE2',
  title: '#080808',
  text: '#17251E',
  sub: '#666666',
  inputBorder: '#777777',
  inputBg: '#FAFCFC',
  cancel: '#B91C1C',
  create: '#2E7D5B',
  white: '#FFFFFF',
};

const FILTER_ROLES: { label: string; value: BroadcastRole }[] = [
  { label: 'Lojtarë', value: 'player' },
  { label: 'Trajner', value: 'trainer' },
  { label: 'Prindër', value: 'parent' },
];

type Target = 'all' | 'filter';

/**
 * The squares sit on a near-white page, so a white frost on its own reads as
 * nothing. Shading the pane instead — a very light grey at the top edge
 * sweeping down to white — is what gives the surface its glassy shape.
 */
/* Every square reads label / number / unit, so the count stays the loud part. */

/** Who a notice came from — the backend `source` field. */
const SOURCE_LABEL: Record<string, string> = {
  admin: 'Admin',
  trainer: 'Trajneri',
  platform: 'Platformë',
};

function sourceLabel(source: string | null): string {
  return source ? (SOURCE_LABEL[source] ?? source) : 'Sistemi';
}

/** `2026-09-17T10:00:00+00:00` → `17/09/2026`. */
function shortDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

/** Compact Albanian "time ago" for the latest-notice row. */
function relativeTime(iso: string | null): string {
  if (!iso) return '—';
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return '—';
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 1) return 'Tani';
  if (minutes < 60) return `${minutes} min më parë`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} orë më parë`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Dje';
  if (days < 7) return `${days} ditë më parë`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks} javë më parë`;
  return `${Math.floor(days / 30)} muaj më parë`;
}

function inToday(iso: string | null): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  const n = new Date();
  return (
    d.getFullYear() === n.getFullYear() &&
    d.getMonth() === n.getMonth() &&
    d.getDate() === n.getDate()
  );
}

function inThisMonth(iso: string | null): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth();
}

export default function NotificationsScreen() {
  const { tr } = useLanguage();
  const glass = useGlass();
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  const router = useRouter();
  const { token, signOut } = useSession();

  const [list, setList] = useState<Paginated<ApiNotification> | null>(null);
  const [unread, setUnread] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [markingRead, setMarkingRead] = useState(false);
  const [teams, setTeams] = useState<ApiTeam[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  /* The filter's choices come from the club's teams, not a fixed list. */
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    listTeams(token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setTeams(res.data);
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

  // The unread badge is exact; the list itself is paginated.
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    badges(token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setUnread(res.notifications);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
        }
      });

    return () => controller.abort();
  }, [token, router, signOut, reloadKey]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    listNotifications(token, { page }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setList(res);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setError(loadErrorMessage(err, 'Nuk mund të ngarkohen njoftimet. Kontrollo lidhjen.'));
      });

    return () => controller.abort();
  }, [token, page, router, signOut, reloadKey]);

  /* Refetch from the error box; the effect cannot reset state synchronously. */
  const retry = () => {
    setList(null);
    setError(null);
    setReloadKey((value) => value + 1);
  };

  const items = list?.data ?? [];
  const latest = items[0] ?? null;

  const summary = [
    {
      label: 'Njoftime të palexuara',
      value: unread == null ? '—' : String(unread),
      hint: 'Nga sistemi',
      tone: C.red,
    },
    {
      label: 'Njoftime të marra sot',
      value: list ? String(items.filter((n) => inToday(n.created_at)).length) : '—',
      hint: 'njoftime',
      tone: C.green,
    },
    {
      label: 'Njoftimet e marra këtë muaj',
      value: list ? String(items.filter((n) => inThisMonth(n.created_at)).length) : '—',
      hint: 'njoftime',
      tone: C.text,
    },
  ];

  const lastPage = list?.meta.last_page ?? 0;
  const pages = Array.from({ length: lastPage }, (_, i) => i + 1);

  // Marking read is global: the backend clears every unread notice at once, so
  // the counter drops to zero and the loaded page is flipped locally to match.
  const markAllRead = () => {
    if (!token || markingRead || !unread) return;
    setMarkingRead(true);

    markNotificationsRead(token)
      .then(() => {
        setUnread(0);
        setList((cur) =>
          cur
            ? { ...cur, data: cur.data.map((n) => (n.is_read ? n : { ...n, is_read: true })) }
            : cur,
        );
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) {
          signOut();
          router.replace('/login');
        }
      })
      .finally(() => setMarkingRead(false));
  };

  /* The composer closes only once the club-wide notice has been delivered. */
  const sendBroadcast = async (input: BroadcastInput) => {
    if (!token) throw new ApiError('Sesioni ka skaduar.', 401);

    try {
      const res = await sendNotification(token, input);
      setComposing(false);
      setReloadKey((k) => k + 1);
      appAlert('Njoftimi u dërgua', res.message);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        signOut();
        router.replace('/login');
      }
      throw err;
    }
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
                  Njoftimet
                </Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  Njoftimet e sistemit për klubin tënd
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
          {/* ── Headline counts ─────────────────────────────────── */}
          {/* Only three, so they share the row instead of scrolling. */}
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
                  <View style={styles.sqBody}>
                    <Text
                      style={styles.sqLabel}
                      numberOfLines={2}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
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
                    {s.hint ? (
                      <Text style={[styles.sqHint, { color: s.tone }]} numberOfLines={2}>
                        {s.hint}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.colPad}>
            {/* ── New notification ──────────────────────────────── */}
            <View style={styles.actions}>
              <Pressable
                onPress={() => setComposing(true)}
                accessibilityRole="button"
                accessibilityLabel={tr('Njoftim i ri')}
                style={({ pressed }) => [styles.controlBtn, pressed && styles.pressed]}
              >
                <View style={styles.plusCircle}>
                  <MaterialCommunityIcons name="plus" size={I(15)} color="#FFFFFF" />
                </View>
                <Text style={styles.controlText}>Njoftim i ri</Text>
              </Pressable>

              <Pressable
                onPress={markAllRead}
                disabled={!unread || markingRead}
                accessibilityRole="button"
                accessibilityLabel={tr('Shëno të lexuara')}
                style={({ pressed }) => [
                  styles.controlBtn,
                  (!unread || markingRead) && styles.controlOff,
                  pressed && styles.pressed,
                ]}
              >
                <MaterialCommunityIcons name="check-all" size={I(15)} color={C.frameText} />
                <Text style={styles.controlText} numberOfLines={1}>
                  {markingRead ? '…' : 'Shëno të lexuara'}
                </Text>
              </Pressable>
            </View>

            {/* ── Latest system notice ──────────────────────────── */}
            <View style={styles.card}>
              <View style={styles.head}>
                <Text
                  style={styles.headText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  Njoftime nga sistemi
                </Text>
              </View>
              <View style={styles.headLine} />

              {latest ? (
                <View style={styles.nRow}>
                  {/* Unread marker */}
                  {!latest.is_read ? <View style={styles.nDot} /> : null}
                  <View style={styles.nBody}>
                    <Text
                      style={styles.nTitle}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {latest.title}
                    </Text>
                    <Text style={styles.nMeta} numberOfLines={1}>
                      <Text style={styles.nMetaBlue}>{sourceLabel(latest.source)}</Text>
                      {latest.body ? ` · ${latest.body}` : ''}
                    </Text>
                  </View>
                  <Text style={styles.nTime} numberOfLines={1}>
                    {relativeTime(latest.created_at)}
                  </Text>
                </View>
              ) : (
                <View style={styles.nRow}>
                  <View style={styles.nBody}>
                    {error ? (
                      <>
                        <Text style={styles.nMeta}>{error}</Text>
                        <Pressable
                          onPress={retry}
                          accessibilityRole="button"
                          accessibilityLabel={tr('Provo përsëri')}
                          style={({ pressed }) => [styles.stateRetry, pressed && styles.pressed]}
                        >
                          <Text style={styles.stateRetryText}>Provo përsëri</Text>
                        </Pressable>
                      </>
                    ) : list ? (
                      <Text style={styles.nMeta}>Nuk ka njoftime.</Text>
                    ) : (
                      <View style={styles.stateInline}>
                        <ActivityIndicator color={C.blueText} />
                        <Text style={styles.nMeta}>Duke ngarkuar njoftimet…</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}
            </View>

            {/* ── Sent log ──────────────────────────────────────── */}
            <View style={[styles.card, styles.lightCard]}>
              <View style={styles.head}>
                <Text
                  style={styles.headText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  Njoftimet e marra
                </Text>
              </View>
              <View style={styles.headLineTable} />

              {/* Columns divide the card width, so every row rule runs edge to edge. */}
              <View style={styles.tblInner}>
                <View style={styles.tr}>
                  <Text style={[styles.th, styles.thLeft, styles.cTitle]}>Titulli</Text>
                  <Text style={[styles.th, styles.thLeft, styles.cRecipient]}>Burimi</Text>
                  <Text style={[styles.th, styles.cDate]}>Data</Text>
                </View>

                {error ? (
                  <View style={[styles.tr, styles.stateTableRow]}>
                    <Text style={styles.td}>{error}</Text>
                    <Pressable
                      onPress={retry}
                      accessibilityRole="button"
                      accessibilityLabel={tr('Provo përsëri')}
                      style={({ pressed }) => [styles.stateRetry, pressed && styles.pressed]}
                    >
                      <Text style={styles.stateRetryText}>Provo përsëri</Text>
                    </Pressable>
                  </View>
                ) : items.length === 0 && !list ? (
                  <View style={[styles.tr, styles.stateTableRow]}>
                    <ActivityIndicator color={C.blueText} />
                    <Text style={styles.td}>Duke ngarkuar njoftimet…</Text>
                  </View>
                ) : items.length === 0 ? (
                  <View style={styles.tr}>
                    <Text style={[styles.td, styles.thLeft]} numberOfLines={1}>
                      Nuk ka njoftime.
                    </Text>
                  </View>
                ) : (
                  items.map((n) => (
                    <View key={n.id} style={[styles.tr, styles.trBorder]}>
                      <Text
                        style={[styles.tdName, styles.thLeft, styles.cTitle]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.7}
                      >
                        {n.title}
                      </Text>
                      <Text
                        style={[styles.tdHint, styles.thLeft, styles.cRecipient]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.7}
                      >
                        {sourceLabel(n.source)}
                      </Text>
                      <Text style={[styles.td, styles.cDate]} numberOfLines={1}>
                        {shortDate(n.created_at)}
                      </Text>
                    </View>
                  ))
                )}
              </View>
            </View>

            {/* ── Pager ─────────────────────────────────────────── */}
            {lastPage > 1 ? (
              <View style={styles.pager}>
                <Pressable
                  onPress={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Faqja e mëparshme')}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.pagerArrow,
                    page <= 1 && styles.pagerOff,
                    pressed && styles.pressed,
                  ]}
                >
                  <MaterialCommunityIcons name="chevron-left" size={I(22)} color={C.textText} />
                </Pressable>

                {pages.map((p) => (
                  <Pressable
                    key={p}
                    onPress={() => setPage(p)}
                    accessibilityRole="button"
                    accessibilityLabel={tr(`Faqja ${p}`)}
                    style={({ pressed }) => [
                      styles.pageSq,
                      p === page && styles.pageSqOn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.pageSqText}>{p}</Text>
                  </Pressable>
                ))}

                <Pressable
                  onPress={() => setPage((p) => Math.min(lastPage, p + 1))}
                  disabled={page >= lastPage}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Faqja tjetër')}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.pagerArrow,
                    page >= lastPage && styles.pagerOff,
                    pressed && styles.pressed,
                  ]}
                >
                  <MaterialCommunityIcons name="chevron-right" size={I(22)} color={C.textText} />
                </Pressable>
              </View>
            ) : null}
          </View>
        </ScrollView>
      </View>

      {/* Overlay on the SafeAreaView so the blur covers the whole screen */}
      {composing ? (
        <View style={styles.ovWrap}>
          <BlurView style={styles.ovFill} intensity={45} tint="dark" />
          <Pressable
            style={[styles.ovFill, styles.ovDim]}
            onPress={() => setComposing(false)}
            accessibilityRole="button"
            accessibilityLabel={tr('Mbylle dritaren')}
          />
          <NewNotificationModal
            teams={teams}
            onClose={() => setComposing(false)}
            onSend={sendBroadcast}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/* ------------------------------------------------------------------ */
/* "Njoftim i ri" popup                                                */
/* ------------------------------------------------------------------ */

/** The ring stays black throughout; only the fill turns green once picked. */
function Radio({ on }: { on: boolean }) {
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  return <View style={[styles.radio, on && styles.radioOn]} />;
}

/**
 * Two ways in, nested: "Të gjithë klubin" is the whole audience in one tap,
 * while "Filtro" opens the team and role pickers underneath it.
 */
function NewNotificationModal({
  teams,
  onClose,
  onSend,
}: {
  teams: ApiTeam[];
  onClose: () => void;
  /** Resolves with the delivery summary, or throws an `ApiError`. */
  onSend: (input: BroadcastInput) => Promise<void>;
}) {
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 24, 360);
  const maxBody = Math.max(260, height - 167);

  const [target, setTarget] = useState<Target>('all');
  const [teamIds, setTeamIds] = useState<number[]>([]);
  /** Roles stack — one team can go out to parents *and* trainers *and* players. */
  const [roles, setRoles] = useState<BroadcastRole[]>([]);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function toggle<T>(list: T[], set: (v: T[]) => void, value: T) {
    set(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  const submit = async () => {
    if (sending) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Shkruani një titull për njoftimin.');
      return;
    }

    if (target === 'filter' && teamIds.length === 0) {
      setFormError('Zgjidhni të paktën një ekip.');
      return;
    }

    if (target === 'filter' && roles.length === 0) {
      setFormError('Zgjidhni të paktën një rol.');
      return;
    }

    setSending(true);
    setFormError(null);

    try {
      await onSend({
        title: trimmedTitle,
        body: message.trim() || null,
        target_type: target === 'all' ? 'all' : 'filtered',
        ...(target === 'filter' ? { team_ids: teamIds, roles } : {}),
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        setFormError('Nuk mund të lidhemi me serverin. Kontrollo lidhjen.');
      } else if (err instanceof ApiError) {
        setFormError(err.message || 'Njoftimi nuk mund të dërgohet.');
      } else {
        setFormError('Njoftimi nuk mund të dërgohet.');
      }
      setSending(false);
    }
  };

  return (
    <View style={[styles.nmCard, { width: cardW }]}>
      <View style={styles.nmHeader}>
        <Text style={styles.nmTitle}>Njoftimi i ri</Text>
        <Text style={styles.nmSubtitle}>Zgjidh destinatoret dhe shkruaj mesazhin</Text>
      </View>
      <View style={styles.nmDivider} />

      <ScrollView
        style={{ maxHeight: maxBody }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.nmContent}
      >
        <Text style={styles.nmLabel}>Hapi 1 - Destinatarët *</Text>

        <Pressable
          onPress={() => setTarget('all')}
          accessibilityRole="radio"
          accessibilityState={{ selected: target === 'all' }}
          style={({ pressed }) => [
            styles.optBox,
            target === 'all' && styles.optBoxOn,
            pressed && styles.pressed,
          ]}
        >
          <Radio on={target === 'all'} />
          <View style={styles.optText}>
            <Text style={styles.optTitle}>Të gjithë klubin</Text>
            <Text style={styles.optSub}>Lojtarë, trajnerë, prindër</Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => setTarget('filter')}
          accessibilityRole="radio"
          accessibilityState={{ selected: target === 'filter' }}
          style={({ pressed }) => [
            styles.optBox,
            styles.optGap,
            target === 'filter' && styles.optBoxOn,
            pressed && styles.pressed,
          ]}
        >
          <Radio on={target === 'filter'} />
          <View style={styles.optText}>
            <Text style={styles.optTitle}>Filtro sipas ekipit dhe rolit</Text>
            <Text style={styles.optSub}>Zgjidh ekip(et) + cili rol dërgon</Text>
          </View>
        </Pressable>

        {/* Only the filtered path needs a team and a role. */}
        {target === 'filter' ? (
          <View style={styles.stepBox}>
            <Text style={styles.stepHead}>Hapi 2 - Zgjedh ekip(et)</Text>
            {teams.map((t) => (
              <Pressable
                key={t.id}
                onPress={() => toggle(teamIds, setTeamIds, t.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: teamIds.includes(t.id) }}
                style={({ pressed }) => [styles.teamRow, pressed && styles.pressed]}
              >
                <Radio on={teamIds.includes(t.id)} />
                <Text style={styles.teamText}>{t.name}</Text>
              </Pressable>
            ))}

            {/* Roles run across the row, since the teams stack down it. */}
            <Text style={[styles.stepHead, styles.stepGap]}>Hapi 3 - Zgjedh rolin</Text>
            <View style={styles.roleRow}>
              {FILTER_ROLES.map((r) => (
                <Pressable
                  key={r.value}
                  onPress={() => toggle(roles, setRoles, r.value)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: roles.includes(r.value) }}
                  style={({ pressed }) => [styles.roleChip, pressed && styles.pressed]}
                >
                  <Radio on={roles.includes(r.value)} />
                  <Text style={styles.roleText}>{r.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <Text style={[styles.nmLabel, styles.nmGap]}>Titulli</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          allowFontScaling={false}
          style={styles.nmInput}
        />

        <Text style={[styles.nmLabel, styles.nmGap]}>Mesazhi</Text>
        <TextInput
          value={message}
          onChangeText={setMessage}
          multiline
          allowFontScaling={false}
          style={styles.nmTextarea}
          textAlignVertical="top"
        />

        {formError ? (
          <Text style={styles.nmError} numberOfLines={3}>
            {formError}
          </Text>
        ) : null}

        <View style={styles.nmActions}>
          <Pressable
            onPress={onClose}
            disabled={sending}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.nmBtn,
              styles.nmBtnCancel,
              sending && styles.nmBtnOff,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.nmBtnText}>Anulo</Text>
          </Pressable>
          <Pressable
            onPress={submit}
            disabled={sending}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.nmBtn,
              styles.nmBtnSave,
              sending && styles.nmBtnOff,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.nmBtnText}>{sending ? '…' : 'Krijo'}</Text>
          </Pressable>
        </View>
      </ScrollView>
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

    /* ── Headline counts ─────────────────────────────────────── */
    summaryRow: {
      flexDirection: 'row',
      paddingLeft: 27,
      paddingRight: 27,
      paddingTop: 8,
    },

    /* One shared glass pane for the whole row, with an orange rim. */
    statsCard: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'stretch',
      height: 122,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: '#B45309',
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
      top: 67,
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
      padding: 11,
    },

    /* Fixed two-line block so all three values sit on the same line. */
    sqLabel: {
      minHeight: 30,
      fontFamily: Fonts.bodyBold,
      fontSize: 12,
      lineHeight: 15,
      color: C.grayText,
    },

    sqValue: {
      fontFamily: Fonts.bodyBold,
      fontSize: 30,
      lineHeight: 36,
      letterSpacing: -0.5,
      marginTop: 4,
    },

    sqHint: {
      fontFamily: Fonts.body,
      fontSize: 10.5,
      lineHeight: 13,
      marginTop: 4,
    },

    /* ── New notification ────────────────────────────────────── */
    /* Compose sits left, mark-read right; the row just gives them gutters. */
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginTop: 16,
    },

    controlBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      height: 44,
      paddingHorizontal: 10,
      backgroundColor: C.blueSoftFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 10,
    },

    plusCircle: {
      width: 23,
      height: 23,
      borderRadius: 12,
      backgroundColor: C.blueBtnFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    controlText: {
      flexShrink: 1,
      fontFamily: Fonts.bodySemiBold,
      fontSize: 12,
      color: C.textText,
    },

    /* Greyed out while there is nothing left to mark, or a call is in flight. */
    controlOff: {
      opacity: 0.4,
    },

    /* ── Card shell ──────────────────────────────────────────── */
    card: {
      marginTop: 14,
      backgroundColor: C.cardBgFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 7,
      overflow: 'hidden',
    },

    /* Lighter than the card body, so the title reads as its own strip. */
    head: {
      backgroundColor: C.headBgFill,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      paddingVertical: 9,
    },

    headText: {
      textAlign: 'center',
      fontFamily: Fonts.bodyBold,
      fontSize: 14,
      lineHeight: 18,
      color: C.textText,
    },

    headLine: {
      height: 1,
      backgroundColor: C.headLineFill,
    },

    /* Same rule, but for the pale row card where C.headLine disappears. */
    headLineTable: {
      height: 1,
      backgroundColor: C.tableLineFill,
    },

    /* The row log carries no fields, so it stays light throughout. */
    lightCard: {
      backgroundColor: C.headBgFill,
    },

    /* ── Latest notice ───────────────────────────────────────── */
    nRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 9,
    },

    nDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: C.frameFill,
    },

    nBody: {
      flex: 1,
    },

    nTitle: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11,
      lineHeight: 14,
      color: C.textText,
    },

    nMeta: {
      fontFamily: Fonts.body,
      fontSize: 10,
      lineHeight: 13,
      color: C.hintText,
      marginTop: 1,
    },

    stateInline: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 4,
    },

    stateTableRow: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      paddingVertical: 18,
    },

    stateRetry: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 18,
      borderWidth: 1,
      borderColor: C.blueBorder,
      borderRadius: 10,
      marginTop: 6,
    },

    stateRetryText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 13,
      color: C.blueText,
    },

    /* Only the sender's name carries the link colour. */
    nMetaBlue: {
      color: C.blueText,
    },

    nTime: {
      fontFamily: Fonts.body,
      fontSize: 9.5,
      lineHeight: 12,
      color: C.grayText,
    },

    /* ── Sent log table ──────────────────────────────────────── */
    /* No horizontal padding here: the row rule is drawn on the row itself, so
       the gutter has to live inside `tr` for the line to reach the card edge. */
    tblInner: {
      paddingTop: 6,
    },

    tr: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      minHeight: 30,
    },

    trBorder: {
      borderTopWidth: 1,
      borderTopColor: C.tableLineBorder,
    },

    /* Columns share the card width so nothing overflows and every row rule
       lands on the same edge-to-edge span. */
    cTitle: {
      flex: 1.9,
    },

    cRecipient: {
      flex: 1.25,
    },

    cDate: {
      flex: 0.95,
    },

    th: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 10.5,
      lineHeight: 13,
      color: C.grayText,
      textAlign: 'center',
    },

    thLeft: {
      textAlign: 'left',
    },

    tdName: {
      fontFamily: Fonts.body,
      fontSize: 10.5,
      lineHeight: 13,
      color: C.textText,
    },

    tdHint: {
      fontFamily: Fonts.body,
      fontSize: 10.5,
      lineHeight: 13,
      color: C.hintText,
    },

    td: {
      fontFamily: Fonts.body,
      fontSize: 10.5,
      lineHeight: 13,
      color: C.hintText,
      textAlign: 'center',
    },

    /* ── Pager ───────────────────────────────────────────────── */
    pager: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 6,
      marginTop: 12,
    },

    pagerArrow: {
      alignItems: 'center',
      justifyContent: 'center',
    },

    pagerOff: {
      opacity: 0.3,
    },

    pageSq: {
      width: 44,
      height: 44,
      borderRadius: 10,
      backgroundColor: C.blueBtnFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    pageSqOn: {
      backgroundColor: '#4A90D9',
    },

    pageSqText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 14,
      color: '#FFFFFF',
    },

    /* ── Overlay ─────────────────────────────────────────────── */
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

    /* ── "Njoftim i ri" popup ────────────────────────────────── */
    nmCard: {
      marginTop: 80,
      alignSelf: 'center',
      backgroundColor: MO.whiteFill,
      borderWidth: 1,
      borderColor: MO.borderBorder,
      borderRadius: 5,
      overflow: 'hidden',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 5 },
      shadowOpacity: 0.15,
      shadowRadius: 20,
      elevation: 8,
    },

    nmHeader: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 15,
      paddingTop: 12,
      paddingBottom: 10,
    },

    nmTitle: {
      fontFamily: Fonts.bodyBold,
      fontSize: 20,
      lineHeight: 24,
      color: MO.titleText,
    },

    nmSubtitle: {
      textAlign: 'center',
      fontFamily: Fonts.body,
      fontSize: 10,
      lineHeight: 13,
      color: MO.subText,
      marginTop: 2,
    },

    nmDivider: {
      height: 1,
      backgroundColor: MO.dividerFill,
    },

    nmContent: {
      paddingHorizontal: 15,
      paddingTop: 10,
      paddingBottom: 15,
    },

    nmLabel: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 9.5,
      lineHeight: 12,
      color: MO.subText,
      marginBottom: 5,
    },

    nmGap: {
      marginTop: 14,
    },

    /* ── Destination options ─────────────────────────────────── */
    optBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 9,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 4,
    },

    optGap: {
      marginTop: 8,
    },

    /* The chosen destination floods blue, so which one is booked is obvious. */
    optBoxOn: {
      backgroundColor: C.blueSoftFill,
    },

    optText: {
      flex: 1,
    },

    optTitle: {
      fontFamily: Fonts.bodyBold,
      fontSize: 11.5,
      lineHeight: 14,
      color: MO.textText,
    },

    optSub: {
      fontFamily: Fonts.body,
      fontSize: 9.5,
      lineHeight: 12,
      color: MO.subText,
      marginTop: 1,
    },

    /* ── Steps 2 + 3 ─────────────────────────────────────────── */
    stepBox: {
      marginTop: 10,
      paddingHorizontal: 9,
      paddingTop: 9,
      paddingBottom: 10,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 4,
    },

    stepHead: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 9.5,
      lineHeight: 12,
      color: MO.subText,
      marginBottom: 6,
    },

    stepGap: {
      marginTop: 12,
    },

    teamRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 44,
    },

    teamText: {
      fontFamily: Fonts.body,
      fontSize: 11,
      color: MO.textText,
    },

    roleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
    },

    roleChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },

    roleText: {
      fontFamily: Fonts.body,
      fontSize: 11,
      color: MO.textText,
    },

    /* Black ring at rest, filled green once picked. */
    radio: {
      width: 15,
      height: 15,
      borderRadius: 8,
      borderWidth: 1.5,
      borderColor: C.frameBorder,
      backgroundColor: 'transparent',
    },

    radioOn: {
      backgroundColor: MO.createFill,
    },

    /* ── Title / message fields ──────────────────────────────── */
    nmInput: {
      height: 31,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 1,
      paddingHorizontal: 8,
      paddingVertical: 0,
      fontSize: 11.5,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    nmTextarea: {
      height: 96,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 1,
      paddingHorizontal: 8,
      paddingVertical: 7,
      fontSize: 11.5,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    nmError: {
      marginTop: 12,
      fontFamily: Fonts.body,
      fontSize: 10.5,
      lineHeight: 14,
      color: MO.cancelText,
      textAlign: 'right',
    },

    nmActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 9,
      marginTop: 14,
    },

    nmBtn: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
    },

    nmBtnCancel: {
      width: 74,
      backgroundColor: MO.cancelFill,
    },

    nmBtnSave: {
      width: 74,
      backgroundColor: MO.createFill,
    },

    nmBtnOff: {
      opacity: 0.5,
    },

    nmBtnText: {
      fontFamily: Fonts.bodyMedium,
      fontSize: 13,
      lineHeight: 18,
      color: MO.whiteText,
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
