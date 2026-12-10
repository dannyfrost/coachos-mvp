import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Image,
  Platform,
  StyleSheet,
} from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import * as ImagePicker from 'expo-image-picker';
import { notify, Haptics } from '../lib/haptics';
import { ArrowUp, ChevronLeft, Plus } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createMobileSupabaseClient } from '@coaching/supabase/mobile';
import {
  Theme,
  useTheme,
  fontFamily,
  Btn,
  Avatar,
  initialsOf,
} from '../lib/design-system';
import { Skeleton } from '../components/Skeleton';
import { PressableScale } from '../components/PressableScale';
import { IconDoubleCheck } from '../lib/icons';

const API_BASE = process.env.EXPO_PUBLIC_API_BASE_URL ?? '';

export type MessageRow = {
  id: string;
  sender_id: string;
  recipient_id: string;
  content: string;
  image_path: string | null;
  read_at: string | null;
  created_at: string;
};

// A stored chat photo: swaps its tenant-media key for a short-lived signed URL,
// shows a skeleton while that resolves. Reuses /api/storage/signed-download-url.
function ChatImage({ path, token }: { path: string; token: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/storage/signed-download-url`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ path }),
        });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { signed_url?: string };
        if (alive && body.signed_url) setUrl(body.signed_url);
        else if (alive) setFailed(true);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [path, token]);

  if (failed) {
    return (
      <View style={chatImageStyles.failed}>
        <Text style={chatImageStyles.failedText}>Photo unavailable</Text>
      </View>
    );
  }
  if (!url) return <Skeleton width={200} height={200} radius={12} />;
  return <Image source={{ uri: url }} style={chatImageStyles.image} resizeMode="cover" />;
}

const chatImageStyles = StyleSheet.create({
  image: { width: 200, height: 200, borderRadius: 12 },
  failed: {
    width: 200,
    height: 120,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(127,127,127,0.15)',
  },
  failedText: { fontSize: 12, color: '#999', fontFamily: fontFamily.bodyMedium },
});

function fmtTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString([], {
      day: '2-digit',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

// Layout animations follow the system reduce-motion setting by default.
const bubbleIn = FadeInDown.duration(180).withInitialValues({ transform: [{ translateY: 8 }] });

export default function MessagesScreen() {
  const T = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(T), [T]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [coachId, setCoachId] = useState<string | null>(null);
  const [coachName, setCoachName] = useState('Coach');
  const [authToken, setAuthToken] = useState<string | null>(null);

  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadOlderError, setLoadOlderError] = useState<string | null>(null);

  const scrollViewRef = useRef<ScrollView>(null);
  const markedRef = useRef(new Set<string>());
  // Messages that arrived while the screen was open; history never animates.
  const arrivedRef = useRef(new Set<string>());

  const loadData = useCallback(async () => {
    setLoading(true);
    setFetchError(false);

    const supabase = createMobileSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.user?.id) {
      router.replace('/login');
      return;
    }

    const uid = session.user.id;
    setUserId(uid);
    setAuthToken(session.access_token);

    try {
      const { data: clientData, error: clientError } = await supabase
        .from('clients')
        .select('coach_id')
        .eq('id', uid)
        .single();

      if (clientError || !clientData?.coach_id) {
        setFetchError(true);
        return;
      }

      const cId = clientData.coach_id;
      setCoachId(cId);

      const [{ data: coachUser }, { data: rawMessages, error: msgError }] =
        await Promise.all([
          supabase
            .from('platform_users')
            .select('full_name')
            .eq('id', cId)
            .single(),
          supabase.rpc('get_conversation', { p_participant_id: cId }),
        ]);

      if (msgError) {
        setFetchError(true);
        return;
      }

      if (coachUser?.full_name) {
        setCoachName(coachUser.full_name);
      }

      const raw = (rawMessages ?? []) as MessageRow[];
      const ascending = [...raw].reverse();
      setMessages(ascending);
      setHasMore(raw.length >= 50);
    } catch {
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Mark incoming unread messages as read
  useEffect(() => {
    if (!userId || messages.length === 0) return;
    const unread = messages.filter(
      (m) =>
        m.recipient_id === userId &&
        !m.read_at &&
        !markedRef.current.has(m.id)
    );
    if (unread.length === 0) return;

    const supabase = createMobileSupabaseClient();
    // A Supabase call is only sent once it is awaited or `then`ed.
    unread.forEach(async (m) => {
      markedRef.current.add(m.id);
      const { error } = await supabase.rpc('mark_message_read', { p_message_id: m.id });
      if (error) markedRef.current.delete(m.id);
    });
  }, [messages, userId]);

  // Auto-scroll to bottom on initial load
  useEffect(() => {
    if (!loading && messages.length > 0) {
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: false });
      }, 50);
    }
  }, [loading]);

  const handleLoadOlder = async () => {
    if (messages.length === 0 || !coachId || loadingOlder) return;
    setLoadingOlder(true);
    setLoadOlderError(null);

    try {
      const supabase = createMobileSupabaseClient();
      const cursor = messages[0].created_at;
      const { data, error: loadError } = await supabase.rpc('get_conversation', {
        p_participant_id: coachId,
        p_cursor: cursor,
      });

      if (loadError) {
        setLoadOlderError('Could not load older messages. Try again.');
        return;
      }

      const older = (data ?? []) as MessageRow[];
      setHasMore(older.length >= 50);
      setMessages((prev) => [...[...older].reverse(), ...prev]);
    } catch {
      setLoadOlderError('Could not load older messages. Try again.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSend = async () => {
    const trimmed = draft.trim();
    if (!trimmed || !coachId || sending) return;

    setSending(true);
    setSendError(null);

    // Optimistic bubble: show it immediately, reconcile with the server row
    // on success, roll back (and restore the draft) on failure.
    const tempId = `temp-${Date.now()}`;
    const optimistic: MessageRow = {
      id: tempId,
      sender_id: userId ?? '',
      recipient_id: coachId,
      content: trimmed,
      image_path: null,
      read_at: null,
      created_at: new Date().toISOString(),
    };
    arrivedRef.current.add(tempId);
    setMessages((prev) => [...prev, optimistic]);
    setDraft('');
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 50);

    try {
      const supabase = createMobileSupabaseClient();
      const { data, error: sendErr } = await supabase.rpc('send_message', {
        p_recipient_id: coachId,
        p_content: trimmed,
      });

      if (sendErr || !data || data.length === 0) {
        arrivedRef.current.delete(tempId);
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setDraft(trimmed);
        setSendError('Could not send message. Try again.');
        return;
      }

      const newMsg = data[0] as MessageRow;
      arrivedRef.current.add(newMsg.id);
      setMessages((prev) => prev.map((m) => (m.id === tempId ? newMsg : m)));
    } catch {
      arrivedRef.current.delete(tempId);
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(trimmed);
      setSendError('Could not send message. Try again.');
    } finally {
      setSending(false);
    }
  };

  // Pick a photo, upload it to tenant-media (same signed-upload-url flow as
  // weight/meal photos), then send an image-only message referencing its key.
  const handleAttach = async () => {
    if (attaching || sending || !coachId || !userId) return;

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setSendError('Photo permission denied. Enable it in Settings to attach.');
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];

    setAttaching(true);
    setSendError(null);
    try {
      const supabase = createMobileSupabaseClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        setSendError('Could not attach photo. Try again.');
        return;
      }

      const ext = asset.uri.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';
      const contentType = ext === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await fetch(asset.uri).then((r) => r.blob());
      const path = `${coachId}/${userId}/${Date.now()}_chat.${ext}`;

      const urlRes = await fetch(`${API_BASE}/api/storage/signed-upload-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ path, content_type: contentType, size: blob.size }),
      });
      if (!urlRes.ok) throw new Error(`signed-upload-url ${urlRes.status}`);
      const { signed_url, path: confirmedPath } = (await urlRes.json()) as {
        signed_url: string;
        path: string;
      };

      const putRes = await fetch(signed_url, {
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        body: blob,
      });
      if (!putRes.ok) throw new Error(`photo PUT ${putRes.status}`);

      const { data, error: sendErr } = await supabase.rpc('send_message', {
        p_recipient_id: coachId,
        p_content: '',
        p_image_path: confirmedPath,
      });
      if (sendErr || !data || data.length === 0) {
        setSendError('Could not send photo. Try again.');
        return;
      }

      const newMsg = data[0] as MessageRow;
      arrivedRef.current.add(newMsg.id);
      setMessages((prev) => [...prev, newMsg]);
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 50);
    } catch {
      setSendError('Could not send photo. Try again.');
    } finally {
      setAttaching(false);
    }
  };

  // Failed send: composer shakes 3x, 4 px, 240 ms total. Reduce Motion: no shake, haptic stays.
  const shake = useSharedValue(0);
  useEffect(() => {
    if (sendError === null) return;
    notify(Haptics.NotificationFeedbackType.Error);
    if (T.reduceMotion) return;
    shake.value = withSequence(
      withTiming(4, { duration: 20 }),
      withTiming(-4, { duration: 40 }),
      withTiming(4, { duration: 40 }),
      withTiming(-4, { duration: 40 }),
      withTiming(4, { duration: 40 }),
      withTiming(0, { duration: 20 })
    );
  }, [sendError, T.reduceMotion, shake]);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  return (
    <View style={{ flex: 1, backgroundColor: T.screenBg }}>
      <LinearGradient
        colors={T.washColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      >
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={8}
        >
          <ChevronLeft size={28} color={T.onHero} />
        </TouchableOpacity>
        <Avatar initials={initialsOf(coachName)} size={40} style={{ borderRadius: 13 }} />
        <View style={styles.headerText}>
          <Text style={styles.heading} numberOfLines={1}>
            {coachName}
          </Text>
          <Text style={styles.onlineText}>Online</Text>
        </View>
      </View>

      {fetchError && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>
            Could not load conversation. Pull to retry.
          </Text>
        </View>
      )}

      {loading ? (
        <View style={styles.loadingContainer}>
          <Skeleton width="65%" height={44} radius={16} style={{ alignSelf: 'flex-start' }} />
          <Skeleton width="50%" height={44} radius={16} style={{ alignSelf: 'flex-end' }} />
          <Skeleton width="72%" height={64} radius={16} style={{ alignSelf: 'flex-start' }} />
          <Skeleton width="40%" height={44} radius={16} style={{ alignSelf: 'flex-end' }} />
        </View>
      ) : (
        <ScrollView
          ref={scrollViewRef}
          style={styles.messagesContainer}
          contentContainerStyle={styles.messagesContent}
          keyboardShouldPersistTaps="handled"
        >
          {hasMore && (
            <TouchableOpacity
              onPress={handleLoadOlder}
              disabled={loadingOlder}
              style={styles.loadOlderButton}
              accessibilityRole="button"
              accessibilityLabel="Load older messages"
            >
              <Text style={styles.loadOlderText}>
                {loadingOlder ? 'Loading…' : 'Load older messages'}
              </Text>
            </TouchableOpacity>
          )}

          {loadOlderError !== null && (
            <Text style={styles.loadOlderErrorText}>{loadOlderError}</Text>
          )}

          {messages.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No messages yet.</Text>
              <Text style={styles.emptySubtext}>
                Send a message to start chatting with your coach.
              </Text>
            </View>
          ) : (
            messages.map((m) => {
              const isMine = m.sender_id === userId;
              return (
                <Animated.View
                  key={m.id}
                  entering={arrivedRef.current.has(m.id) ? bubbleIn : undefined}
                  style={[
                    styles.messageRow,
                    isMine ? styles.messageRowMine : styles.messageRowTheirs,
                  ]}
                >
                  <View
                    style={[
                      styles.bubbleWrapper,
                      isMine
                        ? styles.bubbleWrapperMine
                        : styles.bubbleWrapperTheirs,
                    ]}
                  >
                    <View
                      style={[
                        styles.bubble,
                        isMine ? styles.bubbleMine : styles.bubbleTheirs,
                        m.image_path ? styles.bubbleWithImage : null,
                      ]}
                    >
                      {m.image_path ? (
                        <ChatImage path={m.image_path} token={authToken} />
                      ) : null}
                      {m.content ? (
                        <Text
                          style={[
                            styles.bubbleText,
                            isMine
                              ? styles.bubbleTextMine
                              : styles.bubbleTextTheirs,
                            m.image_path ? styles.bubbleCaption : null,
                          ]}
                        >
                          {m.content}
                        </Text>
                      ) : null}
                    </View>
                    <View
                      style={[
                        styles.bubbleFooter,
                        isMine
                          ? styles.bubbleFooterMine
                          : styles.bubbleFooterTheirs,
                      ]}
                    >
                      <Text
                        style={[
                          styles.bubbleTime,
                          isMine
                            ? styles.bubbleTimeMine
                            : styles.bubbleTimeTheirs,
                        ]}
                      >
                        {fmtTime(m.created_at)}
                      </Text>
                      {isMine && (
                        <IconDoubleCheck
                          size={14}
                          color={m.read_at ? T.accent : T.inkSub}
                          strokeWidth={2.25}
                        />
                      )}
                    </View>
                  </View>
                </Animated.View>
              );
            })
          )}
        </ScrollView>
      )}

      <Animated.View style={[styles.composerContainer, { paddingBottom: Math.max(insets.bottom, 12) }, shakeStyle]}>
        {sendError !== null && (
          <Text style={styles.sendErrorText}>{sendError}</Text>
        )}
        <View style={styles.composerRow}>
          <PressableScale
            style={styles.attachBtn}
            onPress={handleAttach}
            disabled={attaching || sending}
            accessibilityRole="button"
            accessibilityLabel="Attach photo"
          >
            {attaching ? (
              <ActivityIndicator size="small" color={T.inkSub} />
            ) : (
              <Plus size={22} color={T.accent} />
            )}
          </PressableScale>
          <TextInput
            style={styles.composerInput}
            value={draft}
            onChangeText={(v) => {
              setDraft(v);
              setSendError(null);
            }}
            placeholder="Type a message..."
            placeholderTextColor={T.inkSub}
            multiline
            maxLength={2000}
            returnKeyType="default"
          />
          <PressableScale
            style={[styles.sendBtn, (sending || !draft.trim()) && styles.sendBtnOff]}
            onPress={handleSend}
            disabled={sending || !draft.trim()}
            accessibilityRole="button"
            accessibilityLabel="Send message"
          >
            {sending ? (
              <ActivityIndicator size="small" color={T.onAccent} />
            ) : (
              <ArrowUp size={22} color={T.onAccent} strokeWidth={2.5} />
            )}
          </PressableScale>
        </View>
      </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const makeStyles = (T: Theme) =>
  StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    backgroundColor: T.hero,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerText: {
    flex: 1,
  },
  heading: {
    fontSize: 17,
    fontFamily: fontFamily.headingExtraBold,
    fontWeight: '800',
    color: T.onHero,
  },
  onlineText: {
    fontSize: 12,
    fontFamily: fontFamily.bodyMedium,
    color: T.gold,
    marginTop: 1,
  },
  loadingContainer: {
    flex: 1,
    gap: 12,
    padding: 16,
  },
  errorBanner: {
    backgroundColor: T.redBg,
    borderRadius: 8,
    padding: 12,
    margin: 16,
    marginBottom: 0,
  },
  errorBannerText: {
    color: T.red,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 14,
  },
  messagesContainer: {
    flex: 1,
  },
  messagesContent: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    flexGrow: 1,
  },
  loadOlderButton: {
    alignSelf: 'center',
    paddingVertical: 6,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  loadOlderText: {
    fontSize: 13,
    fontFamily: fontFamily.bodySemiBold,
    fontWeight: '600',
    color: T.primary,
  },
  loadOlderErrorText: {
    fontSize: 12,
    fontFamily: fontFamily.bodyMedium,
    color: T.red,
    textAlign: 'center',
    marginBottom: 10,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 48,
  },
  emptyText: {
    fontSize: 15,
    fontFamily: fontFamily.bodySemiBold,
    fontWeight: '600',
    color: T.onSurface,
    marginBottom: 4,
  },
  emptySubtext: {
    fontSize: 13,
    fontFamily: fontFamily.bodyRegular,
    color: T.muted,
    textAlign: 'center',
  },
  messageRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  messageRowMine: {
    justifyContent: 'flex-end',
  },
  messageRowTheirs: {
    justifyContent: 'flex-start',
  },
  bubbleWrapper: {
    maxWidth: '78%',
  },
  bubbleWrapperMine: {
    alignItems: 'flex-end',
  },
  bubbleWrapperTheirs: {
    alignItems: 'flex-start',
  },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleWithImage: {
    padding: 4,
  },
  bubbleCaption: {
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 2,
  },
  bubbleMine: {
    backgroundColor: T.accent,
    borderBottomRightRadius: 5,
  },
  bubbleTheirs: {
    backgroundColor: T.sheet,
    borderBottomLeftRadius: 5,
  },
  bubbleText: {
    fontSize: 15,
    fontFamily: fontFamily.bodyRegular,
    lineHeight: 21,
  },
  bubbleTextMine: {
    color: T.onAccent,
  },
  bubbleTextTheirs: {
    color: T.ink,
  },
  bubbleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
    paddingHorizontal: 2,
  },
  bubbleFooterMine: {
    justifyContent: 'flex-end',
  },
  bubbleFooterTheirs: {
    justifyContent: 'flex-start',
  },
  bubbleTime: {
    fontSize: 10,
    fontFamily: fontFamily.bodyRegular,
  },
  bubbleTimeMine: {
    color: T.inkSub,
  },
  bubbleTimeTheirs: {
    color: T.inkSub,
  },
  composerContainer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 16 : 12,
    backgroundColor: T.sheet,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
  composerInput: {
    flex: 1,
    backgroundColor: T.tile,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 15,
    fontFamily: fontFamily.bodyRegular,
    color: T.ink,
    maxHeight: 100,
    minHeight: 44,
  },
  attachBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: T.tile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: T.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnOff: { opacity: 0.4 },
  sendErrorText: {
    color: T.red,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 13,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
});
