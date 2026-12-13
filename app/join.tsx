import { useAuth } from '@clerk/expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProUpsellSheet } from '@/components/ProUpsellSheet';
import { Button, Card, ScreenHeader, Skeleton, TextField } from '@/components/ui';
import { dbErrorText, proFeatureFromError, type ProFeature } from '@/lib/errors';
import { setPendingJoinCode, useGuard } from '@/lib/guard';
import { extractInviteCode, INVITE_CODE_RE } from '@/lib/ids';
import { useJoinRoom } from '@/lib/mutations';
import { useRoomPreview } from '@/lib/queries';
import { makeJoinStyles } from '@/styles/join';
import { pickById, useTheme } from '@/styles/theme';

export default function JoinScreen() {
  const c = useTheme();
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

  const [editedCode, setEditedCode] = useState<string | null>(null);
  const code = editedCode ?? paramCode;
  const [joinError, setJoinError] = useState<string | null>(null);
  const [upsellFeature, setUpsellFeature] = useState<ProFeature | null>(null);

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
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScreenHeader
          title="Join a room"
          onBack={() => router.replace('/rooms')}
          backLabel="Back to rooms"
        />
        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <View style={styles.skeletonWrap}>
              <Card>
                <Skeleton width="35%" height={16} />
                <Skeleton width="100%" height={48} />
                <Skeleton width="100%" height={48} />
              </Card>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScreenHeader
          title="Join a room"
          onBack={() => router.replace('/rooms')}
          backLabel="Back to rooms"
        />

        <View style={styles.bodyWrap}>
          <View style={styles.wrapper}>
            <ScrollView
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
            >
              <Card>
                <TextField
                  label="Room code"
                  value={code}
                  onChangeText={(t) => {
                    setEditedCode(extractInviteCode(t));
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="AB12CD"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={80}
                  editable={!joinRoom.isPending}
                  helper="Enter the 6-character code or paste an invite link."
                />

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
                  <View
                    style={[styles.previewCard, { backgroundColor: pickById(preview.name, c.roomPalette).bg }]}
                  >
                    <View style={styles.previewMeta}>
                      <Text style={[styles.previewName, { color: pickById(preview.name, c.roomPalette).ink }]}>
                        {preview.name}
                      </Text>
                      <Text style={[styles.previewCount, { color: pickById(preview.name, c.roomPalette).ink }]}>
                        {preview.member_count}{' '}
                        {preview.member_count === 1 ? 'person' : 'people'}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {joinError ? (
                  <Text style={styles.errorText} accessibilityLiveRegion="polite">
                    {joinError}
                  </Text>
                ) : null}

                <Button
                  label="Join room"
                  variant="primary"
                  loading={joinRoom.isPending}
                  disabled={!validCode || !preview || joinRoom.isPending}
                  onPress={() => void handleJoin()}
                  fullWidth
                />
              </Card>
            </ScrollView>
          </View>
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
