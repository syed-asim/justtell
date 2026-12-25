/** The whole conversation with the assistant, the newest at the bottom. */
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, View } from 'react-native';
import { formatChatTime } from '@justtell/core';
import { Bubble, Thinking, useSend } from '../features/chat';
import { useReading } from '../features/read';
import { SuggestionCard } from '../features/suggestion-card';
import { SyncBar } from '../features/sync-bar';
import { Tell } from '../features/tell';
import { useApp, useData, useNow } from '../state/app';
import { IconButton, T } from '../ui/kit';
import { useOverlay } from '../ui/overlay';
import { TopBar } from '../ui/top-bar';
import { useTheme } from '../ui/theme';

export default function ConversationScreen() {
  const { t } = useApp();
  const { ask } = useOverlay();
  const { c } = useTheme();
  const client = useData();
  const now = useNow();
  const router = useRouter();
  const { text, setText, busy, send, undo } = useSend();
  const reading = useReading();
  const messages = client.messages();
  const newestFirst = useMemo(() => [...messages].reverse(), [messages.length, messages.at(-1)?.id]);
  // A suggestion that waits for a yes is shown under the newest message, with its sentence unless that message just said it.
  const offer = client.offer();
  const waiting = offer && !busy && !reading ? <SuggestionCard key={offer.id} offer={offer} tasks={client.tasks.getTasks()} now={now} title={messages.at(-1)?.id === offer.id ? '' : offer.say} onYes={(skip) => { client.answerOffer(true, skip); }} onNo={() => { client.answerOffer(false); }} /> : undefined;
  const clear = async () => { if (await ask({ title: t('chat.clear'), body: t('chat.clearAsk'), confirm: t('chat.clear') })) client.clearChat(); };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding" enabled={Platform.OS !== 'web'}>
      <TopBar title={t('today.conversation')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
        {messages.length ? <IconButton testID="clear-chat" icon="trash" label={t('chat.clear')} color="muted" onPress={clear} /> : null}
      </TopBar>
      <SyncBar />
      {messages.length ? (
        <FlatList testID="chat" inverted data={newestFirst} keyExtractor={(m) => m.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 14, width: '100%', maxWidth: 680, alignSelf: 'center' }}
          ListHeaderComponent={busy ? <Thinking /> : reading ? <Thinking text={t('read.reading')} /> : waiting}
          renderItem={({ item, index }) => {
            const older = newestFirst[index + 1];
            const gap = !older || Date.parse(item.createdAt) - Date.parse(older.createdAt) > 30 * 60_000;
            return (
              <View style={{ gap: 14 }}>
                {gap ? <T kind="caption" color="muted" center>{formatChatTime(item.createdAt, now)}</T> : null}
                <Bubble message={item} now={now} onUndo={index === 0 && !busy && client.undoable() === item.id ? () => void undo() : undefined} />
              </View>
            );
          }} />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 20 }}>
          <T kind="heading" color="muted" center>{reading ? t('read.reading') : t('chat.intro')}</T>
          {/* With no message yet, what was found in a text or a photo still has to be answered here. */}
          {waiting ? <View style={{ width: '100%', maxWidth: 680 }}>{waiting}</View> : null}
        </View>
      )}
      <Tell value={text} onChange={setText} onSend={(said) => void send(said)} busy={busy} />
    </KeyboardAvoidingView>
  );
}
