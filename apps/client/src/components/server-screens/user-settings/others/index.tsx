import { LanguageSwitcher } from '@/components/language-switcher';
import { useSettingsForm } from '@/components/server-screens/settings-shell/use-settings-form';
import {
  setAlwaysShowAllEmbeds,
  setAutoJoinLastChannel,
  setAutoLoadYoutubeEmbeds,
  setCloseVoiceChatOnLeave,
  setConvertAsciiEmoji,
  setDisableEmbeds,
  setFreezeAnimatedAvatars,
  setMuteStreamAudioByDefault,
  setPauseNewStreamsByDefault,
  setStartOnChannelList,
  setVoiceChatFollowsVoice
} from '@/features/app/actions';
import {
  useAlwaysShowAllEmbeds,
  useAutoJoinLastChannel,
  useAutoLoadYoutubeEmbeds,
  useCloseVoiceChatOnLeave,
  useConvertAsciiEmoji,
  useDisableEmbeds,
  useFreezeAnimatedAvatars,
  useMuteStreamAudioByDefault,
  usePauseNewStreamsByDefault,
  useStartOnChannelList,
  useVoiceChatFollowsVoice
} from '@/features/app/hooks';
import {
  Group,
  MEDIA_QUERY,
  SettingsSection,
  Switch,
  useMediaQuery
} from '@sharkord/ui';
import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

type TOthersValues = {
  autoJoinLastChannel: boolean;
  voiceChatFollowsVoice: boolean;
  closeVoiceChatOnLeave: boolean;
  freezeAnimatedAvatars: boolean;
  autoLoadYoutubeEmbeds: boolean;
  alwaysShowAllEmbeds: boolean;
  disableEmbeds: boolean;
  convertAsciiEmoji: boolean;
  pauseNewStreamsByDefault: boolean;
  muteStreamAudioByDefault: boolean;
  startOnChannelList: boolean;
};

const Others = memo(() => {
  const { t } = useTranslation('settings');
  const autoJoinLastChannel = useAutoJoinLastChannel();
  const voiceChatFollowsVoice = useVoiceChatFollowsVoice();
  const closeVoiceChatOnLeave = useCloseVoiceChatOnLeave();
  const freezeAnimatedAvatars = useFreezeAnimatedAvatars();
  const autoLoadYoutubeEmbeds = useAutoLoadYoutubeEmbeds();
  const alwaysShowAllEmbeds = useAlwaysShowAllEmbeds();
  const disableEmbeds = useDisableEmbeds();
  const convertAsciiEmoji = useConvertAsciiEmoji();
  const pauseNewStreamsByDefault = usePauseNewStreamsByDefault();
  const muteStreamAudioByDefault = useMuteStreamAudioByDefault();
  const startOnChannelList = useStartOnChannelList();
  const isWideScreen = useMediaQuery(MEDIA_QUERY.md);

  const onSave = useCallback(async (values: TOthersValues) => {
    setAutoJoinLastChannel(values.autoJoinLastChannel);
    setVoiceChatFollowsVoice(values.voiceChatFollowsVoice);
    setCloseVoiceChatOnLeave(values.closeVoiceChatOnLeave);
    setFreezeAnimatedAvatars(values.freezeAnimatedAvatars);
    setAutoLoadYoutubeEmbeds(values.autoLoadYoutubeEmbeds);
    setAlwaysShowAllEmbeds(values.alwaysShowAllEmbeds);
    setDisableEmbeds(values.disableEmbeds);
    setConvertAsciiEmoji(values.convertAsciiEmoji);
    setPauseNewStreamsByDefault(values.pauseNewStreamsByDefault);
    setMuteStreamAudioByDefault(values.muteStreamAudioByDefault);
    setStartOnChannelList(values.startOnChannelList);
  }, []);

  const { values, onChange } = useSettingsForm<TOthersValues>({
    initialValues: {
      autoJoinLastChannel,
      voiceChatFollowsVoice,
      closeVoiceChatOnLeave,
      freezeAnimatedAvatars,
      autoLoadYoutubeEmbeds,
      alwaysShowAllEmbeds,
      disableEmbeds,
      convertAsciiEmoji,
      pauseNewStreamsByDefault,
      muteStreamAudioByDefault,
      startOnChannelList
    },
    onSave,
    successMessage: t('othersUpdated'),
    errorMessage: t('failedUpdateOthers')
  });

  const handleAutoJoinChange = useCallback(
    (value: boolean) => onChange('autoJoinLastChannel', value),
    [onChange]
  );

  const handleVoiceChatFollowsVoiceChange = useCallback(
    (value: boolean) => onChange('voiceChatFollowsVoice', value),
    [onChange]
  );

  const handleCloseVoiceChatOnLeaveChange = useCallback(
    (value: boolean) => onChange('closeVoiceChatOnLeave', value),
    [onChange]
  );

  const handleFreezeAnimatedAvatarsChange = useCallback(
    (value: boolean) => onChange('freezeAnimatedAvatars', value),
    [onChange]
  );

  const handleAutoLoadYoutubeEmbedsChange = useCallback(
    (value: boolean) => onChange('autoLoadYoutubeEmbeds', value),
    [onChange]
  );

  const handleAlwaysShowAllEmbedsChange = useCallback(
    (value: boolean) => onChange('alwaysShowAllEmbeds', value),
    [onChange]
  );

  const handleDisableEmbedsChange = useCallback(
    (value: boolean) => onChange('disableEmbeds', value),
    [onChange]
  );

  const handleConvertAsciiEmojiChange = useCallback(
    (value: boolean) => onChange('convertAsciiEmoji', value),
    [onChange]
  );

  const handlePauseNewStreamsByDefaultChange = useCallback(
    (value: boolean) => onChange('pauseNewStreamsByDefault', value),
    [onChange]
  );

  const handleMuteStreamAudioByDefaultChange = useCallback(
    (value: boolean) => onChange('muteStreamAudioByDefault', value),
    [onChange]
  );

  const handleStartOnChannelListChange = useCallback(
    (value: boolean) => onChange('startOnChannelList', value),
    [onChange]
  );

  return (
    <SettingsSection title={t('othersTitle')} description={t('othersDesc')}>
      <Group
        label={t('autoJoinLastChannelLabel')}
        description={t('autoJoinLastChannelDesc')}
      >
        <Switch
          checked={values.autoJoinLastChannel}
          onCheckedChange={handleAutoJoinChange}
        />
      </Group>

      <Group
        label={t('voiceChatFollowsVoiceLabel')}
        description={t('voiceChatFollowsVoiceDesc')}
      >
        <Switch
          checked={values.voiceChatFollowsVoice}
          onCheckedChange={handleVoiceChatFollowsVoiceChange}
        />
      </Group>

      <Group
        label={t('closeVoiceChatOnLeaveLabel')}
        description={t('closeVoiceChatOnLeaveDesc')}
      >
        <Switch
          checked={values.closeVoiceChatOnLeave}
          onCheckedChange={handleCloseVoiceChatOnLeaveChange}
        />
      </Group>

      <Group
        label={t('freezeAnimatedAvatarsLabel')}
        description={t('freezeAnimatedAvatarsDesc')}
      >
        <Switch
          checked={values.freezeAnimatedAvatars}
          onCheckedChange={handleFreezeAnimatedAvatarsChange}
        />
      </Group>

      <Group
        label={t('autoLoadYoutubeEmbedsLabel')}
        description={t('autoLoadYoutubeEmbedsDesc')}
      >
        <Switch
          checked={values.autoLoadYoutubeEmbeds}
          onCheckedChange={handleAutoLoadYoutubeEmbedsChange}
        />
      </Group>

      <Group
        label={t('alwaysShowAllEmbedsLabel')}
        description={t('alwaysShowAllEmbedsDesc')}
      >
        <Switch
          checked={values.alwaysShowAllEmbeds}
          onCheckedChange={handleAlwaysShowAllEmbedsChange}
        />
      </Group>

      <Group
        label={t('disableEmbedsLabel')}
        description={t('disableEmbedsDesc')}
      >
        <Switch
          checked={values.disableEmbeds}
          onCheckedChange={handleDisableEmbedsChange}
        />
      </Group>

      <Group
        label={t('convertAsciiEmojiLabel')}
        description={t('convertAsciiEmojiDesc')}
      >
        <Switch
          checked={values.convertAsciiEmoji}
          onCheckedChange={handleConvertAsciiEmojiChange}
        />
      </Group>

      <Group
        label={t('pauseNewStreamsByDefaultLabel')}
        description={t('pauseNewStreamsByDefaultDesc')}
      >
        <Switch
          checked={values.pauseNewStreamsByDefault}
          onCheckedChange={handlePauseNewStreamsByDefaultChange}
        />
      </Group>

      <Group
        label={t('muteStreamAudioByDefaultLabel')}
        description={t('muteStreamAudioByDefaultDesc')}
      >
        <Switch
          checked={values.muteStreamAudioByDefault}
          onCheckedChange={handleMuteStreamAudioByDefaultChange}
        />
      </Group>

      {!isWideScreen && (
        <Group
          label={t('startOnChannelListLabel')}
          description={t('startOnChannelListDesc')}
        >
          <Switch
            checked={values.startOnChannelList}
            onCheckedChange={handleStartOnChannelListChange}
          />
        </Group>
      )}

      <Group label={t('languageLabel')} description={t('languageDesc')}>
        <LanguageSwitcher />
      </Group>
    </SettingsSection>
  );
});

export { Others };
