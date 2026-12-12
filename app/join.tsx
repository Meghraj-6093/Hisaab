import { useAuth } from '@clerk/expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
import { dbErrorText, proFeatureFromError, type ProFeature } from '@/lib/errors';
import { setPendingJoinCode, useGuard } from '@/lib/guard';
import { extractInviteCode, INVITE_CODE_RE } from '@/lib/ids';
import { useJoinRoom } from '@/lib/mutations';
import { useRoomPreview } from '@/lib/queries';
import { makeJoinStyles } from '@/styles/join';
import { colors } from '@/styles/theme';

export default function JoinScreen() {
  const scheme = useColorScheme();
  const c = scheme === 'dark' ? colors.dark : colors.light;
  const styles = useMemo(() => makeJoinStyles(c), [c]);

  const { isLoaded, isSignedIn } = useAuth();
  const params = useLocalSearchParams<{ code?: string }>();
  const paramCode = typeof params.code === 'string' ? extractInviteCode(params.code) : '';

  useEffect(() => {
    if (isLoaded && !isSignedIn && paramCode) {
      setPendingJoinCode(paramCode);
    }
  }, [isLoaded, isSignedIn, paramCode]);

  const { ready } = useGuard();
  const router = useRouter();

  const [code, setCode] = useState(paramCode);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [upsellFeature, setUpsellFeature] = useState<ProFeature | null>(null);

  useEffect(() => {
    if (paramCode) {
      setCode(paramCode);
    }
  }, [paramCode]);

  const validCode = INVITE_CODE_RE.test(code);
  const {
    data: preview,
    isLoading: previewLoading,
    error: previewError,
  } = useRoomPreview(code);
  const joinRoom = useJoinRoom();

  async function handleJoin() {
    if (!validCode || !preview || joinRoom.isPending) return;
    setJoinError(null);
    try {
      const roomId = await joinRoom.mutateAsync({ code });
      if (!roomId) {
        setJoinError('No room with that code. Check it with the person who invited you.');
        return;
      }
      router.replace({ pathname: '/room/[id]', params: { id: roomId } });
    } catch (e) {
      const feat = proFeatureFromError(e);
      if (feat) {
        setUpsellFeature(feat);
        return;
      }
      setJoinError(dbErrorText(e));
    }
  }

  if (!ready) {
    return (
      <SafeAreaView style={[styles.safe, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={c.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.wrapper}>
          <View style={styles.header}>
            <Pressable
              style={styles.backBtn}
              onPress={() => router.replace('/rooms')}
              accessibilityRole="button"
              accessibilityLabel="Back to rooms"
            >
              <Text style={styles.backText}>Back</Text>
            </Pressable>
            <Text style={styles.headerTitle}>Join a room</Text>
          </View>

          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.card}>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Room code</Text>
                <TextInput
                  style={styles.codeInput}
                  value={code}
                  onChangeText={(t) => {
                    setCode(extractInviteCode(t));
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="AB12CD"
                  placeholderTextColor={c.textFaint}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={80}
                  editable={!joinRoom.isPending}
                />
                <Text style={styles.helper}>
                  Enter the 6-character code or paste an invite link.
                </Text>
              </View>

              {validCode && previewLoading ? (
                <ActivityIndicator color={c.primary} />
              ) : null}

              {validCode && previewError ? (
                <Text style={styles.errorText} accessibilityLiveRegion="polite">
                  {dbErrorText(previewError)}
                </Text>
              ) : null}

              {validCode && !previewLoading && !previewError && preview === null ? (
                <Text style={styles.errorText} accessibilityLiveRegion="polite">
                  No room with that code. Check it with the person who invited you.
                </Text>
              ) : null}

              {validCode && preview ? (
                <View style={styles.previewCard}>
                  <View style={styles.emojiCircle}>
                    <Text style={styles.emojiText}>{preview.emoji}</Text>
                  </View>
                  <View style={styles.previewMeta}>
                    <Text style={styles.previewName}>{preview.name}</Text>
                    <Text style={styles.previewCount}>
                      {preview.member_count}{' '}
                      {preview.member_count === 1 ? 'member' : 'members'}
                    </Text>
                  </View>
                </View>
              ) : null}

              {joinError ? (
                <Text style={styles.errorText} accessibilityLiveRegion="polite">
                  {joinError}
                </Text>
              ) : null}

              <Pressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && styles.primaryButtonPressed,
                  (!validCode || !preview || joinRoom.isPending) && styles.disabled,
                ]}
                onPress={() => void handleJoin()}
                disabled={!validCode || !preview || joinRoom.isPending}
                accessibilityRole="button"
                accessibilityLabel="Join room"
              >
                {joinRoom.isPending ? (
                  <ActivityIndicator color={c.onPrimary} />
                ) : (
                  <Text style={styles.primaryButtonText}>Join room</Text>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      <ProUpsellSheet
        open={Boolean(upsellFeature)}
        feature={upsellFeature}
        onClose={() => setUpsellFeature(null)}
      />
    </SafeAreaView>
  );
}
