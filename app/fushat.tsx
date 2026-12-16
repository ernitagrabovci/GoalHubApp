import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { BlurView } from 'expo-blur';
import {
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { createField, deleteField, getFields, updateField } from '@/lib/api/club';
import { ApiError } from '@/lib/api/errors';
import type {
  ApiFieldAvailability,
  ApiTrainingField,
  FieldDay,
} from '@/lib/api/types';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, type AppColorsOf } from '@/lib/app-theme';
import { TextInput } from '@/components/ui/translated-text-input';
import { appAlert } from '@/lib/app-alert';
import { useLanguage } from '@/lib/i18n';

/**
 * Fushat e stërvitjes — opened from the club profile's "Fushat e stërvitjes"
 * card. Same visual language as Sezoni/Kompeticionet. A control row (field
 * dropdown + green "+ Shto fushë") sits above a detail card for the selected
 * field. "+ Shto fushë" and the card's "edit" button open a shared compact
 * create/edit modal (the weekly availability grid is its core), rendered as an
 * in-tree BlurView overlay so the page behind is truly blurred.
 */

const C_LIGHT = {
  sub: '#666666',
  page: '#F7F9F8',
  line: 'rgba(0,0,0,0.025)',
  card: '#F7F9F8',
  border: 'rgba(100,140,190,0.30)',
  headLine: 'rgba(30,40,35,0.10)',
  text: '#17251E',
  gray: '#52645A',
  label: '#737373',
  value: '#0A0A0A',
  selectBorder: '#777777',
  chevron: '#777777',
  mint: '#DCEEE8',
  mintBorder: '#7A9B91',
  mintText: '#0F3D2E',
  green: '#059A55',
  black: '#000000',
  editText: '#52645A',
  red: '#B91C1C',
  white: '#FFFFFF',
};

/* Create/edit-field modal palette (matches the reference popup) */
const MO_LIGHT = {
  card: '#F8FAFA',
  border: '#B5DCC6',
  divider: '#D9EEE2',
  title: '#080808',
  text: '#17251E',
  sub: '#666666',
  radio: '#555555',
  th: '#222222',
  td: '#333333',
  inputBorder: '#777777',
  inputBg: '#FAFCFC',
  ph: '#A8A8A8',
  tableBorder: '#83AFC5',
  tableHead: '#E3F1F8',
  rowBg: '#F2FAFD',
  rowLine: 'rgba(131,175,197,0.35)',
  green: '#08A83E',
  closed: '#6B6B6B',
  cancel: '#B91C1C',
  create: '#2E7D5B',
  white: '#FFFFFF',
  err: '#B91C1C',
};

type DayRow = {
  name: string;
  from: string;
  to: string;
  open: boolean;
};

type Field = {
  id: number;
  label: string; // shown in the dropdown (may include the surface type)
  name: string; // shown as the card title
  type: string | null;
  status: string | null;
  address: string | null;
  capacity: number | null;
  dimensions: string | null;
  hasLighting: boolean;
  lockerRooms: number;
  notes: string | null;
  weekly: DayRow[];
};

/** The week in storage order — the backend keys are fixed. */
const DAY_KEYS: FieldDay[] = [
  'e_hene',
  'e_marte',
  'e_merkure',
  'e_enjte',
  'e_premte',
  'e_shtune',
  'e_diele',
];

const DAY_LABELS = [
  'E Hene',
  'E Marte',
  'E Merkure',
  'E Enjte',
  'E Premte',
  'E Shtune',
  'E Djele',
];

/* Modal option sets — values are what the API stores, labels what we show. */
const LLOJI = [
  { value: 'natural', label: 'Natyrale' },
  { value: 'artificial', label: 'Sintetike' },
  { value: 'indoor', label: 'Hibrid' },
];
const STATUSI = [
  { value: 'active', label: 'Aktive' },
  { value: 'inactive', label: 'Pasive' },
  { value: 'maintenance', label: 'Mirëmbajtje' },
];
const KAPACITETI = ['500', '1000', '5000', '12000'];
const DIMENSIONET = ['90x45', '100x60', '105x68'];
const DHOMA = [
  { value: '1', label: 'Po' },
  { value: '0', label: 'Jo' },
];

const typeLabel = (value: string | null) =>
  LLOJI.find((o) => o.value === value)?.label ?? value ?? '';

/** Map an API training field onto the screen's `Field` view-model. */
function toField(f: ApiTrainingField): Field {
  const weekly = DAY_KEYS.map((key, i) => {
    const slot = f.availability?.[key];
    return {
      name: DAY_LABELS[i],
      from: slot?.from ?? '07:00',
      to: slot?.to ?? '22:00',
      open: slot?.open ?? false,
    };
  });

  return {
    id: f.id,
    label: f.type ? `${f.name} · ${typeLabel(f.type)}` : f.name,
    name: f.name,
    type: f.type,
    status: f.status,
    address: f.address,
    capacity: f.capacity,
    dimensions: f.dimensions,
    hasLighting: f.has_lighting,
    lockerRooms: f.locker_rooms,
    notes: f.notes,
    weekly,
  };
}

/* Default weekly state (matches the reference screenshot) */
const WEEK: DayRow[] = [
  { name: 'E Hene', from: '07:00', to: '22:00', open: true },
  { name: 'E Marte', from: '07:00', to: '22:00', open: true },
  { name: 'E Merkure', from: '07:00', to: '22:00', open: true },
  { name: 'E Enjte', from: '07:00', to: '22:00', open: false },
  { name: 'E Premte', from: '07:00', to: '22:00', open: false },
  { name: 'E Shtune', from: '07:00', to: '22:00', open: false },
  { name: 'E Djele', from: '07:00', to: '22:00', open: false },
];

const cloneWeek = () => WEEK.map((d) => ({ ...d }));

function availabilityFrom(days: DayRow[]) {
  const open = days.filter((d) => d.open);
  return open.length === 0 ? 'Asnjë ditë e hapur.' : open.map((d) => d.name).join(', ');
}

/* Weekly initial — use the stored schedule; a new field defaults to the
   first three days open (matches the sample). */
function initialWeek(f?: Field): DayRow[] {
  if (f?.weekly?.length) return f.weekly.map((d) => ({ ...d }));
  return cloneWeek();
}

/** Pads the clock boxes and builds the day-keyed object the API expects. */
function availabilityPayload(days: DayRow[]): ApiFieldAvailability {
  const out = {} as ApiFieldAvailability;
  const norm = (t: string) => {
    const [h = '', m = ''] = t.split(':');
    return `${h.padStart(2, '0').slice(0, 2)}:${m.padStart(2, '0').slice(0, 2)}`;
  };

  days.forEach((d, i) => {
    out[DAY_KEYS[i]] = { open: d.open, from: norm(d.from), to: norm(d.to) };
  });
  return out;
}

/* Split / rebuild "HH:MM" clock strings so hour and minute edit in their own box */
const splitTime = (t: string): [string, string] => {
  const [h = '', m = ''] = t.split(':');
  return [h, m];
};

const joinTime = (h: string, m: string) => `${h}:${m}`;

const timeDigits = (v: string) => v.replace(/[^0-9]/g, '').slice(0, 2);

type FieldPayload = {
  name: string;
  type: 'natural' | 'artificial' | 'indoor';
  status: 'active' | 'inactive' | 'maintenance';
  address: string | null;
  capacity: number | null;
  dimensions: string | null;
  has_lighting: boolean;
  locker_rooms: number;
  availability: ApiFieldAvailability;
  notes: string | null;
};

function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return 'Nuk mund të lidhemi me serverin. Kontrollo lidhjen.';
    return error.message;
  }
  return 'Diçka shkoi keq. Provo përsëri.';
}

export default function FushatScreen() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  const router = useRouter();
  const { token, signOut } = useSession();

  const [fields, setFields] = useState<Field[]>([]);
  const [currentId, setCurrentId] = useState(0);
  const [open, setOpen] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [modal, setModal] = useState<null | { mode: 'add' } | { mode: 'edit'; field: Field }>(null);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    getFields(token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const mapped = res.data.map(toField);
        setFields(mapped);
        setCurrentId((id) => (mapped.some((f) => f.id === id) ? id : (mapped[0]?.id ?? 0)));
        setListError(null);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && e.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setListError(errorText(e));
      });

    return () => controller.abort();
  }, [token, router, signOut]);

  const sel = fields.find((f) => f.id === currentId) ?? null;

  const pick = (id: number) => {
    setCurrentId(id);
    setOpen(false);
  };

  const openAdd = () => setModal({ mode: 'add' });

  const openEdit = (f: Field) => setModal({ mode: 'edit', field: f });

  const handleAuthError = (e: unknown) => {
    if (e instanceof ApiError && e.status === 401) {
      signOut();
      router.replace('/login');
      return true;
    }
    return false;
  };

  const removeField = (field: Field) => {
    if (!token) return;
    appAlert(
      'Fshi fushën',
      `A jeni i sigurt që dëshironi të fshini "${field.name}"?`,
      [
        { text: 'Anulo', style: 'cancel' },
        {
          text: 'Fshi',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteField(token, field.id);
              setFields((prev) => {
                const next = prev.filter((f) => f.id !== field.id);
                setCurrentId((id) => (id === field.id ? (next[0]?.id ?? 0) : id));
                return next;
              });
            } catch (e) {
              if (handleAuthError(e)) return;
              appAlert('Nuk u fshi', errorText(e));
            }
          },
        },
      ],
    );
  };

  /** Returns an error message to show in the modal, or null on success. */
  const save = async (p: FieldPayload): Promise<string | null> => {
    if (!modal || !token) return 'Sesioni ka skaduar.';

    try {
      if (modal.mode === 'add') {
        const res = await createField(token, p);
        const nf = toField(res.data);
        setFields((prev) => [...prev, nf]);
        setCurrentId(nf.id);
      } else {
        const res = await updateField(token, modal.field.id, p);
        const nf = toField(res.data);
        setFields((prev) => prev.map((f) => (f.id === nf.id ? nf : f)));
      }
      setModal(null);
      return null;
    } catch (e) {
      if (handleAuthError(e)) return null;
      return errorText(e);
    }
  };

  const detailRows = sel
    ? [
        { label: 'Adresa', value: sel.address ?? '—' },
        { label: 'Kapaciteti', value: sel.capacity != null ? `${sel.capacity} spekt.` : '—' },
        { label: 'Dimensionet', value: sel.dimensions ?? '—' },
        { label: 'Ndriçimi', value: sel.hasLighting ? 'Po' : 'Jo' },
      ]
    : [];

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
                <Text style={styles.title}>Fushat e stërvitjes</Text>
                <Text style={styles.subtitle}>{fields.length} fusha të regjistruara</Text>
              </View>
            </View>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          scrollEnabled={modal === null}
          contentContainerStyle={styles.scroll}
        >
          <View style={styles.colPad}>
            {/* ── Field control row ─────────────────────────────── */}
            <View style={styles.controlRow}>
              <Text style={styles.ctlLabel}>Fusha</Text>
              <Pressable
                onPress={() => setOpen((v) => !v)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.ctlSelect, pressed && styles.pressed]}
              >
                <Text style={styles.ctlSelectText} numberOfLines={1}>
                  {sel ? sel.label : 'Zgjidh…'}
                </Text>
                <MaterialCommunityIcons name="chevron-down" size={I(13)} color={C.grayText} />
              </Pressable>
              <Pressable
                onPress={openAdd}
                accessibilityRole="button"
                style={({ pressed }) => [styles.ctlNew, pressed && styles.pressed]}
              >
                <Text style={styles.ctlNewText} numberOfLines={1}>
                  + Shto fushë
                </Text>
              </Pressable>
            </View>

            {open ? (
              <View style={styles.optBox}>
                {fields.map((f) => {
                  const active = f.id === currentId;
                  return (
                    <Pressable
                      key={f.id}
                      onPress={() => pick(f.id)}
                      accessibilityRole="button"
                      style={[styles.opt, active && styles.optActive]}
                    >
                      <Text
                        style={[styles.optText, active && styles.optTextActive]}
                        numberOfLines={1}
                      >
                        {f.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {/* ── Field detail card ─────────────────────────────── */}
            {sel ? (
              <View style={[styles.card, styles.cardGap]}>
                <View style={styles.fcHead}>
                  <Text style={styles.fcTitle} numberOfLines={1}>
                    {sel.name}
                  </Text>
                  <View style={styles.fcActions}>
                    <Pressable
                      onPress={() => openEdit(sel)}
                      accessibilityRole="button"
                      hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
                      style={({ pressed }) => [styles.editBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.editText} numberOfLines={1}>
                        edit
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => removeField(sel)}
                      accessibilityRole="button"
                      hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
                      style={({ pressed }) => [styles.fshiBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.fshiText} numberOfLines={1}>
                        fshi
                      </Text>
                    </Pressable>
                  </View>
                </View>

                <View style={styles.fcBody}>
                  {detailRows.map((r) => (
                    <View key={r.label} style={styles.detailRow}>
                      <Text style={styles.rowLabel}>{r.label}</Text>
                      <Text style={styles.rowValue}>{r.value}</Text>
                    </View>
                  ))}

                  <View style={styles.avail}>
                    <Text style={styles.availLabel}>Disponueshmëria Javore</Text>
                    <Text style={styles.availValue}>{availabilityFrom(sel.weekly)}</Text>
                  </View>
                </View>
              </View>
            ) : (
              <View style={[styles.card, styles.cardGap]}>
                <Text style={styles.emptyText}>
                  {listError ?? 'Nuk ka fusha të regjistruara.'}
                </Text>
              </View>
            )}
          </View>
        </ScrollView>
      </View>

      {/* Overlay on the SafeAreaView so the blur covers the whole screen */}
      {modal ? (
        <View style={styles.ovWrap}>
          <BlurView style={styles.ovFill} intensity={45} tint="dark" />
          <Pressable
            style={[styles.ovFill, styles.ovDim]}
            onPress={() => setModal(null)}
            accessibilityRole="button"
            accessibilityLabel={tr('Mbylle dritaren')}
          />
          <FieldModal
            mode={modal.mode}
            field={modal.mode === 'edit' ? modal.field : null}
            onClose={() => setModal(null)}
            onSave={save}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/* ------------------------------------------------------------------ */
/* Create / edit field modal                                            */
/* ------------------------------------------------------------------ */

type FieldModalProps = {
  mode: 'add' | 'edit';
  field: Field | null;
  onClose: () => void;
  /** Resolves to an error message to display, or null on success. */
  onSave: (p: FieldPayload) => Promise<string | null>;
};

function FieldModal({ mode, field, onClose, onSave }: FieldModalProps) {
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 24, 360);
  const maxBody = Math.max(300, height - 187);
  const isEdit = mode === 'edit';
  const src = field ?? null;

  const [name, setName] = useState(src?.name ?? '');
  const [lloji, setLloji] = useState<string>(src?.type ?? 'natural');
  const [statusi, setStatusi] = useState<string>(src?.status ?? 'active');
  const [address, setAddress] = useState(src?.address ?? '');
  const [capacity, setCapacity] = useState<string>(
    src?.capacity != null ? String(src.capacity) : '',
  );
  const [dimensions, setDimensions] = useState<string>(src?.dimensions ?? '');
  const [lighting, setLighting] = useState(src?.hasLighting ?? false);
  const [dhoma, setDhoma] = useState<string>(String(src?.lockerRooms ?? 0));
  const [days, setDays] = useState<DayRow[]>(() => initialWeek(src ?? undefined));
  const [notes, setNotes] = useState(src?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const patchDay = (i: number, p: Partial<DayRow>) =>
    setDays((prev) => prev.map((d, idx) => (idx === i ? { ...d, ...p } : d)));

  const capacityOptions = KAPACITETI.map((v) => ({ value: v, label: `${v} spekt.` }));
  if (capacity && !KAPACITETI.includes(capacity)) {
    capacityOptions.unshift({ value: capacity, label: `${capacity} spekt.` });
  }

  const dimensionOptions = DIMENSIONET.map((v) => ({ value: v, label: v }));
  if (dimensions && !DIMENSIONET.includes(dimensions)) {
    dimensionOptions.unshift({ value: dimensions, label: dimensions });
  }

  const dhomaOptions = [...DHOMA];
  if (dhoma !== '0' && dhoma !== '1') {
    dhomaOptions.unshift({ value: dhoma, label: `${dhoma} dhoma` });
  }

  const submit = async () => {
    if (busy) return;
    if (!name.trim() || !address.trim()) {
      setError('Plotëso emrin dhe adresën e fushës.');
      return;
    }

    setBusy(true);
    setError(null);

    const message = await onSave({
      name: name.trim(),
      type: lloji as FieldPayload['type'],
      status: statusi as FieldPayload['status'],
      address: address.trim(),
      capacity: capacity ? Number(capacity) || null : null,
      dimensions: dimensions || null,
      has_lighting: lighting,
      locker_rooms: Number(dhoma) || 0,
      availability: availabilityPayload(days),
      notes: notes.trim() || null,
    });

    setBusy(false);
    if (message) setError(message);
  };

  const title = mode === 'add' ? 'Shto fushë të re' : 'Ndrysho fushën';

  return (
    <View style={[styles.fmCard, { width: cardW }]}>
      <View style={styles.fmHeader}>
        <Text style={styles.fmTitle}>{title}</Text>
      </View>
      <View style={styles.fmDivider} />

      <ScrollView
        style={{ maxHeight: maxBody }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.fmContent}
      >
        {error ? <Text style={styles.fmErr}>{error}</Text> : null}

        <Text style={styles.fmLabel}>Emri i fushës:</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          allowFontScaling={false}
          style={styles.fmInput}
        />

        <View style={styles.fmRowTop}>
          <View style={styles.fmCol}>
            <Text style={styles.fmLabel}>Lloji:</Text>
            <FMSelect value={lloji} options={LLOJI} onChange={setLloji} />
          </View>
          <View style={styles.fmCol}>
            <Text style={styles.fmLabel}>Statusi:</Text>
            <FMSelect value={statusi} options={STATUSI} onChange={setStatusi} />
          </View>
        </View>

        <View style={styles.fmGroup}>
          <Text style={styles.fmLabel}>Adresa:</Text>
          <TextInput
            value={address}
            onChangeText={setAddress}
            allowFontScaling={false}
            style={styles.fmInput}
          />
        </View>

        <View style={styles.fmRowTop}>
          <View style={styles.fmCol}>
            <Text style={styles.fmLabel}>Kapaciteti (spekt.):</Text>
            <FMSelect value={capacity} options={capacityOptions} onChange={setCapacity} />
          </View>
          <View style={styles.fmCol}>
            <Text style={styles.fmLabel}>Dimensionet:</Text>
            <FMSelect
              value={dimensions}
              options={dimensionOptions}
              onChange={setDimensions}
            />
          </View>
        </View>

        <View style={styles.fmRowTop}>
          <View style={styles.fmCol}>
            <Pressable
              onPress={() => setLighting((v) => !v)}
              accessibilityRole="radio"
              accessibilityState={{ checked: lighting }}
              style={({ pressed }) => [styles.fmRadioRow, pressed && styles.pressed]}
            >
              <View style={[styles.fmRadio, lighting && styles.fmRadioOn]}>
                {lighting ? <View style={styles.fmRadioDot} /> : null}
              </View>
              <Text style={styles.fmRadioText}>Ndriçim i instaluar</Text>
            </Pressable>
          </View>
          <View style={styles.fmCol}>
            <Text style={styles.fmLabel}>Dhoma zëvështoreje:</Text>
            <FMSelect value={dhoma} options={dhomaOptions} onChange={setDhoma} />
          </View>
        </View>

        <Text style={[styles.fmLabel, styles.fmAvailLabel]}>Disponueshmëria javore:</Text>
        <WeeklyTable days={days} onPatch={patchDay} />

        <Text style={[styles.fmLabel, styles.fmNotesLabel]}>Shenime:</Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          multiline
          allowFontScaling={false}
          style={styles.fmTextarea}
          textAlignVertical="top"
        />

        <View style={styles.fmActions}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={({ pressed }) => [styles.fmBtn, styles.fmBtnCancel, pressed && styles.pressed]}
          >
            <Text style={styles.fmBtnText}>Anulo</Text>
          </Pressable>
          <Pressable
            onPress={submit}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.fmBtn,
              styles.fmBtnCreate,
              busy && styles.fmBtnBusy,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.fmBtnText}>
              {busy ? '...' : isEdit ? 'Ruaj' : 'Shto'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

type Option = { value: string; label: string };

/* Compact select with an in-flow options list */
function FMSelect({
  value,
  options,
  onChange,
  emptyLabel = '',
}: {
  value: string;
  options: Option[];
  onChange: (v: string) => void;
  emptyLabel?: string;
}) {
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  const [open, setOpen] = useState(false);
  const show = options.find((o) => o.value === value)?.label ?? (value || emptyLabel);
  const isPh = !value;
  return (
    <View>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.fmSel, pressed && styles.pressed]}
      >
        <Text style={[styles.fmSelText, isPh && styles.fmSelPh]} numberOfLines={1}>
          {show}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={I(11)} color={C.chevronText} />
      </Pressable>
      {open ? (
        <View style={styles.fmOpts}>
          {options.map((o) => {
            const active = o.value === value;
            return (
              <Pressable
                key={o.value}
                onPress={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                style={[styles.fmOpt, active && styles.fmOptActive]}
              >
                <Text style={[styles.fmOptText, active && styles.fmOptTextActive]} numberOfLines={1}>
                  {o.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/* Weekly availability table — each time is two clear squares (hour + minute) */
function WeeklyTable({
  days,
  onPatch,
}: {
  days: DayRow[];
  onPatch: (i: number, p: Partial<DayRow>) => void;
}) {
  const C = useAppColors(C_LIGHT);
  const MO = useAppColors(MO_LIGHT);
  const styles = useMemo(() => createStyles(C, MO), [C, MO]);
  const fromParts = days.map((d) => splitTime(d.from));
  const toParts = days.map((d) => splitTime(d.to));
  return (
    <View style={styles.fmTable}>
      <View style={styles.fmTrHead}>
        <Text style={[styles.fmTh, styles.fmDayL]}>Dita</Text>
        <Text style={[styles.fmTh, styles.fmTimeL]}>Nga</Text>
        <Text style={[styles.fmTh, styles.fmTimeL]}>Deri</Text>
        <Text style={[styles.fmTh, styles.fmOpenL]}>Hapur</Text>
      </View>
      {days.map((d, i) => {
        const [fh, fm] = fromParts[i];
        const [th, tm] = toParts[i];
        return (
          <View key={d.name} style={[styles.fmTr, i > 0 && styles.fmTrBorder]}>
            <Text style={[styles.fmTd, styles.fmDayL, styles.fmDayName]} numberOfLines={1}>
              {d.name}
            </Text>
            <View style={styles.fmTimeCol}>
              <View style={styles.fmClock}>
                <TextInput
                  value={fh}
                  onChangeText={(v) => onPatch(i, { from: joinTime(timeDigits(v), fm) })}
                  maxLength={2}
                  keyboardType="number-pad"
                  allowFontScaling={false}
                  style={styles.fmTimeBox}
                />
                <Text style={styles.fmClockColon}>:</Text>
                <TextInput
                  value={fm}
                  onChangeText={(v) => onPatch(i, { from: joinTime(fh, timeDigits(v)) })}
                  maxLength={2}
                  keyboardType="number-pad"
                  allowFontScaling={false}
                  style={styles.fmTimeBox}
                />
              </View>
            </View>
            <View style={styles.fmTimeCol}>
              <View style={styles.fmClock}>
                <TextInput
                  value={th}
                  onChangeText={(v) => onPatch(i, { to: joinTime(timeDigits(v), tm) })}
                  maxLength={2}
                  keyboardType="number-pad"
                  allowFontScaling={false}
                  style={styles.fmTimeBox}
                />
                <Text style={styles.fmClockColon}>:</Text>
                <TextInput
                  value={tm}
                  onChangeText={(v) => onPatch(i, { to: joinTime(th, timeDigits(v)) })}
                  maxLength={2}
                  keyboardType="number-pad"
                  allowFontScaling={false}
                  style={styles.fmTimeBox}
                />
              </View>
            </View>
            <View style={styles.fmOpenCol}>
              <Pressable
                onPress={() => onPatch(i, { open: !d.open })}
                accessibilityRole="switch"
                accessibilityState={{ checked: d.open }}
                style={({ pressed }) => [styles.fmCircleHit, pressed && styles.pressed]}
              >
                <View style={[styles.fmCircle, d.open && styles.fmCircleOn]} />
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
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
      paddingBottom: 18,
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
      fontSize: 13,
      lineHeight: 17,
      color: C.grayText,
      marginTop: 1,
    },

    scroll: {
      paddingBottom: 220,
    },

    /* Field control row */
    controlRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 20,
    },

    ctlLabel: {
      fontFamily: Fonts.body,
      fontSize: 12,
      color: C.textText,
      marginRight: 6,
    },

    ctlSelect: {
      width: 178,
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
      marginRight: 4,
    },

    ctlNew: {
      width: 104,
      height: 44,
      marginLeft: 'auto',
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
      color: C.mintTextText,
    },

    optBox: {
      marginTop: 4,
      marginBottom: 14,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: C.selectBorderBorder,
      borderRadius: 8,
      overflow: 'hidden',
    },

    opt: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 12,
    },

    optActive: {
      backgroundColor: 'rgba(5, 168, 90, 0.10)',
    },

    optText: {
      fontFamily: Fonts.body,
      fontSize: 13,
      lineHeight: 18,
      color: C.textText,
    },

    optTextActive: {
      fontFamily: Fonts.bodyBold,
      color: C.greenText,
    },

    /* Field detail card */
    card: {
      backgroundColor: C.cardFill,
      borderWidth: 2,
      borderColor: C.borderBorder,
      borderRadius: 8,
    },

    cardGap: {
      marginTop: 0,
    },

    fcHead: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 13,
      borderBottomWidth: 1,
      borderBottomColor: C.headLineBorder,
    },

    fcTitle: {
      flex: 1,
      fontFamily: Fonts.bodyBold,
      fontSize: 16,
      lineHeight: 20,
      color: C.textText,
      marginRight: 10,
    },

    fcActions: {
      flexDirection: 'row',
      gap: 7,
    },

    editBtn: {
      height: 34,
      paddingHorizontal: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: C.blackBorder,
      borderRadius: 8,
    },

    editText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 12,
      lineHeight: 16,
      color: C.editTextText,
    },

    fshiBtn: {
      height: 34,
      paddingHorizontal: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: C.redBorder,
      borderRadius: 8,
    },

    fshiText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 12,
      lineHeight: 16,
      color: C.redText,
    },

    fcBody: {
      paddingHorizontal: 16,
      paddingTop: 15,
      paddingBottom: 18,
    },

    detailRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      minHeight: 30,
    },

    rowLabel: {
      width: 118,
      fontFamily: Fonts.body,
      fontSize: 12,
      color: C.labelText,
      lineHeight: 18,
      paddingTop: 1,
    },

    rowValue: {
      flex: 1,
      fontFamily: Fonts.bodyMedium,
      fontSize: 12,
      color: C.valueText,
      lineHeight: 18,
      paddingTop: 1,
      textAlign: 'right',
    },

    avail: {
      marginTop: 22,
    },

    availLabel: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      color: C.labelText,
      marginBottom: 4,
    },

    availValue: {
      fontFamily: Fonts.body,
      fontSize: 12,
      color: C.labelText,
    },

    emptyText: {
      fontFamily: Fonts.body,
      fontSize: 13,
      color: C.grayText,
      textAlign: 'center',
      paddingVertical: 18,
    },

    pressed: {
      opacity: 0.5,
    },

    /* ── Overlay (full-screen blur + dim + centered card) ───── */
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

    /* ── Create/edit field modal ────────────────────────────── */
    fmCard: {
      marginTop: 116,
      alignSelf: 'center',
      backgroundColor: MO.cardFill,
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

    fmHeader: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },

    fmTitle: {
      fontFamily: Fonts.bodyBold,
      fontSize: 20,
      lineHeight: 24,
      color: MO.titleText,
    },

    fmDivider: {
      height: 1,
      backgroundColor: MO.dividerFill,
    },

    fmContent: {
      paddingHorizontal: 15,
      paddingTop: 9,
      paddingBottom: 15,
    },

    fmErr: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 15,
      color: MO.errText,
      marginBottom: 8,
    },

    fmLabel: {
      fontFamily: Fonts.body,
      fontSize: 11.5,
      lineHeight: 15,
      color: MO.subText,
      marginBottom: 4,
    },

    fmInput: {
      height: 44,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 0,
      fontSize: 14,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    fmGroup: {
      marginTop: 10,
    },

    fmRowTop: {
      marginTop: 10,
      flexDirection: 'row',
      gap: 8,
    },

    fmCol: {
      flex: 1,
    },

    fmSel: {
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 10,
      paddingHorizontal: 12,
    },

    fmSelText: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: 13.5,
      lineHeight: 18,
      color: MO.textText,
      marginRight: 3,
    },

    fmSelPh: {
      color: MO.phText,
    },

    fmOpts: {
      marginTop: 2,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 10,
      overflow: 'hidden',
    },

    fmOpt: {
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: 10,
    },

    fmOptActive: {
      backgroundColor: 'rgba(22,165,29,0.10)',
    },

    fmOptText: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: MO.textText,
    },

    fmOptTextActive: {
      fontFamily: Fonts.bodyBold,
      color: MO.createText,
    },

    fmRadioRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 40,
    },

    fmRadio: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 1,
      borderColor: '#999999',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 6,
    },

    fmRadioOn: {
      borderColor: MO.greenBorder,
    },

    fmRadioDot: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
      backgroundColor: MO.greenFill,
    },

    fmRadioText: {
      fontFamily: Fonts.body,
      fontSize: 12,
      lineHeight: 16,
      color: MO.radioText,
    },

    fmAvailLabel: {
      marginTop: 12,
    },

    /* Weekly schedule table */
    fmTable: {
      marginTop: 6,
      borderWidth: 1,
      borderColor: MO.tableBorderBorder,
      borderRadius: 5,
      overflow: 'hidden',
      backgroundColor: MO.rowBgFill,
    },

    fmTrHead: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 44,
      backgroundColor: MO.tableHeadFill,
    },

    fmTh: {
      fontFamily: Fonts.bodyMedium,
      fontSize: 11,
      color: MO.thText,
    },

    fmTr: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 44,
      backgroundColor: MO.rowBgFill,
    },

    fmTrBorder: {
      borderTopWidth: 1,
      borderTopColor: MO.rowLineBorder,
    },

    fmTd: {
      fontFamily: Fonts.body,
      fontSize: 10.5,
      color: MO.tdText,
    },

    fmDayL: {
      width: 74,
      paddingLeft: 10,
    },

    fmTimeL: {
      width: 66,
      textAlign: 'center',
    },

    fmOpenL: {
      flex: 1,
      textAlign: 'center',
    },

    fmDayName: {
      fontSize: 11,
      lineHeight: 14,
    },

    fmTimeCol: {
      width: 66,
      alignItems: 'center',
      justifyContent: 'center',
    },

    fmClock: {
      flexDirection: 'row',
      alignItems: 'center',
    },

    fmTimeBox: {
      width: 30,
      height: 36,
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: '#6C8FA6',
      borderRadius: 6,
      paddingHorizontal: 0,
      paddingVertical: 0,
      textAlign: 'center',
      fontSize: 12,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    fmClockColon: {
      fontFamily: Fonts.body,
      fontSize: 11,
      color: C.subText,
      marginHorizontal: 1,
    },

    fmOpenCol: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },

    fmCircleHit: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },

    fmCircle: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 1,
      borderColor: MO.closedBorder,
      backgroundColor: MO.cardFill,
    },

    fmCircleOn: {
      backgroundColor: MO.greenFill,
      borderColor: MO.greenBorder,
    },

    fmNotesLabel: {
      marginTop: 14,
    },

    fmTextarea: {
      height: 84,
      backgroundColor: MO.inputBgFill,
      borderWidth: 1,
      borderColor: MO.inputBorderBorder,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 9,
      fontSize: 14,
      fontFamily: Fonts.body,
      color: MO.textText,
    },

    fmActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 9,
      marginTop: 12,
    },

    fmBtn: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
    },

    fmBtnCancel: {
      width: 88,
      backgroundColor: MO.cancelFill,
    },

    fmBtnCreate: {
      width: 104,
      backgroundColor: MO.createFill,
    },

    fmBtnBusy: {
      opacity: 0.6,
    },

    fmBtnText: {
      fontFamily: Fonts.bodyMedium,
      fontSize: 13,
      lineHeight: 18,
      color: MO.whiteText,
    },
  }),
);
