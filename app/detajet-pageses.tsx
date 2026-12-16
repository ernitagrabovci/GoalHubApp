import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as DocumentPicker from 'expo-document-picker';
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
import { getFee, listFees, registerPayment } from '@/lib/api/finance';
import { getPlayer } from '@/lib/api/players';
import type { ApiFee, ApiPlayer } from '@/lib/api/types';
import { positionLabel } from '@/lib/player-position';
import type { PickedFile } from '@/lib/api/upload';
import { dmy, monthLabel, statusLabel, STATUS_TONE, usd } from '@/lib/finance';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { TextInput } from '@/components/ui/translated-text-input';
import { useLanguage } from '@/lib/i18n';

/**
 * One payment — opened from "Detajet" on the player's quota table. The row's
 * player and team come in as route params, so the page mirrors the entry it
 * was opened from.
 */

const C_LIGHT = {
  white: '#FFFFFF',
  page: '#F7F9F8',
  line: 'rgba(0,0,0,0.025)',

  text: '#17251E',
  gray: '#52645A',
  hint: '#6E6E6E',

  /* Cards are two-tone: a lighter title strip over a deeper body. */
  cardBg: '#E3EEFB',
  headBg: '#F7F9F8',
  frame: '#DCE5DF',
  rowLine: 'rgba(100,140,190,0.22)',
  headLine: 'rgba(30,40,35,0.10)',
  /* The trailing quota list sits on the palest card, where the faint rules
     above wash out — its rules go solid black instead. */
  tableLine: 'rgba(0,0,0,0.35)',

  link: '#2F80ED',
  green: '#2E7D5B',
  greenBtn: '#2E7D5B',
  red: '#B91C1C',
  orange: '#B45309',

  inputBorder: '#777777',
  chevron: '#777777',
  /* Fields sit straight on the card, so they show its fill. */
  fieldBg: 'transparent',
  ph: '#A8A8A8',
};

/* The three ways the backend accepts a payment, in the label the form shows. */
const PAY_METHODS = ['Kesh', 'Transfer bankar', 'Kartë bankare'];

const METHOD_VALUE: Record<string, 'cash' | 'bank_transfer' | 'card'> = {
  Kesh: 'cash',
  'Transfer bankar': 'bank_transfer',
  'Kartë bankare': 'card',
};

/** `10/02/2026` in three boxes → `2026-02-10`, or `null` when unusable. */
function toIsoDate(day: string, month: string, year: string): string | null {
  if (!day || !month || !year) return null;
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y)) return null;
  if (d < 1 || d > 31 || m < 1 || m > 12 || y < 1900 || y > 9999) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Backend `contract_type` → the label the profile table shows. */
const CONTRACT_TYPE: Record<string, string> = {
  anetare: 'Nxënës/Anëtar',
  kontraktual: 'Kontraktual',
};

export default function PaymentDetailScreen() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { token, signOut } = useSession();

  const params = useLocalSearchParams<{
    id?: string;
    playerId?: string;
    name?: string;
    team?: string;
  }>();
  const name = params.name ?? '—';
  const team = params.team ?? '—';
  const feeId = params.id ? Number(params.id) : null;
  const playerId = params.playerId ? Number(params.playerId) : null;

  const [fee, setFee] = useState<ApiFee | null>(null);
  const [others, setOthers] = useState<ApiFee[]>([]);
  const [profile, setProfile] = useState<ApiPlayer | null>(null);
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [method, setMethod] = useState(PAY_METHODS[0]);
  const [invoice, setInvoice] = useState('');
  const [doc, setDoc] = useState<PickedFile | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* Only pdf/jpg/jpeg/png are accepted by the backend's `document` rule. */
  const pickDoc = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/jpeg', 'image/png'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setDoc({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? null });
  };

  /* The viewed fee, and the player's other periods for the trailing list. */
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    if (feeId && !Number.isNaN(feeId)) {
      getFee(token, feeId, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          setFee(res.data);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          if (err instanceof ApiError && err.status === 401) {
            signOut();
            router.replace('/login');
          }
        });
    }

    return () => controller.abort();
  }, [token, feeId, router, signOut]);

  useEffect(() => {
    if (!token || !playerId || Number.isNaN(playerId)) return;
    const controller = new AbortController();

    listFees(token, { player_id: playerId }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setOthers(res.data.filter((f) => f.id !== feeId));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
        }
      });

    return () => controller.abort();
  }, [token, playerId, feeId, router, signOut]);

  /* The profile table. Financiers cannot read `/players/{id}`, so a 403 is
     expected for them and the rows fall back to dashes. */
  useEffect(() => {
    if (!token || !playerId || Number.isNaN(playerId)) return;
    const controller = new AbortController();

    getPlayer(token, playerId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setProfile(res.data);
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

  const profileRows: [string, string][] = [
    ['Ekipi', profile?.team?.name ?? team],
    ['Pozicioni', profile?.position ? positionLabel(profile.position) : '—'],
    [
      'Nr. fanellës',
      profile?.jersey_number != null ? String(profile.jersey_number) : '—',
    ],
    ['Email', profile?.email ?? '—'],
    [
      'Lloji',
      profile?.contract_type
        ? CONTRACT_TYPE[profile.contract_type] ?? profile.contract_type
        : '—',
    ],
    [
      'Kuota mujore',
      profile?.monthly_amount != null ? usd(Number(profile.monthly_amount)) : '—',
    ],
    [
      'Afati (ditë)',
      profile?.payment_deadline_days != null
        ? String(profile.payment_deadline_days)
        : '—',
    ],
    ['Cikli', profile?.billing_cycle ?? '—'],
    ['Kontr. fillon', dmy(profile?.contract_start)],
    ['Kontr. mbaron', dmy(profile?.contract_end)],
  ];

  const submit = () => {
    if (!token || saving) return;
    if (!feeId || Number.isNaN(feeId) || !playerId || Number.isNaN(playerId)) {
      setError('Mungon kuota ose lojtari.');
      return;
    }
    const paidAt = toIsoDate(day, month, year);
    if (!paidAt) {
      setError('Shkruaj datën e pagesës (DD/MM/YYYY).');
      return;
    }

    setSaving(true);
    setError(null);

    registerPayment(
      token,
      {
        player_id: playerId,
        fee_ids: [feeId],
        paid_at: paidAt,
        payment_method: METHOD_VALUE[method] ?? 'cash',
        invoice_number: invoice.trim() || undefined,
      },
      doc
    )
      .then(() => {
        setSaving(false);
        setDay('');
        setMonth('');
        setYear('');
        setInvoice('');
        /* Pull the settled fee back so the boxes and list reflect it. */
        return getFee(token, feeId).then((res) => setFee(res.data));
      })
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
          setError('Të dhënat nuk janë të vlefshme. Kontrollo fushat.');
        } else {
          setError('Nuk mund të regjistrohet pagesa.');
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
                  {name}
                </Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {[
                    team,
                    profile?.position ? positionLabel(profile.position) : null,
                    `Periudha ${fee ? dmy(fee.month) : '—'}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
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
            {/* ── Profile / quota, side by side ─────────────────── */}
            <View style={styles.twoCol}>
              {/* Left — the player's profile */}
              <View style={styles.colCard}>
                <View style={styles.head}>
                  <Text
                    style={styles.headText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                  >
                    Profili i lojtarit
                  </Text>
                </View>
                <View style={styles.headLine} />

                <View style={styles.pBody}>
                  {profileRows.map(([label, value]) => (
                    <View key={label} style={styles.pRow}>
                      <Text
                        style={styles.pLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.7}
                      >
                        {label}
                      </Text>
                      <Text
                        style={styles.pValue}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.6}
                      >
                        {value}
                      </Text>
                    </View>
                  ))}
                </View>

                <View style={styles.pLine} />
                <Pressable
                  onPress={() =>
                    playerId != null &&
                    router.push({
                      pathname: '/player-profile',
                      params: { id: String(playerId), name, team },
                    })
                  }
                  disabled={playerId == null}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Shiko profilin e plotë')}
                  style={({ pressed }) => [styles.pLinkWrap, pressed && styles.pressed]}
                >
                  <Text style={styles.pLink} numberOfLines={2}>
                    Shiko profilin e plotë
                  </Text>
                </Pressable>
              </View>

              {/* Right — the quota being viewed */}
              <View style={styles.colCard}>
                <View style={styles.head}>
                  <Text
                    style={styles.headText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                  >
                    Detajet e kuotës
                  </Text>
                </View>
                <View style={styles.headLine} />

                <View style={styles.qBoxes}>
                  <View style={styles.qBox}>
                    <Text style={styles.qBoxLabel}>Shuma</Text>
                    <Text
                      style={styles.qBoxAmount}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                    >
                      {fee ? usd(Number(fee.final_amount) || 0) : '—'}
                    </Text>
                  </View>

                  <View style={styles.qBox}>
                    <Text style={styles.qBoxLabel}>Periudha</Text>
                    <Text style={styles.qBoxValue} numberOfLines={1}>
                      {fee ? dmy(fee.month) : '—'}
                    </Text>
                  </View>

                  <View style={styles.qBox}>
                    <Text style={styles.qBoxLabel} numberOfLines={1}>
                      Afati i pagesës
                    </Text>
                    <Text
                      style={[styles.qBoxValue, styles.qBoxValueOrange]}
                      numberOfLines={1}
                    >
                      {fee ? dmy(fee.due_date) : '—'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* ── Register a payment ────────────────────────────── */}
            <View style={styles.card}>
              <View style={styles.head}>
                <Text style={styles.headText}>Regjistro pagesën</Text>
              </View>
              <View style={styles.headLine} />

              <View style={styles.form}>
                {/* Date and method share a row, each taking half the form. */}
                <View style={styles.fieldRow}>
                  <View style={styles.fieldCol}>
                    <Text style={styles.formLabel}>Data e pagesës</Text>
                    <View style={styles.clockRow}>
                      <TextInput
                        value={day}
                        onChangeText={setDay}
                        placeholder="DD"
                        placeholderTextColor={C.phText}
                        maxLength={2}
                        keyboardType="number-pad"
                        allowFontScaling={false}
                        style={styles.dateBox}
                      />
                      <Text style={styles.sep}>/</Text>
                      <TextInput
                        value={month}
                        onChangeText={setMonth}
                        placeholder="MM"
                        placeholderTextColor={C.phText}
                        maxLength={2}
                        keyboardType="number-pad"
                        allowFontScaling={false}
                        style={styles.dateBox}
                      />
                      <Text style={styles.sep}>/</Text>
                      <TextInput
                        value={year}
                        onChangeText={setYear}
                        placeholder="YYYY"
                        placeholderTextColor={C.phText}
                        maxLength={4}
                        keyboardType="number-pad"
                        allowFontScaling={false}
                        style={styles.yearBox}
                      />
                    </View>
                  </View>

                  <View style={styles.fieldCol}>
                    <Text style={styles.formLabel}>Metoda e pagesës:</Text>
                    <PSelect value={method} options={PAY_METHODS} onChange={setMethod} />
                  </View>
                </View>

                <Text style={[styles.formLabel, styles.formGap]}>Nr. Fatura:</Text>
                <TextInput
                  value={invoice}
                  onChangeText={setInvoice}
                  allowFontScaling={false}
                  style={styles.input}
                />

                <Text style={[styles.formLabel, styles.formGap]}>Dokumenti i pagesës:</Text>

                {/* Same upload zone as the register-payment popup. */}
                <View style={styles.fileZone}>
                  <Pressable
                    onPress={pickDoc}
                    accessibilityRole="button"
                    accessibilityLabel={tr('Ngarko dokumentin e pagesës')}
                    style={({ pressed }) => [styles.fileBtn, pressed && styles.pressed]}
                  >
                    <View style={styles.fileCircle}>
                      <MaterialCommunityIcons
                        name="cloud-upload-outline"
                        size={I(22)}
                        color="#FFFFFF"
                      />
                    </View>
                  </Pressable>
                  <Text style={styles.fileHint} numberOfLines={1}>
                    {doc?.name ?? 'Zgjidh dokumentin'}
                  </Text>
                </View>

                {error ? <Text style={styles.formError}>{error}</Text> : null}

                <Pressable
                  onPress={submit}
                  disabled={saving}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Regjistro pagesën')}
                  style={({ pressed }) => [
                    styles.greenBtn,
                    saving && styles.btnOff,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.greenBtnText}>
                    {saving ? 'Duke ruajtur…' : 'Regjistro pagesën'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* ── Other quotas ──────────────────────────────────── */}
            <View style={[styles.card, styles.lightCard]}>
              <View style={styles.head}>
                <Text
                  style={styles.headText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  Kuotat tjera - {name}
                </Text>
              </View>
              <View style={styles.headLineTable} />

              {/* Columns divide the card width, so every row rule runs edge to edge. */}
              <View style={styles.tblInner}>
                <View style={styles.tr}>
                  <Text style={[styles.th, styles.thLeft, styles.cPeriod]}>Periudha</Text>
                  <Text style={[styles.th, styles.cAmount]}>Shuma</Text>
                  <Text style={[styles.th, styles.cStatus]}>Statusi</Text>
                  <Text style={[styles.th, styles.cDue]}>Afati</Text>
                </View>

                {others.length ? (
                  others.map((f) => {
                    const label = statusLabel(f.status);
                    return (
                      <View key={f.id} style={[styles.tr, styles.trBorder]}>
                        <Text
                          style={[styles.tdName, styles.thLeft, styles.cPeriod]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.7}
                        >
                          {monthLabel(f.month)}
                        </Text>
                        <Text style={[styles.td, styles.cAmount]} numberOfLines={1}>
                          {usd(Number(f.final_amount) || 0)}
                        </Text>
                        <Text
                          style={[
                            styles.td,
                            styles.tdStatus,
                            styles.cStatus,
                            { color: STATUS_TONE[label] ?? C.hint },
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.7}
                        >
                          {label}
                        </Text>
                        <Text style={[styles.td, styles.cDue]} numberOfLines={1}>
                          {dmy(f.due_date)}
                        </Text>
                      </View>
                    );
                  })
                ) : (
                  <View style={[styles.tr, styles.trBorder]}>
                    <Text style={[styles.td, styles.cPeriod, styles.tdLeft]} numberOfLines={1}>
                      Nuk ka kuota të tjera
                    </Text>
                  </View>
                )}

                <Pressable
                  onPress={() =>
                    playerId != null &&
                    router.push({
                      pathname: '/pagesa-lojtari',
                      params: { playerId: String(playerId), name, team },
                    })
                  }
                  disabled={playerId == null}
                  accessibilityRole="button"
                  accessibilityLabel={tr('Shiko të gjitha')}
                  style={({ pressed }) => [styles.allRow, pressed && styles.pressed]}
                >
                  <Text style={styles.allText}>Shiko të gjitha</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

/* ------------------------------------------------------------------ */
/* In-flow dropdown                                                    */
/* ------------------------------------------------------------------ */

/** The options open directly under the field. */
function PSelect({
  value,
  options,
  onChange,
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const [open, setOpen] = useState(false);

  return (
    <View>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.sel, pressed && styles.pressed]}
      >
        <Text style={styles.selText} numberOfLines={1}>
          {value}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={I(11)} color={C.chevronText} />
      </Pressable>
      {open ? (
        <View style={styles.opts}>
          {options.map((o) => {
            const active = o === value;
            return (
              <Pressable
                key={o}
                onPress={() => {
                  onChange(o);
                  setOpen(false);
                }}
                style={[styles.opt, active && styles.optActive]}
              >
                <Text style={[styles.optText, active && styles.optTextActive]} numberOfLines={1}>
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

    /* Same rule, but for the pale trailing card where C.headLine disappears. */
    headLineTable: {
      height: 1,
      backgroundColor: C.tableLineFill,
    },

    /* ── Two columns ─────────────────────────────────────────── */
    twoCol: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 12,
    },

    colCard: {
      flex: 1,
      backgroundColor: C.cardBgFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 7,
      overflow: 'hidden',
    },

    /* The trailing quota list carries no fields, so it stays light throughout. */
    lightCard: {
      backgroundColor: C.headBgFill,
    },

    /* ── Player profile rows ─────────────────────────────────── */
    pBody: {
      paddingHorizontal: 7,
      paddingVertical: 6,
    },

    pRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 19,
    },

    /* The values run longer than the labels, so they take the bigger share. */
    pLabel: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 9,
      lineHeight: 12,
      color: C.hintText,
    },

    pValue: {
      flex: 1.15,
      textAlign: 'right',
      fontFamily: Fonts.bodyBold,
      fontSize: 9,
      lineHeight: 12,
      color: C.textText,
    },

    pLine: {
      height: 1,
      backgroundColor: C.rowLineFill,
    },

    pLinkWrap: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
      paddingVertical: 9,
    },

    pLink: {
      textAlign: 'center',
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.linkText,
    },

    /* ── Quota boxes ─────────────────────────────────────────── */
    /* Full width, but only as tall as their contents; the trio centres in the
       column rather than stretching to fill it. */
    qBoxes: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 5,
      gap: 10,
    },

    /* Inset from the column so they read as tall, narrow plates. */
    qBox: {
      width: '82%',
      minHeight: 58,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 4,
      paddingHorizontal: 6,
      paddingVertical: 5,
      alignItems: 'center',
      justifyContent: 'center',
    },

    qBoxLabel: {
      textAlign: 'center',
      fontFamily: Fonts.body,
      fontSize: 9,
      lineHeight: 12,
      color: C.hintText,
    },

    qBoxAmount: {
      textAlign: 'center',
      fontFamily: Fonts.bodyBold,
      fontSize: 24,
      lineHeight: 28,
      color: C.greenText,
      marginTop: 1,
    },

    qBoxValue: {
      textAlign: 'center',
      fontFamily: Fonts.bodyBold,
      fontSize: 15,
      lineHeight: 19,
      color: C.textText,
      marginTop: 2,
    },

    qBoxValueOrange: {
      color: C.orangeText,
    },

    /* ── Register form ───────────────────────────────────────── */
    form: {
      paddingHorizontal: 10,
      paddingTop: 9,
      paddingBottom: 12,
    },

    formLabel: {
      fontFamily: Fonts.body,
      fontSize: 10,
      lineHeight: 13,
      color: C.hintText,
      marginBottom: 4,
    },

    formGap: {
      marginTop: 12,
    },

    /* Date on the left, payment method on the right. */
    fieldRow: {
      flexDirection: 'row',
      gap: 8,
    },

    fieldCol: {
      flex: 1,
    },

    clockRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },

    dateBox: {
      width: 36,
      height: 44,
      backgroundColor: C.fieldBgFill,
      borderWidth: 1,
      borderColor: C.inputBorderBorder,
      borderRadius: 8,
      textAlign: 'center',
      paddingVertical: 0,
      fontFamily: Fonts.body,
      fontSize: 13,
      color: C.textText,
    },

    yearBox: {
      width: 60,
      height: 44,
      backgroundColor: C.fieldBgFill,
      borderWidth: 1,
      borderColor: C.inputBorderBorder,
      borderRadius: 8,
      textAlign: 'center',
      paddingVertical: 0,
      fontFamily: Fonts.body,
      fontSize: 13,
      color: C.textText,
    },

    sep: {
      fontFamily: Fonts.body,
      fontSize: 12,
      color: C.hintText,
    },

    sel: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: 44,
      gap: 6,
      paddingHorizontal: 12,
      backgroundColor: C.fieldBgFill,
      borderWidth: 1,
      borderColor: C.inputBorderBorder,
      borderRadius: 10,
    },

    selText: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 13,
      color: C.textText,
    },

    opts: {
      marginTop: 4,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: C.inputBorderBorder,
      borderRadius: 8,
      overflow: 'hidden',
    },

    opt: {
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: 12,
    },

    optActive: {
      backgroundColor: 'rgba(22,165,29,0.10)',
    },

    optText: {
      fontFamily: Fonts.body,
      fontSize: 12.5,
      color: C.textText,
    },

    optTextActive: {
      fontFamily: Fonts.bodySemiBold,
    },

    input: {
      height: 44,
      backgroundColor: C.fieldBgFill,
      borderWidth: 1,
      borderColor: C.inputBorderBorder,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 0,
      fontFamily: Fonts.body,
      fontSize: 13.5,
      color: C.textText,
    },

    /* Mirrors the register-payment popup's upload zone, hugging the left edge. */
    fileZone: {
      height: 96,
      alignItems: 'flex-start',
      justifyContent: 'center',
    },

    fileBtn: {
      alignItems: 'center',
    },

    fileCircle: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: C.greenFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    fileHint: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 15,
      color: C.textText,
      marginTop: 8,
    },

    greenBtn: {
      height: 44,
      marginTop: 12,
      borderRadius: 10,
      backgroundColor: C.greenBtnFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    greenBtnText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 13,
      lineHeight: 18,
      color: '#FFFFFF',
    },

    btnOff: {
      opacity: 0.5,
    },

    formError: {
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 14,
      color: C.redText,
      marginTop: 10,
    },

    /* ── Other-quotas table ──────────────────────────────────── */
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
      minHeight: 32,
    },

    /* Columns share the card width so nothing overflows and every row rule
       lands on the same edge-to-edge span. */
    cPeriod: {
      flex: 1.5,
    },

    cAmount: {
      flex: 1,
    },

    cStatus: {
      flex: 1.15,
    },

    cDue: {
      flex: 1.35,
    },

    trBorder: {
      borderTopWidth: 1,
      borderTopColor: C.tableLineBorder,
    },

    th: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 12,
      lineHeight: 15,
      color: C.grayText,
      textAlign: 'center',
    },

    thLeft: {
      textAlign: 'left',
    },

    tdName: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 15,
      color: C.textText,
    },

    tdLeft: {
      textAlign: 'left',
    },

    td: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 15,
      color: C.hintText,
      textAlign: 'center',
    },

    tdStatus: {
      fontFamily: Fonts.bodySemiBold,
    },

    allRow: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 11,
      borderTopWidth: 1,
      borderTopColor: C.tableLineBorder,
    },

    allText: {
      fontFamily: Fonts.bodyBold,
      fontSize: 13,
      lineHeight: 16,
      color: C.textText,
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
