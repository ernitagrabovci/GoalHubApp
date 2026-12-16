import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Brand, Fonts, Semantic } from '@/constants/theme';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { ApiError } from '@/lib/api/errors';
import {
  createPlayer,
  createPosition,
  listPositions,
  updatePlayer,
  type PlayerWriteInput,
} from '@/lib/api/players';
import { listTeams } from '@/lib/api/teams';
import type { ApiPlayer, ApiPosition, ApiTeam } from '@/lib/api/types';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { TextInput } from '@/components/ui/translated-text-input';
import { useLanguage } from '@/lib/i18n';

/**
 * Shared player form — used by "Regjistro lojtar të ri" and by the edit page
 * for an existing player. Personal data card (with a photo upload zone) on
 * top, sports data card below it, then the Anulo / Konfirmo actions.
 *
 * `avatarInitials` renders the profile circle in front of the header title.
 * In create mode it POSTs a new player; in edit mode (with `player`) it PATCHes
 * the one it was given.
 */

const C_LIGHT = {
  page: '#F7F9F8',
  line: 'rgba(23,37,30,0.03)',

  card: '#FFFFFF',
  border: Brand[200],
  headLine: Brand[100],

  input: '#F7F9F8',
  inputBorder: '#DCE5DF',
  hint: '#5F7268',

  text: '#17251E',
  gray: '#52645A',

  green: Brand[600],
  greenSoft: Brand[100],
  red: Semantic.danger,
  white: '#FFFFFF',
};

/** The selector's resting text while nothing is picked yet. */
const PLACEHOLDER = '—';

export function PlayerForm({
  title,
  subtitle,
  avatarInitials,
  player,
  mode = 'create',
}: {
  title: string;
  subtitle: string;
  avatarInitials?: string;
  player?: ApiPlayer;
  mode?: 'create' | 'edit';
}) {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { token, signOut } = useSession();

  const [plan, setPlan] = useState<'nxenes' | 'kontraktual'>(
    player?.contract_type === 'kontraktual' ? 'kontraktual' : 'nxenes',
  );
  const [cycle, setCycle] = useState<'fillimit' | 'muajit'>(
    player?.billing_cycle === 'calendar_month' ? 'muajit' : 'fillimit',
  );

  /* Personal data */
  const [name, setName] = useState(player?.name ?? '');
  const [email, setEmail] = useState(player?.email ?? '');
  const [dateOfBirth, setDateOfBirth] = useState<DateParts>(parseDateParts(player?.date_of_birth));
  const [nationality, setNationality] = useState(player?.nationality ?? '');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');

  /* Sports data */
  const [jerseyNumber, setJerseyNumber] = useState(
    player?.jersey_number != null ? String(player.jersey_number) : '',
  );
  const [positionName, setPositionName] = useState<string | null>(player?.position ?? null);
  const [teamId, setTeamId] = useState<number | null>(player?.team?.id ?? null);
  const [contractStart, setContractStart] = useState<DateParts>(parseDateParts(player?.contract_start));
  const [contractEnd, setContractEnd] = useState<DateParts>(parseDateParts(player?.contract_end));
  const [ffkLicense, setFfkLicense] = useState(player?.ffk_license ?? '');
  const [monthlyAmount, setMonthlyAmount] = useState(
    player?.monthly_amount != null ? String(player.monthly_amount) : '30',
  );
  const [paymentDeadlineDays, setPaymentDeadlineDays] = useState(
    player?.payment_deadline_days != null ? String(player.payment_deadline_days) : '10',
  );

  /* Reference data for the selectors */
  const [teams, setTeams] = useState<ApiTeam[]>([]);
  const [positions, setPositions] = useState<ApiPosition[]>([]);

  /* Inline "e re" position entry */
  const [newPosOpen, setNewPosOpen] = useState(false);
  const [newPosName, setNewPosName] = useState('');
  const [savingPos, setSavingPos] = useState(false);

  /* Save state */
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amountLabel = plan === 'nxenes' ? 'Kuota mujore (euro)' : 'Paga mujore (euro)';

  /* Teams + positions load once per session. */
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

    listPositions(token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setPositions(res.data);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
        }
      });

    return () => controller.abort();
  }, [token, signOut, router]);

  const submitNewPosition = () => {
    const trimmed = newPosName.trim();
    if (!token || !trimmed || savingPos) return;

    setSavingPos(true);
    createPosition(token, trimmed)
      .then((res) => {
        setPositions((prev) => [...prev, res.data]);
        setPositionName(res.data.name);
        setNewPosName('');
        setNewPosOpen(false);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        if (err instanceof ApiError && err.status === 0) {
          setError('Nuk mund të lidhemi me serverin. Kontrollo lidhjen.');
        } else {
          setError('Pozicioni nuk mund të ruhet.');
        }
      })
      .finally(() => setSavingPos(false));
  };

  const save = () => {
    if (!token || saving) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName || !trimmedEmail) {
      setError('Plotëso emrin dhe email-in.');
      return;
    }
    if (teamId == null) {
      setError('Zgjidh ekipin.');
      return;
    }
    if (!positionName) {
      setError('Zgjidh pozicionin.');
      return;
    }
    if (mode === 'create') {
      if (password.length < 8) {
        setError('Fjalëkalimi duhet të ketë të paktën 8 karaktere.');
        return;
      }
      if (password !== passwordConfirmation) {
        setError('Fjalëkalimet nuk përputhen.');
        return;
      }
    }

    const jerseyValue = jerseyNumber.trim();
    const jersey = jerseyValue ? Number(jerseyValue) : null;

    const input: PlayerWriteInput = {
      name: trimmedName,
      email: trimmedEmail,
      team_id: teamId,
      position: positionName,
      jersey_number: jersey != null && Number.isFinite(jersey) ? jersey : null,
      date_of_birth: composeDate(dateOfBirth),
      nationality: nationality.trim() || null,
      contract_start:
        mode === 'create' ? composeDate(contractStart) ?? today() : composeDate(contractStart),
      contract_end: composeDate(contractEnd),
      ffk_license: ffkLicense.trim() || null,
      health_status: mode === 'edit' && player ? player.health_status : 'active',
      contract_type: plan === 'nxenes' ? 'anetare' : 'kontraktual',
      monthly_amount: toNumber(monthlyAmount, 0),
      payment_deadline_days: toNumber(paymentDeadlineDays, 10),
      billing_cycle: cycle === 'fillimit' ? 'anniversary' : 'calendar_month',
    };
    if (mode === 'create') {
      input.password = password;
      input.password_confirmation = passwordConfirmation;
    }

    setSaving(true);
    setError(null);

    const action =
      mode === 'edit' && player
        ? updatePlayer(token, player.id, input)
        : createPlayer(token, input);

    action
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
          setError('Të dhënat nuk janë të vlefshme. Kontrollo fushat.');
        } else {
          setError('Lojtari nuk mund të ruhet.');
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
              {avatarInitials ? (
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{avatarInitials}</Text>
                </View>
              ) : null}
              <View style={styles.headerText}>
                <Text style={styles.title} numberOfLines={1}>
                  {title}
                </Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {subtitle}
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
            {/* ── Të dhënat personale ───────────────────────────── */}
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Të dhënat personale</Text>
              </View>

              <View style={styles.cardBody}>
                <View style={styles.row}>
                  <View style={styles.col}>
                    <Text style={styles.label}>Emri i plotë:</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel={tr('Emri i plotë')}
                      placeholderTextColor={C.grayText}
                      value={name}
                      onChangeText={setName}
                      autoCapitalize="words"
                    />
                  </View>
                  <View style={styles.col}>
                    <Text style={styles.label}>Email:</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel={tr('Email')}
                      keyboardType="email-address"
                      placeholderTextColor={C.grayText}
                      value={email}
                      onChangeText={setEmail}
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  </View>
                </View>

                <View style={[styles.row, mode !== 'create' && styles.rowLast]}>
                  <View style={styles.col}>
                    <Text style={styles.label}>Data e lindjes:</Text>
                    <DateGroup value={dateOfBirth} onChange={setDateOfBirth} />
                  </View>
                  <View style={styles.col}>
                    <Text style={styles.label}>Nacionaliteti:</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel={tr('Nacionaliteti')}
                      placeholderTextColor={C.grayText}
                      value={nationality}
                      onChangeText={setNationality}
                    />
                  </View>
                </View>

                {mode === 'create' ? (
                  <View style={[styles.row, styles.rowLast]}>
                    <View style={styles.col}>
                      <Text style={styles.label}>Fjalëkalimi:</Text>
                      <TextInput
                        style={styles.input}
                        accessibilityLabel={tr('Fjalëkalimi')}
                        secureTextEntry
                        placeholderTextColor={C.grayText}
                        value={password}
                        onChangeText={setPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                    </View>
                    <View style={styles.col}>
                      <Text style={styles.label}>Konfirmo:</Text>
                      <TextInput
                        style={styles.input}
                        accessibilityLabel={tr('Konfirmo fjalëkalimin')}
                        secureTextEntry
                        placeholderTextColor={C.grayText}
                        value={passwordConfirmation}
                        onChangeText={setPasswordConfirmation}
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                    </View>
                  </View>
                ) : null}
              </View>
            </View>

            {/* ── Të dhënat sportive ────────────────────────────── */}
            <View style={[styles.card, styles.cardGap]}>
              <View style={styles.cardHead}>
                <Text style={styles.cardHeadText}>Të dhënat sportive</Text>
              </View>

              <View style={styles.cardBody}>
                {/* Nr. i fanellës + Pozicioni + "e re" */}
                <View style={[styles.row, styles.rowPos]}>
                  <View style={styles.nrCol}>
                    <Text style={styles.label} numberOfLines={1}>
                      Nr. fanellës:
                    </Text>
                    <TextInput
                      style={[styles.input, styles.nrInput]}
                      accessibilityLabel={tr('Numri i fanellës')}
                      keyboardType="number-pad"
                      placeholderTextColor={C.grayText}
                      value={jerseyNumber}
                      onChangeText={setJerseyNumber}
                    />
                  </View>

                  <View style={styles.col}>
                    <Text style={styles.label}>Pozicioni:</Text>
                    <Select
                      value={positionName}
                      placeholder={PLACEHOLDER}
                      options={positions.map((p) => ({ label: p.name, value: p.name }))}
                      onSelect={setPositionName}
                      accessibilityLabel={tr('Zgjidh pozicionin')}
                    />
                  </View>

                  <Pressable
                    onPress={() => setNewPosOpen((v) => !v)}
                    accessibilityRole="button"
                    accessibilityLabel={tr('Shto pozicion të re')}
                    style={({ pressed }) => [styles.newPosBtn, pressed && styles.pressed]}
                  >
                    <MaterialCommunityIcons name="plus" size={I(13)} color={C.textText} />
                    <Text style={styles.newPosText}>e re</Text>
                  </Pressable>
                </View>

                {newPosOpen ? (
                  <View style={styles.newPosRow}>
                    <TextInput
                      style={[styles.input, styles.newPosInput]}
                      accessibilityLabel={tr('Emri i pozicionit të re')}
                      value={newPosName}
                      onChangeText={setNewPosName}
                      placeholder="Emri i pozicionit të re"
                      placeholderTextColor={C.grayText}
                      autoFocus
                    />
                    <Pressable
                      onPress={submitNewPosition}
                      disabled={savingPos}
                      accessibilityRole="button"
                      accessibilityLabel={tr('Ruaj pozicionin e re')}
                      style={({ pressed }) => [
                        styles.newPosBtn,
                        savingPos && styles.btnConfirmOff,
                        pressed && styles.pressed,
                      ]}
                    >
                      <MaterialCommunityIcons name="check" size={I(13)} color={C.textText} />
                      <Text style={styles.newPosText}>Ruaj</Text>
                    </Pressable>
                  </View>
                ) : null}

                {/* Ekipi */}
                <View style={[styles.row, styles.rowTeam]}>
                  <View style={styles.col}>
                    <Text style={styles.label}>Ekipi:</Text>
                    <Select
                      value={teams.find((t) => t.id === teamId)?.name ?? null}
                      placeholder={PLACEHOLDER}
                      options={teams.map((t) => ({ label: t.name, value: t.id }))}
                      onSelect={setTeamId}
                      accessibilityLabel={tr('Zgjidh ekipin')}
                    />
                  </View>
                </View>

                {/* Contract window */}
                <View style={styles.dateCols}>
                  <View style={styles.dateCol}>
                    <Text style={styles.label}>Fillimi i kontratës:</Text>
                    <DateGroup value={contractStart} onChange={setContractStart} />
                  </View>
                  <View style={[styles.dateCol, styles.dateColRight]}>
                    <Text style={[styles.label, styles.labelRight]}>Mbarimi i kontratës:</Text>
                    <DateGroup value={contractEnd} onChange={setContractEnd} />
                  </View>
                </View>

                {/* Licensa */}
                <View style={[styles.row, styles.rowTight]}>
                  <View style={styles.col}>
                    <Text style={styles.label}>Licensa FFK:</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel={tr('Licensa FFK')}
                      placeholderTextColor={C.grayText}
                      value={ffkLicense}
                      onChangeText={setFfkLicense}
                    />
                  </View>
                </View>

                {/* Membership type */}
                <View style={styles.row}>
                  <Pressable
                    onPress={() => setPlan('nxenes')}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: plan === 'nxenes' }}
                    accessibilityLabel={tr('Nxënës/Anëtar')}
                    style={({ pressed }) => [styles.optCard, pressed && styles.pressed]}
                  >
                    <View style={[styles.circle, plan === 'nxenes' && styles.circleOn]} />
                    <View style={styles.optText}>
                      <Text style={styles.optTitle}>Nxënës/Anëtar</Text>
                      <Text style={styles.optSub}>Paguan kuotë mujore</Text>
                    </View>
                  </Pressable>

                  <Pressable
                    onPress={() => setPlan('kontraktual')}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: plan === 'kontraktual' }}
                    accessibilityLabel={tr('Kontraktual')}
                    style={({ pressed }) => [styles.optCard, pressed && styles.pressed]}
                  >
                    <View style={[styles.circle, plan === 'kontraktual' && styles.circleOn]} />
                    <View style={styles.optText}>
                      <Text style={styles.optTitle}>Kontraktual</Text>
                      <Text style={styles.optSub}>Paguan kuotë mujore</Text>
                    </View>
                  </Pressable>
                </View>

                {/* Amount + deadline */}
                <View style={styles.row}>
                  <View style={styles.col}>
                    <Text style={styles.label}>{amountLabel}</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel={tr(amountLabel)}
                      keyboardType="number-pad"
                      placeholderTextColor={C.grayText}
                      value={monthlyAmount}
                      onChangeText={setMonthlyAmount}
                    />
                  </View>
                  <View style={styles.col}>
                    <Text style={styles.label}>Afati i pagesës (ditë)</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel={tr('Afati i pagesës në ditë')}
                      keyboardType="number-pad"
                      placeholderTextColor={C.grayText}
                      value={paymentDeadlineDays}
                      onChangeText={setPaymentDeadlineDays}
                    />
                  </View>
                </View>

                {/* Billing cycle */}
                <Text style={[styles.label, styles.cycleLabel]}>Cikli i faturimit</Text>

                <View style={styles.cycleRow}>
                  <Pressable
                    onPress={() => setCycle('fillimit')}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: cycle === 'fillimit' }}
                    accessibilityLabel={tr('Data e fillimit')}
                    style={({ pressed }) => [styles.cycleCard, pressed && styles.pressed]}
                  >
                    <View style={[styles.circle, cycle === 'fillimit' && styles.circleOn]} />
                    <View style={styles.optText}>
                      <Text style={styles.cycleTitle}>Data e fillimit</Text>
                      <Text style={styles.cycleSub}>13 Feb → 13 Mar, 13 Mar → 13 Apr</Text>
                    </View>
                  </Pressable>

                  <Pressable
                    onPress={() => setCycle('muajit')}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: cycle === 'muajit' }}
                    accessibilityLabel={tr('Fillimi i muajit')}
                    style={({ pressed }) => [styles.cycleCard, pressed && styles.pressed]}
                  >
                    <View style={[styles.circle, cycle === 'muajit' && styles.circleOn]} />
                    <View style={styles.optText}>
                      <Text style={styles.cycleTitle}>Fillimi i muajit</Text>
                      <Text style={styles.cycleSub}>13 → 28 Feb, 1 → 31 Mar</Text>
                    </View>
                  </Pressable>
                </View>
              </View>
            </View>

            {/* ── Actions ───────────────────────────────────────── */}
            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={styles.actions}>
              <Pressable
                onPress={() => router.back()}
                accessibilityRole="button"
                style={({ pressed }) => [styles.btn, styles.btnCancel, pressed && styles.pressed]}
              >
                <Text style={styles.btnCancelText}>Anulo</Text>
              </Pressable>
              <Pressable
                onPress={save}
                disabled={saving}
                accessibilityRole="button"
                accessibilityState={{ disabled: saving }}
                style={({ pressed }) => [
                  styles.btn,
                  styles.btnConfirm,
                  saving && styles.btnConfirmOff,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.btnText}>Konfirmo</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

/* ------------------------------------------------------------------ */
/* Selectors                                                           */
/* ------------------------------------------------------------------ */

/**
 * A `styles.sel` control that unrolls its options directly under itself —
 * same floating-list behaviour as the score box on "Fut rezultatin".
 */
function Select<T extends string | number>({
  value,
  placeholder,
  options,
  onSelect,
  accessibilityLabel,
}: {
  value: string | null;
  placeholder: string;
  options: { label: string; value: T }[];
  onSelect: (value: T) => void;
  accessibilityLabel: string;
}) {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const { width: windowWidth } = useWindowDimensions();
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ x: 0, y: 0, width: 0, height: 0 });

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    anchorRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setOpen(true);
    });
  };

  const menuWidth = Math.min(Math.max(anchor.width, 160), windowWidth - 16);
  const menuLeft = Math.max(8, Math.min(anchor.x, windowWidth - menuWidth - 8));

  return (
    <View ref={anchorRef} collapsable={false} style={styles.selWrap}>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={tr(accessibilityLabel)}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.sel, pressed && styles.pressed]}
      >
        <Text style={styles.selText} numberOfLines={1}>
          {value ?? placeholder}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={I(15)} color={C.grayText} />
      </Pressable>

      <Modal
        transparent
        visible={open}
        animationType="none"
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.selOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel={tr('Mbylle listën')}
          />
          <View
            style={[
              styles.selOpts,
              { left: menuLeft, top: anchor.y + anchor.height + 2, width: menuWidth },
            ]}
          >
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {options.map((o) => {
                const active = o.label === value;
                return (
                  <Pressable
                    key={String(o.value)}
                    onPress={() => {
                      onSelect(o.value);
                      setOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={tr(o.label)}
                    accessibilityState={{ selected: active }}
                    style={[styles.selOpt, active && styles.selOptActive]}
                  >
                    <Text
                      style={[styles.selOptText, active && styles.selOptTextActive]}
                      numberOfLines={1}
                    >
                      {o.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Contract dates                                                      */
/* ------------------------------------------------------------------ */

type DateParts = { d: string; m: string; y: string };

/** Splits a `YYYY-MM-DD` wire value into the three DD / MM / YYYY boxes. */
function parseDateParts(value?: string | null): DateParts {
  if (!value) return { d: '', m: '', y: '' };
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return { d: '', m: '', y: '' };
  return { d: match[3], m: match[2], y: match[1] };
}

/** Composes the three boxes back to `YYYY-MM-DD`, or null while incomplete. */
function composeDate({ d, m, y }: DateParts): string | null {
  if (!d || !m || !y || y.length !== 4) return null;
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

/** Today as `YYYY-MM-DD`, the default contract start on registration. */
function today(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Parses a numeric field, falling back when it is blank or not a number. */
function toNumber(value: string, fallback: number): number {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : fallback;
}

/** DD / MM / YYYY entry group used for both contract dates. */
function DateGroup({ value, onChange }: { value: DateParts; onChange: (next: DateParts) => void }) {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  return (
    <View style={styles.dateGroup}>
      <TextInput
        style={[styles.input, styles.dateSq]}
        accessibilityLabel={tr('Dita')}
        placeholder="DD"
        placeholderTextColor={C.hintText}
        keyboardType="number-pad"
        maxLength={2}
        value={value.d}
        onChangeText={(text) => onChange({ ...value, d: text })}
      />
      <Text style={styles.dateSlash}>/</Text>
      <TextInput
        style={[styles.input, styles.dateSq]}
        accessibilityLabel={tr('Muaji')}
        placeholder="MM"
        placeholderTextColor={C.hintText}
        keyboardType="number-pad"
        maxLength={2}
        value={value.m}
        onChangeText={(text) => onChange({ ...value, m: text })}
      />
      <TextInput
        style={[styles.input, styles.dateYear]}
        accessibilityLabel={tr('Viti')}
        placeholder="YYYY"
        placeholderTextColor={C.hintText}
        keyboardType="number-pad"
        maxLength={4}
        value={value.y}
        onChangeText={(text) => onChange({ ...value, y: text })}
      />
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

    /* Profile circle in front of the title — the player's initials. */
    avatar: {
      width: 38,
      height: 38,
      borderRadius: 19,
      marginRight: 10,
      backgroundColor: C.redFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    avatarText: {
      fontFamily: Fonts.bodyBold,
      fontSize: 13,
      letterSpacing: 0.2,
      color: C.whiteText,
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
      fontSize: 13,
      lineHeight: 18,
      color: C.grayText,
      marginTop: 1,
    },

    scroll: {
      paddingBottom: 24,
    },

    /* ── Cards ───────────────────────────────────────────────── */
    card: {
      backgroundColor: C.cardFill,
      borderWidth: 1,
      borderColor: C.borderBorder,
      borderRadius: 12,
      overflow: 'hidden',
    },

    cardGap: {
      marginTop: 14,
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

    cardBody: {
      paddingHorizontal: 15,
      paddingTop: 12,
      paddingBottom: 14,
    },

    /* ── Fields ──────────────────────────────────────────────── */
    row: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 10,
      marginBottom: 10,
    },

    rowLast: {
      marginBottom: 0,
    },

    rowTight: {
      marginTop: 14,
    },

    /* Raised while their selectors can open, so an option list falls over the
       rows below instead of under them. */
    rowPos: {
      zIndex: 30,
    },

    rowTeam: {
      zIndex: 20,
    },

    col: {
      flex: 1,
    },

    nrCol: {
      width: 76,
    },

    label: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 12,
      lineHeight: 16,
      color: C.grayText,
      marginBottom: 6,
    },

    input: {
      height: 44,
      backgroundColor: C.inputFill,
      borderWidth: 1,
      borderColor: C.inputBorder,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 0,
      fontFamily: Fonts.body,
      fontSize: 14,
      lineHeight: 18,
      color: C.textText,
    },

    nrInput: {
      textAlign: 'center',
    },

    /* ── Contract dates ──────────────────────────────────────── */
    dateCols: {
      flexDirection: 'row',
      gap: 10,
      marginBottom: 8,
    },

    dateCol: {
      flex: 1,
    },

    dateColRight: {
      alignItems: 'flex-end',
    },

    labelRight: {
      alignSelf: 'stretch',
      textAlign: 'right',
    },

    dateGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },

    dateSq: {
      width: 36,
      textAlign: 'center',
      paddingHorizontal: 0,
    },

    dateYear: {
      width: 56,
      textAlign: 'center',
      paddingHorizontal: 0,
    },

    dateSlash: {
      fontFamily: Fonts.body,
      fontSize: 13,
      color: C.grayText,
    },

    /* ── Selects ─────────────────────────────────────────────── */
    sel: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
      height: 44,
      backgroundColor: C.inputFill,
      borderWidth: 1,
      borderColor: C.inputBorder,
      borderRadius: 10,
      paddingHorizontal: 12,
    },

    selText: {
      flexShrink: 1,
      fontFamily: Fonts.body,
      fontSize: 14,
      color: C.textText,
    },

    /* Holds the control while its option list floats beneath it. */
    selWrap: {
      position: 'relative',
    },

    selOverlay: {
      flex: 1,
    },

    selOpts: {
      position: 'absolute',
      maxHeight: 320,
      elevation: 12,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: C.inputBorder,
      borderRadius: 10,
      overflow: 'hidden',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.16,
      shadowRadius: 12,
    },

    selOpt: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 12,
    },

    selOptActive: {
      backgroundColor: Brand[50],
    },

    selOptText: {
      fontFamily: Fonts.body,
      fontSize: 13,
      color: C.textText,
    },

    selOptTextActive: {
      fontFamily: Fonts.bodySemiBold,
    },

    newPosBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      height: 44,
      paddingHorizontal: 12,
      backgroundColor: C.greenSoftFill,
      borderWidth: 1,
      borderColor: C.borderBorder,
      borderRadius: 10,
    },

    newPosText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 13,
      color: C.textText,
    },

    /* The inline "e re" entry that opens beneath the sports row. */
    newPosRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 10,
    },

    newPosInput: {
      flex: 1,
    },

    /* ── Radio circles ───────────────────────────────────────── */
    circle: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 1.5,
      borderColor: C.grayBorder,
      backgroundColor: 'transparent',
    },

    circleOn: {
      borderColor: C.greenBorder,
      backgroundColor: C.greenFill,
    },

    /* ── Membership type ─────────────────────────────────────── */
    optCard: {
      flex: 1,
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: C.inputFill,
      borderWidth: 1,
      borderColor: C.borderBorder,
      borderRadius: 10,
    },

    optText: {
      flexShrink: 1,
    },

    optTitle: {
      fontFamily: Fonts.bodyBold,
      fontSize: 13.5,
      lineHeight: 18,
      color: C.textText,
    },

    optSub: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.grayText,
      marginTop: 1,
    },

    /* ── Billing cycle ───────────────────────────────────────── */
    cycleLabel: {
      marginTop: 4,
      marginBottom: 6,
    },

    cycleRow: {
      flexDirection: 'row',
      gap: 8,
    },

    cycleCard: {
      flex: 1,
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: C.inputFill,
      borderWidth: 1,
      borderColor: C.borderBorder,
      borderRadius: 10,
    },

    cycleTitle: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 13,
      lineHeight: 17,
      color: C.textText,
    },

    cycleSub: {
      fontFamily: Fonts.body,
      fontSize: 11,
      lineHeight: 15,
      color: C.grayText,
      marginTop: 1,
    },

    /* ── Actions ─────────────────────────────────────────────── */
    errorText: {
      marginTop: 12,
      fontFamily: Fonts.bodySemiBold,
      fontSize: 12.5,
      lineHeight: 17,
      color: C.redText,
    },

    actions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 9,
      marginTop: 16,
    },

    btn: {
      height: 48,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 24,
    },

    btnCancel: {
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: C.inputBorder,
    },

    btnCancelText: {
      fontFamily: Fonts.bodyBold,
      fontSize: 14,
      color: C.textText,
    },

    btnConfirm: {
      backgroundColor: C.greenFill,
    },

    btnConfirmOff: {
      opacity: 0.5,
    },

    btnText: {
      fontFamily: Fonts.bodyBold,
      fontSize: 14,
      color: C.whiteText,
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
