import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/dashboard/dashboard-text';
import { PlayerForm } from '@/components/players/player-form';
import { Fonts } from '@/constants/theme';
import { ApiError } from '@/lib/api/errors';
import { getPlayer } from '@/lib/api/players';
import type { ApiPlayer } from '@/lib/api/types';
import { useAppColors } from '@/lib/app-theme';
import { useSession } from '@/lib/session';
import { useLanguage } from '@/lib/i18n';

/**
 * Edito lojtarin — same form as registration, titled with the player's name.
 * Loads the player with `GET /players/{id}` and hands it to the shared form in
 * edit mode.
 */

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
}

const C_LIGHT = {
  error: '#52645A',
  green: '#2E7D5B',
  text: '#17251E',
};

export default function EditPlayerScreen() {
  const { tr } = useLanguage();
  const router = useRouter();
  const { token, signOut } = useSession();
  const C = useAppColors(C_LIGHT);

  const params = useLocalSearchParams<{ id?: string; name?: string; team?: string; nr?: string }>();

  const id = params.id ? Number(params.id) : null;
  const hasId = id != null && !Number.isNaN(id);

  const [player, setPlayer] = useState<ApiPlayer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token || !hasId || id == null) return;
    const controller = new AbortController();

    getPlayer(token, id, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setError(null);
        setPlayer(res.data);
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
            : 'Lojtari nuk mund të ngarkohet.',
        );
      });

    return () => controller.abort();
  }, [token, hasId, id, signOut, router, attempt]);

  if (!hasId) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.center}>
          <Text style={[styles.errorText, { color: C.errorText }]}>Lojtari nuk u gjet.</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.center}>
          <Text style={[styles.errorText, { color: C.errorText }]}>{error}</Text>
          <Pressable
            onPress={() => {
              setError(null);
              setAttempt((n) => n + 1);
            }}
            accessibilityRole="button"
            accessibilityLabel={tr('Provo përsëri')}
            style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
          >
            <Text style={[styles.retryText, { color: C.greenText }]}>Provo përsëri</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!player) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.center}>
          <ActivityIndicator color={C.greenText} />
        </View>
      </SafeAreaView>
    );
  }

  const name = player.name ?? params.name ?? '—';
  const team = player.team?.name ?? params.team ?? '—';
  const nr = player.jersey_number != null ? String(player.jersey_number) : params.nr ?? '—';

  return (
    <PlayerForm
      title={name}
      subtitle={`${team} *Nr.${nr}`}
      avatarInitials={initialsOf(name)}
      player={player}
      mode="edit"
    />
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },

  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 14,
  },

  errorText: {
    fontFamily: Fonts.body,
    fontSize: 14,
    textAlign: 'center',
  },

  retry: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(46,125,91,0.5)',
  },

  retryText: {
    fontFamily: Fonts.bodySemiBold,
    fontSize: 13,
  },

  pressed: {
    opacity: 0.7,
  },
});
