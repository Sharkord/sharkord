import { afterEach, describe, expect, test } from 'bun:test';
import type { PlainTransport, Producer } from 'mediasoup/types';
import { VoiceRuntime } from '../../runtimes/voice';
import { createUnloadContext } from '../create-context';
import { pluginLogger } from '../plugin-logger';

const CHANNEL_ID = 9502;

let runtime: VoiceRuntime | undefined;
let transport: PlainTransport | undefined;

const ctx = createUnloadContext({
  pluginId: 'plugin-a',
  scopedLogger: pluginLogger.createScopedLogger('plugin-a'),
  pluginPath: '',
  dataPath: '',
  setUiEnabled: () => {}
});

const startAudioProducer = async (): Promise<Producer> => {
  runtime = new VoiceRuntime(CHANNEL_ID);

  await runtime.init();

  transport = await runtime.getRouter().createPlainTransport({
    listenInfo: { protocol: 'udp', ip: '127.0.0.1' }
  });

  return transport.produce({
    kind: 'audio',
    rtpParameters: {
      codecs: [
        {
          mimeType: 'audio/opus',
          payloadType: 100,
          clockRate: 48000,
          channels: 2
        }
      ],
      encodings: [{ ssrc: 22222222 }]
    }
  });
};

afterEach(async () => {
  transport?.close();
  transport = undefined;

  await runtime?.destroy();
  runtime = undefined;
});

describe('voice.createStream', () => {
  test('should put the owner into the channel state', async () => {
    const audio = await startAudioProducer();

    const { streamId } = ctx.voice.createStream({
      channelId: CHANNEL_ID,
      title: 'OBS',
      key: 'obs',
      ownerUserId: 2,
      producers: { audio }
    });

    expect(runtime!.getState().externalStreams[streamId]!.ownerUserId).toBe(2);
  });

  test('should leave a stream without an owner unowned', async () => {
    const audio = await startAudioProducer();

    const { streamId } = ctx.voice.createStream({
      channelId: CHANNEL_ID,
      title: 'Music',
      key: 'music',
      producers: { audio }
    });

    expect(
      runtime!.getState().externalStreams[streamId]!.ownerUserId
    ).toBeUndefined();
  });

  test('should create a stream that only renders a component', async () => {
    runtime = new VoiceRuntime(CHANNEL_ID);

    await runtime.init();

    const component = { name: 'player', props: { videoId: 'abc' } };

    const { streamId } = ctx.voice.createStream({
      channelId: CHANNEL_ID,
      title: 'Watch Together',
      key: 'watch',
      component
    });

    const stream = runtime.getState().externalStreams[streamId]!;

    expect(stream.component).toEqual(component);
    expect(stream.tracks).toEqual({ audio: false, video: false });
  });

  test('should replace the component on update', async () => {
    runtime = new VoiceRuntime(CHANNEL_ID);

    await runtime.init();

    const handle = ctx.voice.createStream({
      channelId: CHANNEL_ID,
      title: 'Watch Together',
      key: 'watch',
      component: { name: 'player', props: { videoId: 'abc' } }
    });

    handle.update({ component: { name: 'player', props: { videoId: 'xyz' } } });

    expect(
      runtime.getState().externalStreams[handle.streamId]!.component
    ).toEqual({ name: 'player', props: { videoId: 'xyz' } });

    handle.update({ title: 'Renamed' });

    expect(
      runtime.getState().externalStreams[handle.streamId]!.component
    ).toEqual({ name: 'player', props: { videoId: 'xyz' } });
  });

  test('should add a component to a stream with media and remove it again', async () => {
    const audio = await startAudioProducer();

    const handle = ctx.voice.createStream({
      channelId: CHANNEL_ID,
      title: 'Music',
      key: 'music',
      producers: { audio }
    });

    handle.update({ component: { name: 'visualizer' } });

    expect(runtime!.getState().externalStreams[handle.streamId]).toMatchObject({
      component: { name: 'visualizer' },
      tracks: { audio: true, video: false }
    });

    handle.update({ component: null });

    const stream = runtime!.getState().externalStreams[handle.streamId]!;

    expect(stream.component).toBeUndefined();
    expect(stream.tracks).toEqual({ audio: true, video: false });
  });
});
