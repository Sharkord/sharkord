import { useDevices } from '@/components/devices-provider/hooks/use-devices';
import { HotkeyBindGroup } from '@/components/hotkey-input/hotkey-bind-group';
import { ResolutionFpsControl } from '@/components/resolution-fps-control';
import { useSettingsForm } from '@/components/server-screens/settings-shell/use-settings-form';
import { getVoiceControlsBridge } from '@/components/voice-provider/controls-bridge';
import { useHotkeysEnabled } from '@/features/app/hooks';
import { useCurrentVoiceChannelId } from '@/features/server/channels/hooks';
import { useOwnVoiceState } from '@/features/server/voice/hooks';
import {
  AUDIO_BITRATES_KBPS,
  MICROPHONE_GATE_DEFAULT_THRESHOLD_DB
} from '@/helpers/audio-gate';
import {
  getNoiseGateWorkletAvailabilitySnapshot,
  subscribeNoiseGateWorkletAvailability
} from '@/helpers/audio-worklet/noise-gate-worklet';
import { CoreHotkeyAction } from '@/lib/hotkeys/actions';
import { NoiseSuppression, Resolution, type TDeviceSettings } from '@/types';
import {
  Alert,
  AlertDescription,
  Button,
  Group,
  LoadingCard,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  SettingsSection,
  Switch
} from '@sharkord/ui';
import { Info } from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore
} from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useMicrophoneTest } from './hooks/use-microphone-test';
import { useWebcamTest } from './hooks/use-webcam-test';
import { MicModeGroup } from './mic-mode-group';
import { MicrophoneTestLevelBar } from './microphone-test-level-bar';
import { SupressionHelp } from './supression-help';

const DEFAULT_NAME = 'default';

const Devices = memo(() => {
  const { t } = useTranslation('settings');
  const currentVoiceChannelId = useCurrentVoiceChannelId();
  const ownVoiceState = useOwnVoiceState();
  const hotkeysEnabled = useHotkeysEnabled();
  const {
    devices,
    saveDevices,
    loading: devicesLoading,
    inputDevices,
    playbackDevices,
    videoDevices,
    loadDevices
  } = useDevices();
  const onSave = useCallback(
    async (values: TDeviceSettings) => saveDevices(values),
    [saveDevices]
  );
  const { values, onChange, reset } = useSettingsForm<TDeviceSettings>({
    initialValues: devices,
    onSave,
    successMessage: t('deviceSettingsSaved'),
    errorMessage: t('failedSaveDeviceSettings')
  });
  const noiseGateWorkletAvailability = useSyncExternalStore(
    subscribeNoiseGateWorkletAvailability,
    getNoiseGateWorkletAvailabilitySnapshot,
    getNoiseGateWorkletAvailabilitySnapshot
  );
  const isNoiseGateAvailable = noiseGateWorkletAvailability.available;

  const {
    testAudioRef,
    permissionState,
    isTesting,
    getAudioLevelSnapshot,
    error: microphoneTestError,
    requestPermission,
    startTest,
    stopTest
  } = useMicrophoneTest({
    microphoneId: values.microphoneId,
    playbackId: values.playbackId,
    autoGainControl: !!values.autoGainControl,
    echoCancellation: !!values.echoCancellation,
    noiseSuppression: values.noiseSuppression,
    noiseGateEnabled: !!values.noiseGateEnabled,
    noiseGateThresholdDb:
      values.noiseGateThresholdDb ?? MICROPHONE_GATE_DEFAULT_THRESHOLD_DB,
    stereoInput: !!values.stereoInput
  });
  const {
    testVideoRef,
    isStarting: isVideoStarting,
    isTesting: isVideoTesting,
    isPreviewReady: isVideoPreviewReady,
    error: webcamTestError,
    startTest: startVideoTest,
    stopTest: stopVideoTest
  } = useWebcamTest({
    webcamId: values.webcamId,
    webcamResolution: values.webcamResolution,
    webcamFramerate: values.webcamFramerate
  });

  const didPrimeDevicesOnGrantedRef = useRef(false);
  const mutedByTestRef = useRef<{
    previousMicMuted: boolean;
    previousSoundMuted: boolean;
  } | null>(null);
  const restoreVoiceStateAfterTestRef = useRef<() => Promise<void>>(
    async () => {}
  );

  const restoreVoiceStateAfterTest = useCallback(async () => {
    if (!currentVoiceChannelId) {
      mutedByTestRef.current = null;
      return;
    }

    const mutedByTest = mutedByTestRef.current;
    if (!mutedByTest) return;

    mutedByTestRef.current = null;

    const voiceControlsBridge = getVoiceControlsBridge();
    if (!voiceControlsBridge) {
      toast.error(t('voiceControlsUnavailable'));
      return;
    }

    await voiceControlsBridge.setMicMuted(mutedByTest.previousMicMuted);
    await voiceControlsBridge.setSoundMuted(mutedByTest.previousSoundMuted);
  }, [currentVoiceChannelId, t]);

  useEffect(() => {
    restoreVoiceStateAfterTestRef.current = restoreVoiceStateAfterTest;
  }, [restoreVoiceStateAfterTest]);

  const startMicrophoneTest = useCallback(async () => {
    if (currentVoiceChannelId) {
      const voiceControlsBridge = getVoiceControlsBridge();
      if (!voiceControlsBridge) {
        toast.error(t('voiceControlsUnavailable'));
        return;
      }

      mutedByTestRef.current = {
        previousMicMuted: ownVoiceState.micMuted,
        previousSoundMuted: ownVoiceState.soundMuted
      };

      await voiceControlsBridge.setMicMuted(true);
      await voiceControlsBridge.setSoundMuted(true);
    } else {
      mutedByTestRef.current = null;
    }

    const didStart = await startTest();

    if (!didStart) {
      await restoreVoiceStateAfterTest();
      return;
    }
  }, [
    currentVoiceChannelId,
    ownVoiceState.micMuted,
    ownVoiceState.soundMuted,
    startTest,
    restoreVoiceStateAfterTest,
    t
  ]);

  const stopMicrophoneTest = useCallback(async () => {
    stopTest();
    await restoreVoiceStateAfterTest();
  }, [stopTest, restoreVoiceStateAfterTest]);

  const requestMicrophonePermission = useCallback(async () => {
    await requestPermission();
    await loadDevices();
  }, [requestPermission, loadDevices]);

  const startWebcamTest = useCallback(async () => {
    const didStart = await startVideoTest();
    if (!didStart) return;

    await loadDevices();
  }, [startVideoTest, loadDevices]);

  useEffect(() => {
    if (permissionState !== 'granted') {
      didPrimeDevicesOnGrantedRef.current = false;
      return;
    }

    if (didPrimeDevicesOnGrantedRef.current) return;
    didPrimeDevicesOnGrantedRef.current = true;

    const primeDevices = async () => {
      await requestPermission({ silent: true });
      await loadDevices();
    };

    primeDevices();
  }, [permissionState, requestPermission, loadDevices]);

  useEffect(() => {
    return () => {
      restoreVoiceStateAfterTestRef.current();
    };
  }, []);

  const handleStereoInputChange = useCallback(
    (checked: boolean) => onChange('stereoInput', checked),
    [onChange]
  );

  const handleMicrophoneBitrateChange = useCallback(
    (value: string) => onChange('microphoneBitrate', Number(value)),
    [onChange]
  );

  const hasMicrophones = inputDevices.length > 0;

  const isStereoCollapsed =
    !!values.stereoInput &&
    (!!values.echoCancellation ||
      !!values.autoGainControl ||
      values.noiseSuppression !== NoiseSuppression.NONE);

  const hasDefaultPlaybackOption = playbackDevices.some(
    (device) => device?.deviceId === DEFAULT_NAME
  );
  const hasDefaultVideoOption = videoDevices.some(
    (device) => device?.deviceId === DEFAULT_NAME
  );

  useEffect(() => {
    reset(devices);
  }, [devices, reset]);

  if (devicesLoading) {
    return <LoadingCard className="h-[600px]" />;
  }

  return (
    <SettingsSection title={t('devicesTitle')} description={t('devicesDesc')}>
      {currentVoiceChannelId && (
        <Alert variant="default">
          <Info />
          <AlertDescription>{t('voiceChannelActiveInfo')}</AlertDescription>
        </Alert>
      )}
      <div className="space-y-6">
        <Group label={t('playbackLabel')}>
          <Select
            onValueChange={(value) => onChange('playbackId', value)}
            value={values.playbackId}
            disabled={playbackDevices.length === 0}
          >
            <SelectTrigger className="w-full max-w-92">
              <SelectValue placeholder={t('playbackPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {!hasDefaultPlaybackOption && (
                  <SelectItem value={DEFAULT_NAME}>
                    {t('defaultOutput')}
                  </SelectItem>
                )}
                {playbackDevices.map((device) => (
                  <SelectItem
                    key={device?.deviceId}
                    value={device?.deviceId || DEFAULT_NAME}
                  >
                    {device?.label.trim() || t('defaultOutput')}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Group>

        {hotkeysEnabled && (
          <HotkeyBindGroup
            actionId={CoreHotkeyAction.TOGGLE_SOUND}
            label={t('hotkeyToggleSound')}
          />
        )}

        <Group label={t('microphoneLabel')}>
          <Select
            onValueChange={(value) => onChange('microphoneId', value)}
            value={values.microphoneId}
            disabled={inputDevices.length === 0}
          >
            <SelectTrigger className="w-full max-w-92">
              <SelectValue placeholder={t('microphonePlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {inputDevices.map((device) => (
                  <SelectItem
                    key={device?.deviceId}
                    value={device?.deviceId || DEFAULT_NAME}
                  >
                    {device?.label.trim() || t('defaultMicrophone')}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Group
            label={t('noiseSuppressionLabel')}
            className="my-4"
            help={<SupressionHelp />}
          >
            <Select
              value={values.noiseSuppression}
              onValueChange={(value) =>
                onChange('noiseSuppression', value as NoiseSuppression)
              }
            >
              <SelectTrigger className="w-full max-w-92">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value={NoiseSuppression.NONE}>
                    {t('noiseSuppressionNone')}
                  </SelectItem>
                  <SelectItem value={NoiseSuppression.STANDARD}>
                    {t('standard')}
                  </SelectItem>
                  <SelectItem value={NoiseSuppression.RNNOISE}>
                    RNNoise ({t('experimental')})
                  </SelectItem>
                  <SelectItem value={NoiseSuppression.DTLN}>
                    DTLN ({t('experimental')})
                  </SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Group>

          <div className="flex flex-wrap items-center gap-4">
            <Group label={t('echoCancellationLabel')}>
              <Switch
                checked={!!values.echoCancellation}
                onCheckedChange={(checked) =>
                  onChange('echoCancellation', checked)
                }
              />
            </Group>

            <Group label={t('autoGainControlLabel')}>
              <Switch
                checked={!!values.autoGainControl}
                onCheckedChange={(checked) =>
                  onChange('autoGainControl', checked)
                }
              />
            </Group>

            <Group label={t('noiseGateLabel')}>
              <Switch
                checked={values.noiseGateEnabled}
                disabled={!isNoiseGateAvailable}
                onCheckedChange={(checked) =>
                  onChange('noiseGateEnabled', checked)
                }
              />
            </Group>

            <Group label={t('stereoInputLabel')}>
              <Switch
                checked={!!values.stereoInput}
                onCheckedChange={handleStereoInputChange}
              />
            </Group>
          </div>

          {values.stereoInput && (
            <p className="text-xs text-muted-foreground">
              {t('stereoInputSingleMicHint')}
            </p>
          )}

          {isStereoCollapsed && (
            <p className="text-xs text-muted-foreground">
              {t('stereoInputCollapsedHint')}
            </p>
          )}

          <Group
            label={t('microphoneBitrateLabel')}
            description={t('microphoneBitrateDesc')}
          >
            <Select
              value={String(values.microphoneBitrate)}
              onValueChange={handleMicrophoneBitrateChange}
            >
              <SelectTrigger className="w-full max-w-92">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {AUDIO_BITRATES_KBPS.map((bitrate) => (
                    <SelectItem key={bitrate} value={String(bitrate)}>
                      {bitrate} kbps
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Group>

          {!isNoiseGateAvailable && (
            <p className="text-xs text-muted-foreground">
              {t('noiseGateUnavailable')}
              {noiseGateWorkletAvailability.reason
                ? ` ${noiseGateWorkletAvailability.reason}`
                : ''}
            </p>
          )}
        </Group>

        {hotkeysEnabled && <MicModeGroup />}

        <Group label={t('microphoneTestLabel')}>
          <div className="flex flex-wrap items-center gap-2">
            {permissionState !== 'granted' && (
              <Button variant="outline" onClick={requestMicrophonePermission}>
                {t('permitMicAccess')}
              </Button>
            )}

            {!isTesting ? (
              <Button
                variant="secondary"
                onClick={() => void startMicrophoneTest()}
                disabled={permissionState === 'denied' || !hasMicrophones}
              >
                {t('startTestBtn')}
              </Button>
            ) : (
              <Button
                variant="secondary"
                onClick={() => void stopMicrophoneTest()}
              >
                {t('stopTestBtn')}
              </Button>
            )}
          </div>

          {currentVoiceChannelId && isTesting && (
            <p className="text-sm text-muted-foreground">
              {t('mutedDuringTest')}
            </p>
          )}

          <MicrophoneTestLevelBar
            isTesting={isTesting}
            noiseGateEnabled={values.noiseGateEnabled}
            noiseGateControlsDisabled={!isNoiseGateAvailable}
            noiseGateThresholdDb={values.noiseGateThresholdDb}
            onThresholdChange={(value) =>
              onChange('noiseGateThresholdDb', value)
            }
            getAudioLevelSnapshot={getAudioLevelSnapshot}
          />

          {microphoneTestError && (
            <Alert variant="destructive">
              <Info />
              <AlertDescription>{microphoneTestError}</AlertDescription>
            </Alert>
          )}

          <audio ref={testAudioRef} className="hidden" />
        </Group>
      </div>

      <Separator />

      <div className="space-y-6">
        <Group label={t('webcamLabel')}>
          <div className="space-y-4">
            <Select
              onValueChange={(value) => onChange('webcamId', value)}
              value={values.webcamId}
            >
              <SelectTrigger className="w-full max-w-96">
                <SelectValue placeholder={t('webcamPlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {!hasDefaultVideoOption && (
                    <SelectItem value={DEFAULT_NAME}>
                      {t('defaultWebcam')}
                    </SelectItem>
                  )}
                  {videoDevices.map((device) => (
                    <SelectItem
                      key={device?.deviceId}
                      value={device?.deviceId || DEFAULT_NAME}
                    >
                      {device?.label.trim() || t('defaultWebcam')}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            <div className="group relative aspect-video w-full max-w-[28rem] overflow-hidden rounded-md border border-border bg-muted/40">
              <video
                ref={testVideoRef}
                autoPlay
                muted
                playsInline
                className={`h-full w-full object-cover transition-opacity duration-150 ${
                  values.mirrorOwnVideo ? '-scale-x-100' : ''
                } ${isVideoTesting ? 'opacity-100' : 'opacity-0'}`}
              />

              {!isVideoTesting && !isVideoStarting && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Button
                    variant="secondary"
                    onClick={() => void startWebcamTest()}
                  >
                    {t('startVideoPreviewBtn')}
                  </Button>
                </div>
              )}

              {(isVideoStarting ||
                (isVideoTesting && !isVideoPreviewReady)) && (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
                  {t('startingCamera')}
                </div>
              )}

              {isVideoTesting && (
                <div className="pointer-events-none absolute inset-0 flex items-start justify-end p-3 opacity-100 transition-opacity duration-150 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                  <Button
                    variant="secondary"
                    className="pointer-events-auto"
                    onClick={stopVideoTest}
                  >
                    {t('stopVideoPreviewBtn')}
                  </Button>
                </div>
              )}
            </div>

            {webcamTestError && (
              <Alert variant="destructive">
                <Info />
                <AlertDescription>{webcamTestError}</AlertDescription>
              </Alert>
            )}

            <ResolutionFpsControl
              framerate={values.webcamFramerate}
              resolution={values.webcamResolution}
              onFramerateChange={(value) => onChange('webcamFramerate', value)}
              onResolutionChange={(value) =>
                onChange('webcamResolution', value as Resolution)
              }
            />

            <Group label={t('mirrorOwnVideoLabel')}>
              <Switch
                checked={!!values.mirrorOwnVideo}
                onCheckedChange={(checked) =>
                  onChange('mirrorOwnVideo', checked)
                }
              />
            </Group>
          </div>
        </Group>
      </div>
    </SettingsSection>
  );
});

export { Devices };
