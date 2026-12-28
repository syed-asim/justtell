/** Talking instead of typing: a screen that listens, then hands over the words to be sent like any message. */
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState, type RecordingOptions } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@justtell/core';
import { useApp } from '../state/app';
import { deviceLanguages } from '../state/device';
import { T, Tap } from '../ui/kit';
import { useOverlay } from '../ui/overlay';
import { useTheme } from '../ui/theme';
import { MAX_RECORD_MS, heard, loudness } from './capture';
import { forget, readFile } from './files';

/** Speech, not music: one channel is enough, and a minute stays under half a megabyte. */
const OPTIONS: RecordingOptions = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64_000, isMeteringEnabled: true };
const TICK = 100;
const BARS = 27;

interface Recording {
  /** 0 to 1: how loud it is right now. */
  level: number; ms: number;
  start(): Promise<'on' | 'denied'>;
  /** Ends it. Null: thrown away. 'quiet': nothing was said. Otherwise the recording, which is then gone from the phone. */
  stop(keep: boolean): Promise<{ audio: string; type: string } | 'quiet' | null>;
}

function useMicrophone(): Recording {
  const recorder = useAudioRecorder(OPTIONS);
  const state = useAudioRecorderState(recorder, TICK);
  const peak = useRef<number | null>(null);
  const length = useRef(0);
  if (state.isRecording) {
    length.current = state.durationMillis;
    if (typeof state.metering === 'number') peak.current = Math.max(peak.current ?? -160, state.metering);
  }
  return {
    level: state.isRecording ? loudness(state.metering) : 0,
    ms: state.durationMillis,
    start: async () => {
      if (!(await requestRecordingPermissionsAsync()).granted) return 'denied';
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      return 'on';
    },
    stop: async (keep) => {
      let uri: string | null = null;
      try {
        await recorder.stop();
        uri = recorder.uri;
        if (!keep || !uri) return null;
        if (!heard(length.current, peak.current)) return 'quiet';
        const file = await readFile(uri);
        return { audio: file.data, type: file.type };
      } finally {
        forget(uri);
        void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      }
    },
  };
}

/** The preview has no microphone and no server: it shows the screen, and the stand-in server answers with an example sentence. */
function useSample(): Recording {
  const [ms, setMs] = useState(0);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return undefined;
    const started = Date.now();
    const timer = setInterval(() => setMs(Date.now() - started), TICK);
    return () => clearInterval(timer);
  }, [on]);
  return {
    level: on ? 0.25 + 0.4 * Math.abs(Math.sin(ms / 260)) * Math.abs(Math.sin(ms / 97)) + 0.2 * Math.abs(Math.sin(ms / 41)) : 0,
    ms,
    start: async () => { setOn(true); return 'on'; },
    stop: async (keep) => { setOn(false); return keep ? { audio: '', type: 'sample' } : null; },
  };
}

const SAMPLE = Boolean(process.env.EXPO_PUBLIC_PREVIEW);
// Decided when the app is built, so it is the same hook on every render.
const useRecording = SAMPLE ? useSample : useMicrophone;

export function Listen({ onClose, onText }: { onClose: () => void; onText: (text: string) => void }) {
  const { t, api, language, errorText, rtl } = useApp();
  const { notify } = useOverlay();
  const { c, font } = useTheme();
  const insets = useSafeAreaInsets();
  const recording = useRecording();
  const [phase, setPhase] = useState<'starting' | 'on' | 'working'>('starting');
  const [bars, setBars] = useState<number[]>(() => Array<number>(BARS).fill(0));
  const ending = useRef(false);

  useEffect(() => {
    let gone = false;
    recording.start().then((result) => {
      if (gone) return;
      if (result === 'on') { setPhase('on'); return; }
      notify({ text: t('voice.denied') });
      onClose();
    }, () => { if (!gone) { notify({ text: t('voice.failed') }); onClose(); } });
    return () => { gone = true; };
    // Once, when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = async (keep: boolean) => {
    if (ending.current || phase === 'starting') return;
    ending.current = true;
    if (keep) setPhase('working');
    try {
      const made = await recording.stop(keep);
      if (!made) return;
      if (made === 'quiet') { notify({ text: t('voice.none') }); return; }
      const { text } = await api.voice({ ...made, language, languages: deviceLanguages() });
      if (text.trim()) onText(text.trim()); else notify({ text: t('voice.none') });
    } catch (e) {
      notify({ text: e instanceof ApiError && e.offline ? errorText(e) : t('voice.failed') });
    } finally { onClose(); }
  };

  // The newest loudness on the trailing side; the picture moves like a tape.
  useEffect(() => {
    if (phase !== 'on') return;
    setBars((was) => [...was.slice(1), recording.level]);
    if (recording.ms >= MAX_RECORD_MS) void finish(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording.ms, phase]);

  const working = phase === 'working';
  const pill = { minHeight: 54, borderRadius: 27, paddingHorizontal: 26, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <Modal visible animationType="fade" onRequestClose={() => void finish(false)} statusBarTranslucent navigationBarTranslucent>
      <View testID="listening" accessibilityViewIsModal style={{ flex: 1, backgroundColor: c.hero, paddingTop: insets.top + 18, paddingBottom: Math.max(insets.bottom, 18) + 10, paddingHorizontal: 24 }} {...(Platform.OS === 'web' ? { dir: rtl ? 'rtl' : 'ltr' } : {})}>
        <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center', flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.onHero, opacity: working ? 0.4 : 1 }} />
            <T accessibilityRole="header" accessibilityLiveRegion="polite" style={[{ flex: 1, fontSize: 17, color: c.onHero }, font(600)]}>{t(working ? 'voice.working' : 'voice.listening')}</T>
            {SAMPLE ? <View style={{ borderRadius: 12, borderWidth: 1, borderColor: c.onHeroSoft, paddingHorizontal: 10, paddingVertical: 4 }}><T testID="voice-sample" style={{ fontSize: 13, color: c.onHeroSoft }}>{t('voice.sample')}</T></View> : null}
          </View>
          {/* How much of the minute is used. */}
          <View style={{ height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.22)', marginTop: 16, overflow: 'hidden' }}>
            <View style={{ height: 3, borderRadius: 2, backgroundColor: c.onHero, width: `${Math.min(100, (recording.ms / MAX_RECORD_MS) * 100)}%` }} />
          </View>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 34 }}>
            <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, height: 96, opacity: working ? 0.35 : 1 }}>
              {bars.map((level, i) => <View key={i} style={{ width: 5, borderRadius: 3, height: 6 + Math.round(level * 90), backgroundColor: c.onHero, opacity: 0.45 + 0.55 * (i / (BARS - 1)) }} />)}
            </View>
            <T center style={{ fontSize: 19, lineHeight: 27, color: c.onHeroSoft, maxWidth: 360 }}>{t('voice.hint')}</T>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Tap testID="voice-cancel" disabled={working} onPress={() => void finish(false)} accessibilityLabel={t('cancel')} style={[pill, { borderWidth: 1.5, borderColor: c.onHeroSoft, opacity: working ? 0.5 : 1 }]}><T kind="strong" center style={[{ color: c.onHero }, font(600)]}>{t('cancel')}</T></Tap>
            <Tap testID="voice-done" disabled={phase !== 'on'} onPress={() => void finish(true)} accessibilityLabel={t('voice.done')} style={[pill, { flex: 1, backgroundColor: c.onHero, opacity: phase === 'on' ? 1 : 0.6 }]}><T kind="strong" center style={[{ color: c.hero }, font(600)]}>{t('voice.done')}</T></Tap>
          </View>
        </View>
      </View>
    </Modal>
  );
}
