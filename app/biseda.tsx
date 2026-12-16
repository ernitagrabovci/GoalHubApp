import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { BlurView } from 'expo-blur';
import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import {
  useCallback,
  useRef,
  useState,
} from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { Fonts } from '@/constants/theme';
import { ApiError } from '@/lib/api/errors';
import {
  deleteMessage,
  getGroupThread,
  getThread,
  reactToMessage,
  sendGroupMessage,
  sendMessage,
  updateMessage,
} from '@/lib/api/messages';
import type { ApiMessage } from '@/lib/api/types';
import { I, scaled } from '@/lib/responsive';
import { useSession } from '@/lib/session';
import { useAppColors, usePaletteStyles, type AppColorsOf } from '@/lib/app-theme';
import { useGlass } from '@/lib/glass';
import { TextInput } from '@/components/ui/translated-text-input';
import { appAlert } from '@/lib/app-alert';
import { useLanguage } from '@/lib/i18n';

/**
 * A single conversation — opened by tapping a row on the Mesazhet page.
 *
 * The thread sits in the same framed blue pane the list uses, one white
 * bubble per message with the time and delivery ticks just outside it.
 * Tapping a bubble lifts it and unfolds the reaction / action bar beneath,
 * the way WhatsApp does — no modal.
 */

const C_LIGHT = {
  glassVeil: 'rgba(245,245,245,0.30)',
  page: '#F7F9F8',
  line: 'rgba(0,0,0,0.025)',

  text: '#17251E',
  gray: '#52645A',
  ghost: '#A8A8A8',

  frame: '#DCE5DF',
  cardBg: '#EFF6FF',

  blue: '#2F80ED',
  green: '#2E7D5B',
  red: '#B91C1C',
  white: '#FFFFFF',
};

/** Read = blue double tick; still in flight = the same shape, greyed. */
const TICKS = (C: AppColorsOf<typeof C_LIGHT>) => ({
  read: { icon: 'check-all' as const, color: C.blueText },
  delivered: { icon: 'check-all' as const, color: '#B4B4B4' },
});

type Status = keyof ReturnType<typeof TICKS>;

type Msg = {
  id: string;
  text: string;
  time: string;
  mine: boolean;
  status?: Status;
  /** Who wrote it — group bubbles name the sender above the text. */
  sender?: string | null;
  /** The leading reaction tally; the API groups them by emoji. */
  reaction?: string;
  reactionCount?: number;
  deleted?: boolean;
};

/** The API's message shape, read into the bubble the thread renders. */
function toMsg(m: ApiMessage): Msg {
  return {
    id: String(m.id),
    text: m.body,
    time: m.time,
    mine: m.mine,
    status: m.mine ? (m.read ? 'read' : 'delivered') : undefined,
    sender: m.sender,
    reaction: m.reactions[0]?.reaction,
    reactionCount: m.reactions[0]?.count,
    deleted: m.deleted,
  };
}

const EMOJI = ['👍', '❤️', '😂', '😮', '😢', '👏'];

const DELETED_TEXT = 'Ky mesazh është fshirë';

/**
 * The frost drawn over every part of the page but the focused message.
 * Sits below it in the stack, so the tapped bubble stays crisp on top.
 */
function Veil() {
  const glass = useGlass();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  return (
    <BlurView pointerEvents="none" intensity={14} tint={glass.tint} style={styles.veil} />
  );
}

export default function ConversationScreen() {
  const { id, type } = useLocalSearchParams<{ id?: string; type?: string }>();
  /* Remounts per conversation, so a new thread starts with clean state. */
  return <Conversation key={`${type ?? 'dm'}-${id ?? ''}`} />;
}

function Conversation() {
  const { tr } = useLanguage();
  const C = useAppColors(C_LIGHT);
  const styles = usePaletteStyles(createStyles, C);
  const router = useRouter();
  const { token, signOut } = useSession();

  const { id, type, name, initials } = useLocalSearchParams<{
    id?: string;
    type?: string;
    name?: string;
    initials?: string;
  }>();

  const peerId = id ? Number(id) : null;
  const isGroup = type === 'group';

  const [msgs, setMsgs] = useState<Msg[]>([]);
  /* The bubble whose action bar is unfolded — also the target of its actions. */
  const [selected, setSelected] = useState<string | null>(null);
  const [composer, setComposer] = useState('');
  const [sending, setSending] = useState(false);
  /* Inline edit replaces the bubble text until saved or cancelled. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  /* Highest id drawn, so each poll asks only for what is newer. */
  const lastId = useRef(0);
  /* A poll already in flight; a slow one must not overlap the next tick. */
  const polling = useRef(false);
  /* New messages only pull the thread down while it is already at the end. */
  const atBottom = useRef(true);
  const threadRef = useRef<ScrollViewInstance>(null);

  /* Merges a polled batch: edits/deletes/reacts replace their bubbles, the
     partner's reads flip our ticks, and anything new is appended. */
  const merge = useCallback(
    (
      res: { messages: ApiMessage[]; updates: ApiMessage[] },
      readIds: number[],
    ) => {
      /* The opening load always lands at the newest message. */
      if (lastId.current === 0) atBottom.current = true;

      const updated = new Map(res.updates.map((m) => [String(m.id), toMsg(m)]));
      const reads = new Set(readIds.map(String));

      setMsgs((prev) => {
        let next = prev;
        if (updated.size) next = next.map((m) => updated.get(m.id) ?? m);
        if (reads.size) {
          next = next.map((m) =>
            m.mine && reads.has(m.id) ? { ...m, status: 'read' as const } : m
          );
        }

        const known = new Set(next.map((m) => m.id));
        const fresh = res.messages.map(toMsg).filter((m) => !known.has(m.id));
        return fresh.length ? [...next, ...fresh] : next;
      });

      const newest = res.messages.reduce((max, m) => Math.max(max, m.id), 0);
      if (newest > lastId.current) lastId.current = newest;
    },
    []
  );

  useFocusEffect(
    useCallback(() => {
      if (!token || !peerId || Number.isNaN(peerId)) return;
      const controller = new AbortController();

      const poll = () => {
        if (polling.current || controller.signal.aborted) return;
        polling.current = true;

        const after = lastId.current || undefined;
        const requestThread = isGroup
          ? getGroupThread(token, peerId, controller.signal, after)
          : getThread(token, peerId, controller.signal, after);

        requestThread
          .then((res) => {
            if (controller.signal.aborted) return;
            merge(res, 'read_ids' in res ? res.read_ids : []);
          })
          .catch((e) => {
            if (controller.signal.aborted) return;
            if (e instanceof ApiError && e.status === 401) {
              signOut();
              router.replace('/login');
            }
          })
          .finally(() => {
            polling.current = false;
          });
      };

      poll();
      const timer = setInterval(poll, 3000);
      return () => {
        controller.abort();
        clearInterval(timer);
      };
    }, [token, peerId, isGroup, router, signOut, merge])
  );

  const send = () => {
    const body = composer.trim();
    if (!body || !token || !peerId || sending) return;

    setSending(true);
    setComposer('');

    const post = isGroup
      ? sendGroupMessage(token, peerId, body)
      : sendMessage(token, peerId, body);

    post
      .then((res) => {
        const msg = toMsg(res.message);
        if (res.message.id > lastId.current) lastId.current = res.message.id;
        setMsgs((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        requestAnimationFrame(() => threadRef.current?.scrollToEnd({ animated: true }));
      })
      .catch((e) => {
        /* Put the text back, unless the user has already typed something new. */
        setComposer((prev) => prev || body);
        fail(e);
      })
      .finally(() => setSending(false));
  };

  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.status === 401) {
      signOut();
      router.replace('/login');
      return;
    }
    appAlert(
      'Veprimi dështoi',
      e instanceof ApiError && e.status !== 0
        ? e.message
        : 'Nuk mund të lidhemi me serverin. Kontrollo lidhjen.',
    );
  };

  /* The API groups reactions by emoji, so the bubble shows the leading tally. */
  const applyReactions = (id: string, reactions: ApiMessage['reactions']) =>
    setMsgs((prev) =>
      prev.map((m) =>
        m.id === id
          ? {
              ...m,
              reaction: reactions[0]?.reaction,
              reactionCount: reactions[0]?.count,
            }
          : m
      )
    );

  const pickReaction = (msg: Msg, emoji: string) => {
    if (!token) return;
    setSelected(null);

    reactToMessage(token, Number(msg.id), emoji)
      .then((res) => applyReactions(String(res.id), res.reactions))
      .catch(fail);
  };

  const removeMsg = (msg: Msg) => {
    if (!token) return;

    appAlert('Fshij mesazhin', 'Ky mesazh do të fshihet për të gjithë.', [
      { text: 'Anulo', style: 'cancel' },
      {
        text: 'Fshij',
        style: 'destructive',
        onPress: () => {
          setSelected(null);
          deleteMessage(token, Number(msg.id))
            .then(() =>
              setMsgs((prev) =>
                prev.map((m) =>
                  m.id === msg.id
                    ? {
                        ...m,
                        text: '',
                        deleted: true,
                        reaction: undefined,
                        reactionCount: undefined,
                      }
                    : m
                )
              )
            )
            .catch(fail);
        },
      },
    ]);
  };

  const startEdit = (msg: Msg) => {
    setSelected(null);
    setEditingId(msg.id);
    setEditText(msg.text);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText('');
  };

  const saveEdit = () => {
    const body = editText.trim();
    if (!token || !editingId) return;
    if (!body) {
      appAlert('Mesazhi është bosh', 'Shkruaj tekstin e mesazhit para se ta ruash.');
      return;
    }

    updateMessage(token, Number(editingId), body)
      .then((res) => {
        const updated = res.message;
        setMsgs((prev) =>
          prev.map((m) =>
            m.id === String(updated.id)
              ? {
                  ...m,
                  text: updated.body,
                  reaction: updated.reactions[0]?.reaction,
                  reactionCount: updated.reactions[0]?.count,
                }
              : m
          )
        );
        cancelEdit();
      })
      .catch(fail);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>

      <KeyboardAvoidingView
        style={styles.canvas}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Pinned header — back arrow, then who you are talking to */}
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

              <View style={styles.peer}>
                <View style={styles.peerAvatar}>
                  <Text style={styles.peerInitials}>{initials ?? '—'}</Text>
                </View>
                <Text style={styles.peerName} numberOfLines={1}>
                  {name ?? '—'}
                </Text>
              </View>
            </View>
          </View>

          {selected ? <Veil /> : null}
        </View>

        <View style={[styles.colPad, styles.fill]}>
          {/* ── Thread ────────────────────────────────────────── */}
          <Pressable style={styles.thread} onPress={() => setSelected(null)}>
            <ScrollView
              ref={threadRef}
              showsVerticalScrollIndicator={false}
              bounces={false}
              contentContainerStyle={styles.threadInner}
              scrollEventThrottle={16}
              onScroll={(e) => {
                const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
                atBottom.current =
                  contentOffset.y + layoutMeasurement.height >= contentSize.height - 48;
              }}
              onContentSizeChange={() => {
                if (atBottom.current) threadRef.current?.scrollToEnd({ animated: false });
              }}
            >
              {msgs.map((msg) => {
                const tick = msg.status ? TICKS(C)[msg.status] : null;
                const isSelected = selected === msg.id;

                return (
                  <View
                    key={msg.id}
                    style={[
                      styles.msg,
                      msg.mine ? styles.msgMine : styles.msgTheirs,
                      isSelected && styles.msgLifted,
                    ]}
                  >
                    <Pressable
                      onPress={() => setSelected(isSelected ? null : msg.id)}
                      disabled={!!msg.deleted || editingId === msg.id}
                      accessibilityRole="button"
                      accessibilityLabel={tr(`Mesazhi: ${msg.text}`)}
                      style={[
                        styles.bubble,
                        msg.mine ? styles.bubbleMine : styles.bubbleTheirs,
                        isSelected && styles.bubbleActive,
                      ]}
                    >
                      {editingId === msg.id ? (
                        <>
                          <TextInput
                            style={styles.editInput}
                            value={editText}
                            onChangeText={setEditText}
                            autoFocus
                            multiline
                          />
                          <View style={styles.editActions}>
                            <Pressable
                              onPress={cancelEdit}
                              accessibilityRole="button"
                              accessibilityLabel={tr('Anulo ndryshimin')}
                              hitSlop={10}
                            >
                              <Text style={styles.barBtnText}>Anulo</Text>
                            </Pressable>
                            <Pressable
                              onPress={saveEdit}
                              accessibilityRole="button"
                              accessibilityLabel={tr('Ruaj ndryshimin')}
                              hitSlop={10}
                            >
                              <Text style={[styles.barBtnText, styles.barBtnSave]}>Ruaj</Text>
                            </Pressable>
                          </View>
                        </>
                      ) : (
                        <>
                          {isGroup && !msg.mine && !msg.deleted && msg.sender ? (
                            <Text style={styles.senderName}>{msg.sender}</Text>
                          ) : null}
                          <Text style={msg.deleted ? styles.deletedText : styles.msgText}>
                            {msg.deleted ? DELETED_TEXT : msg.text}
                          </Text>
                        </>
                      )}

                      {msg.reaction ? (
                        <View
                          style={[
                            styles.reaction,
                            msg.mine ? styles.reactionMine : styles.reactionTheirs,
                          ]}
                        >
                          <Text style={styles.reactionEmoji}>
                            {msg.reaction}
                            {msg.reactionCount && msg.reactionCount > 1
                              ? ` ${msg.reactionCount}`
                              : ''}
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>

                    {/* Unfolds under the tapped bubble, on its own side. */}
                    {isSelected ? (
                      <View style={styles.picker}>
                        <View style={styles.pickerRow}>
                          {EMOJI.map((emoji) => (
                            <Pressable
                              key={emoji}
                              onPress={() => pickReaction(msg, emoji)}
                              accessibilityRole="button"
                              accessibilityLabel={tr(`Reagim ${emoji}`)}
                              hitSlop={{ top: 4, bottom: 4 }}
                              style={({ pressed }) => [styles.emojiBtn, pressed && styles.pressed]}
                            >
                              <Text style={styles.emoji}>{emoji}</Text>
                            </Pressable>
                          ))}
                        </View>

                        {msg.mine ? (
                          <View style={styles.pickerActions}>
                            <Pressable
                              onPress={() => startEdit(msg)}
                              accessibilityRole="button"
                              accessibilityLabel={tr('Ndrysho mesazhin')}
                              hitSlop={{ top: 7, bottom: 7 }}
                              style={({ pressed }) => [styles.barBtn, pressed && styles.pressed]}
                            >
                              <Text style={styles.barBtnText}>Ndrysho</Text>
                            </Pressable>
                            <Pressable
                              onPress={() => removeMsg(msg)}
                              accessibilityRole="button"
                              accessibilityLabel={tr('Fshij mesazhin')}
                              hitSlop={{ top: 7, bottom: 7 }}
                              style={({ pressed }) => [styles.barBtn, pressed && styles.pressed]}
                            >
                              <Text style={[styles.barBtnText, styles.barBtnDanger]}>Fshij</Text>
                            </Pressable>
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    {/* Time and delivery state sit outside the bubble. */}
                    <View style={[styles.meta, msg.reaction ? styles.metaReacted : null]}>
                      <Text style={styles.metaTime}>{msg.time}</Text>
                      {tick ? (
                        <MaterialCommunityIcons name={tick.icon} size={I(13)} color={tick.color} />
                      ) : null}
                    </View>
                  </View>
                );
              })}

              {/* Frosts the whole thread; the focused bubble rides above it. */}
              {selected ? <Veil /> : null}
            </ScrollView>
          </Pressable>

          {/* ── Composer ──────────────────────────────────────── */}
          <View style={styles.composer}>
            <TextInput
              style={styles.input}
              placeholder="Sheno mesazhin ..."
              placeholderTextColor={C.ghostText}
              value={composer}
              onChangeText={setComposer}
            />
            <Pressable
              onPress={send}
              disabled={sending}
              accessibilityRole="button"
              accessibilityLabel={tr('Dërgo mesazhin')}
              style={({ pressed }) => [
                styles.sendBtn,
                sending && styles.sendOff,
                pressed && styles.pressed,
              ]}
            >
              <MaterialCommunityIcons name="arrow-right" size={I(21)} color={C.whiteText} />
            </Pressable>

            {selected ? <Veil /> : null}
          </View>
        </View>
      </KeyboardAvoidingView>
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

    /* Lets the thread grow into whatever the header and composer leave. */
    fill: {
      flex: 1,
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
      paddingRight: 6,
    },

    /* Avatar then name, side by side, trailing the back arrow. */
    peer: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
    },

    peerAvatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: C.greenFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    peerInitials: {
      fontFamily: Fonts.bodyBold,
      fontSize: 13,
      letterSpacing: 0.4,
      color: C.whiteText,
    },

    peerName: {
      flex: 1,
      fontFamily: Fonts.bodyBold,
      fontSize: 15,
      lineHeight: 19,
      color: C.textText,
    },

    /* ── Thread ──────────────────────────────────────────────── */
    /* The bottom margin shortens the pane without nudging the composer. */
    thread: {
      flex: 1,
      marginBottom: 4,
      backgroundColor: C.cardBgFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 14,
      overflow: 'hidden',
    },

    /* Messages start at the top of the pane, WhatsApp-style. */
    threadInner: {
      flexGrow: 1,
      justifyContent: 'flex-start',
      paddingHorizontal: 9,
      paddingVertical: 9,
      gap: 7,
    },

    /* Frosts the pane while one message is focused. */
    veil: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 2,
      backgroundColor: C.glassVeilFill,
    },

    /* Above the veil, so the tapped bubble stays sharp. */
    msgLifted: {
      zIndex: 3,
    },

    /* Bubble over its meta line, both hugging the sender's side. */
    msg: {
      maxWidth: '80%',
      gap: 2,
    },

    msgMine: {
      alignSelf: 'flex-end',
      alignItems: 'flex-end',
    },

    msgTheirs: {
      alignSelf: 'flex-start',
      alignItems: 'flex-start',
    },

    /* White bubble, hairline rim, and one squared-off bottom corner on the
       sender's side so the tail reads as coming from them. */
    bubble: {
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 14,
      paddingHorizontal: 11,
      paddingVertical: 7,
    },

    bubbleMine: {
      borderBottomRightRadius: 0,
    },

    bubbleTheirs: {
      borderBottomLeftRadius: 0,
    },

    /* The tapped bubble swells and lifts away from the rest of the thread. */
    bubbleActive: {
      transform: [{ scale: 1.05 }],
      zIndex: 2,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.16,
      shadowRadius: 8,
      elevation: 4,
    },

    msgText: {
      fontFamily: Fonts.body,
      fontSize: 13,
      lineHeight: 18,
      color: C.textText,
    },

    /* Names the writer above a group bubble, the way chat apps do. */
    senderName: {
      fontFamily: Fonts.bodyBold,
      fontSize: 10.5,
      lineHeight: 14,
      color: C.greenText,
      marginBottom: 1,
    },

    deletedText: {
      fontFamily: Fonts.body,
      fontSize: 13,
      lineHeight: 18,
      color: C.grayText,
    },

    editInput: {
      minWidth: 150,
      fontFamily: Fonts.body,
      fontSize: 13,
      lineHeight: 18,
      color: C.textText,
      padding: 0,
    },

    editActions: {
      flexDirection: 'row',
      gap: 6,
      marginTop: 2,
    },

    /* Hangs off the bubble's bottom corner, the way chat reactions do. */
    reaction: {
      position: 'absolute',
      bottom: -10,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 10,
      paddingHorizontal: 5,
      paddingVertical: 1,
    },

    reactionMine: {
      right: -6,
    },

    reactionTheirs: {
      left: -6,
    },

    reactionEmoji: {
      fontSize: 11,
      lineHeight: 15,
    },

    /* ── Unfolded action bar ─────────────────────────────────── */
    picker: {
      marginTop: 9,
      gap: 6,
    },

    pickerRow: {
      flexDirection: 'row',
      gap: 3,
      backgroundColor: C.whiteFill,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 20,
      paddingHorizontal: 5,
      paddingVertical: 4,
    },

    emojiBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },

    emoji: {
      fontSize: 16,
      lineHeight: 20,
    },

    pickerActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignSelf: 'stretch',
      gap: 6,
    },

    barBtn: {
      height: 30,
      paddingHorizontal: 10,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 6,
    },

    barBtnText: {
      fontFamily: Fonts.bodySemiBold,
      fontSize: 11.5,
      lineHeight: 15,
      color: C.textText,
    },

    barBtnDanger: {
      color: C.redText,
    },

    barBtnSave: {
      color: C.greenText,
    },

    meta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 3,
    },

    /* Clears the reaction chip overhanging the bubble. */
    metaReacted: {
      marginTop: 9,
    },

    metaTime: {
      fontFamily: Fonts.body,
      fontSize: 10.5,
      lineHeight: 13,
      color: C.grayText,
    },

    /* ── Composer ────────────────────────────────────────────── */
    composer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 6,
      paddingBottom: 64,
    },

    /* Unfilled, so the canvas grid runs straight through the field. */
    input: {
      flex: 1,
      height: 44,
      borderWidth: 1,
      borderColor: C.frameBorder,
      borderRadius: 8,
      paddingHorizontal: 14,
      fontFamily: Fonts.body,
      fontSize: 13,
      color: C.textText,
    },

    sendBtn: {
      width: 44,
      height: 44,
      borderRadius: 8,
      backgroundColor: C.greenFill,
      alignItems: 'center',
      justifyContent: 'center',
    },

    sendOff: {
      opacity: 0.6,
    },

    pressed: {
      opacity: 0.5,
    },
  }),
);
