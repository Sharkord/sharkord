import { voiceLogger } from '@/helpers/browser-logger';
import type { AppData, Producer, Transport } from 'mediasoup-client/types';
import { useCallback, useEffect, useRef, useState } from 'react';

export type TransportStats = {
  bytesReceived: number;
  bytesSent: number;
  packetsReceived: number;
  packetsSent: number;
  packetsLost: number;
  rtt: number;
  jitter: number;
  timestamp: number;
};

export type ScreenShareStats = {
  codec: string;
  encoderImplementation: string;
  width: number;
  height: number;
  frameRate: number;
  bitrate: number;
  packetsSent: number;
  bytesSent: number;
  keyFramesEncoded: number;
  framesEncoded: number;
  qualityLimitationReason: string;
  simulcast: boolean;
  layers: ScreenShareLayerStats[];
  timestamp: number;
};

export type ScreenShareLayerStats = {
  id: string;
  rid: string;
  codec: string;
  width: number;
  height: number;
  frameRate: number;
  bitrate: number;
  packetsSent: number;
  bytesSent: number;
  keyFramesEncoded: number;
  framesEncoded: number;
  qualityLimitationReason: string;
};

type ParsedScreenShareStats = Omit<ScreenShareStats, 'bitrate' | 'layers'> & {
  layers: Omit<ScreenShareLayerStats, 'bitrate'>[];
};

export type TransportStatsData = {
  producer: TransportStats | null;
  consumer: TransportStats | null;
  screenShare: ScreenShareStats | null;
  totalBytesReceived: number;
  totalBytesSent: number;
  currentBitrateSent: number;
  currentBitrateReceived: number;
};

export type TransportStreamSample = {
  id: string;
  bytes: number;
  packets: number;
  packetsLost: number;
  jitter: number;
};

export type TransportAccumulator = {
  streams: Map<string, TransportStreamSample>;
  baselineReady: boolean;
  totalBytes: number;
  totalPackets: number;
  totalPacketsLost: number;
  lastTimestamp: number | null;
};

export type TransportAccumulatorResult = {
  bytesDelta: number;
  packetsDelta: number;
  packetsLostDelta: number;
  bitrate: number;
  jitter: number;
  totalBytes: number;
  totalPackets: number;
  totalPacketsLost: number;
};

const createTransportAccumulator = (): TransportAccumulator => ({
  streams: new Map(),
  baselineReady: false,
  totalBytes: 0,
  totalPackets: 0,
  totalPacketsLost: 0,
  lastTimestamp: null
});

export type CollectionGuard = {
  generation: number;
  activeGeneration: number | null;
};

const createCollectionGuard = (): CollectionGuard => ({
  generation: 0,
  activeGeneration: null
});

const bumpCollectionGeneration = (guard: CollectionGuard): number => {
  guard.generation += 1;
  guard.activeGeneration = null;

  return guard.generation;
};

const beginCollection = (guard: CollectionGuard): number | null => {
  if (guard.activeGeneration !== null) {
    return null;
  }

  guard.activeGeneration = guard.generation;

  return guard.generation;
};

const isCollectionStale = (
  guard: CollectionGuard,
  capturedGeneration: number
): boolean => capturedGeneration !== guard.generation;

const finishCollection = (
  guard: CollectionGuard,
  capturedGeneration: number
): void => {
  // only the run that owns the active slot may release it, so a stale run
  // cannot unlock a newer generation's in-flight collection
  if (guard.activeGeneration === capturedGeneration) {
    guard.activeGeneration = null;
  }
};

const getTransportStreamSamples = (
  statsReport: RTCStatsReport,
  isProducer: boolean
): TransportStreamSample[] => {
  const samples: TransportStreamSample[] = [];

  for (const stat of statsReport.values()) {
    if (stat.type === 'outbound-rtp' && isProducer) {
      samples.push({
        id: stat.id,
        bytes: stat.bytesSent || 0,
        packets: stat.packetsSent || 0,
        packetsLost: 0,
        jitter: 0
      });
    } else if (stat.type === 'inbound-rtp' && !isProducer) {
      samples.push({
        id: stat.id,
        bytes: stat.bytesReceived || 0,
        packets: stat.packetsReceived || 0,
        packetsLost: stat.packetsLost || 0,
        jitter: stat.jitter || 0
      });
    }
  }

  return samples;
};

const getTransportRtt = (statsReport: RTCStatsReport): number => {
  for (const stat of statsReport.values()) {
    if (stat.type === 'candidate-pair' && stat.state === 'succeeded') {
      return (stat.currentRoundTripTime || 0) * 1000;
    }
  }

  return 0;
};

const accumulateTransportStreams = (
  accumulator: TransportAccumulator,
  samples: TransportStreamSample[],
  now: number
): TransportAccumulatorResult => {
  let jitter = 0;

  for (const sample of samples) {
    jitter += sample.jitter;
  }

  if (!Number.isFinite(jitter)) {
    jitter = 0;
  }

  // a non-finite timestamp must not overwrite the last good one
  const timestamp = Number.isFinite(now) ? now : null;

  // the opening tick records the live stream ids as the baseline so the
  // pre-existing lifetime counters never appear as a session spike
  if (!accumulator.baselineReady) {
    accumulator.streams = new Map(samples.map((sample) => [sample.id, sample]));
    accumulator.baselineReady = true;
    accumulator.totalBytes = 0;
    accumulator.totalPackets = 0;
    accumulator.totalPacketsLost = 0;
    accumulator.lastTimestamp = timestamp;

    return {
      bytesDelta: 0,
      packetsDelta: 0,
      packetsLostDelta: 0,
      bitrate: 0,
      jitter,
      totalBytes: 0,
      totalPackets: 0,
      totalPacketsLost: 0
    };
  }

  const currentIds = new Set(samples.map((sample) => sample.id));
  let bytesDelta = 0;
  let packetsDelta = 0;
  let packetsLostDelta = 0;

  for (const sample of samples) {
    const previous = accumulator.streams.get(sample.id);

    if (previous) {
      bytesDelta += Math.max(0, sample.bytes - previous.bytes);
      packetsDelta += Math.max(0, sample.packets - previous.packets);
      packetsLostDelta += Math.max(
        0,
        sample.packetsLost - previous.packetsLost
      );
    } else {
      // a stream that appears after the baseline counts its initial counters
      // chromium can report a negative packetsLost for duplicate packets, so
      // the new stream contribution is clamped to keep the total monotonic
      bytesDelta += Math.max(0, sample.bytes);
      packetsDelta += Math.max(0, sample.packets);
      packetsLostDelta += Math.max(0, sample.packetsLost);
    }
  }

  // a vanished stream is pruned without subtracting its lifetime counters
  for (const id of accumulator.streams.keys()) {
    if (!currentIds.has(id)) {
      accumulator.streams.delete(id);
    }
  }

  for (const sample of samples) {
    accumulator.streams.set(sample.id, sample);
  }

  if (!Number.isFinite(bytesDelta)) {
    bytesDelta = 0;
  }

  if (!Number.isFinite(packetsDelta)) {
    packetsDelta = 0;
  }

  if (!Number.isFinite(packetsLostDelta)) {
    packetsLostDelta = 0;
  }

  accumulator.totalBytes += bytesDelta;
  accumulator.totalPackets += packetsDelta;
  accumulator.totalPacketsLost += packetsLostDelta;

  const timeDelta =
    accumulator.lastTimestamp === null || timestamp === null
      ? 0
      : (timestamp - accumulator.lastTimestamp) / 1000;

  const rawBitrate =
    timeDelta > 0 && bytesDelta > 0 ? bytesDelta / timeDelta : 0;
  const bitrate = Number.isFinite(rawBitrate) ? rawBitrate : 0;

  if (timestamp !== null) {
    accumulator.lastTimestamp = timestamp;
  }

  return {
    bytesDelta,
    packetsDelta,
    packetsLostDelta,
    bitrate,
    jitter,
    totalBytes: accumulator.totalBytes,
    totalPackets: accumulator.totalPackets,
    totalPacketsLost: accumulator.totalPacketsLost
  };
};

const useTransportStats = () => {
  const [stats, setStats] = useState<TransportStatsData>({
    producer: null,
    consumer: null,
    screenShare: null,
    totalBytesReceived: 0,
    totalBytesSent: 0,
    currentBitrateSent: 0,
    currentBitrateReceived: 0
  });

  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const intervalMsRef = useRef(1000);
  const subscriberCountRef = useRef(0);
  const producerTransportRef = useRef<Transport | null>(null);
  const consumerTransportRef = useRef<Transport | null>(null);
  const screenShareProducerRef = useRef<Producer<AppData> | null>(null);
  const producerAccumulatorRef = useRef<TransportAccumulator>(
    createTransportAccumulator()
  );
  const consumerAccumulatorRef = useRef<TransportAccumulator>(
    createTransportAccumulator()
  );
  const collectionGuardRef = useRef<CollectionGuard>(createCollectionGuard());
  const previousScreenShareStatsRef = useRef<{
    bytesSent: number;
    layerBytesSent: Map<string, number>;
    timestamp: number;
  } | null>(null);

  const parseScreenShareStats = useCallback(
    (statsReport: RTCStatsReport): ParsedScreenShareStats | null => {
      let codec = '';
      let encoderImplementation = '';
      let width = 0;
      let height = 0;
      let frameRate = 0;
      let packetsSent = 0;
      let bytesSent = 0;
      let keyFramesEncoded = 0;
      let framesEncoded = 0;
      let qualityLimitationReason = 'none';

      const codecMap = new Map<string, string>();
      const layers: Omit<ScreenShareLayerStats, 'bitrate'>[] = [];

      for (const stat of statsReport.values()) {
        if (stat.type === 'codec') {
          codecMap.set(stat.id, stat.mimeType || '');
        }
      }

      for (const stat of statsReport.values()) {
        if (stat.type === 'outbound-rtp' && stat.kind === 'video') {
          const layerBytesSent = stat.bytesSent || 0;
          const layerPacketsSent = stat.packetsSent || 0;
          const layerFrameRate = stat.framesPerSecond || 0;
          const layerWidth = stat.frameWidth || 0;
          const layerHeight = stat.frameHeight || 0;
          const layerKeyFramesEncoded = stat.keyFramesEncoded || 0;
          const layerFramesEncoded = stat.framesEncoded || 0;
          const layerQualityLimitationReason =
            stat.qualityLimitationReason || 'none';
          const layerCodec =
            stat.codecId && codecMap.has(stat.codecId)
              ? codecMap.get(stat.codecId)!
              : '';

          bytesSent += layerBytesSent;
          packetsSent += layerPacketsSent;
          frameRate = Math.max(frameRate, layerFrameRate);
          width = Math.max(width, layerWidth);
          height = Math.max(height, layerHeight);
          keyFramesEncoded += layerKeyFramesEncoded;
          framesEncoded += layerFramesEncoded;

          if (layerQualityLimitationReason !== 'none') {
            qualityLimitationReason = layerQualityLimitationReason;
          }

          if (!encoderImplementation && stat.encoderImplementation) {
            encoderImplementation = stat.encoderImplementation;
          }

          if (stat.codecId && codecMap.has(stat.codecId)) {
            codec = codecMap.get(stat.codecId)!;
          }

          layers.push({
            id: stat.id,
            rid: stat.rid || stat.id,
            codec: layerCodec,
            width: layerWidth,
            height: layerHeight,
            frameRate: layerFrameRate,
            packetsSent: layerPacketsSent,
            bytesSent: layerBytesSent,
            keyFramesEncoded: layerKeyFramesEncoded,
            framesEncoded: layerFramesEncoded,
            qualityLimitationReason: layerQualityLimitationReason
          });
        }
      }

      if (!width && !height && !bytesSent) {
        return null;
      }

      return {
        codec,
        encoderImplementation,
        width,
        height,
        frameRate,
        packetsSent,
        bytesSent,
        keyFramesEncoded,
        framesEncoded,
        qualityLimitationReason,
        simulcast: layers.length > 1,
        layers,
        timestamp: Date.now()
      };
    },
    []
  );

  const collectStats = useCallback(async () => {
    if (!producerTransportRef.current && !consumerTransportRef.current) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }

      voiceLogger.info('stats: monitoring stopped', {
        reason: 'transports closed'
      });
      return;
    }

    const guard = collectionGuardRef.current;
    const capturedGeneration = beginCollection(guard);

    // an overlapping tick skips while the previous getStats is still awaiting
    if (capturedGeneration === null) {
      return;
    }

    try {
      const now = Date.now();
      let producerStats: TransportStats | null = null;
      let consumerStats: TransportStats | null = null;
      let currentBitrateSent = 0;
      let currentBitrateReceived = 0;

      if (producerTransportRef.current) {
        try {
          const producerStatsReport =
            await producerTransportRef.current.getStats();

          if (isCollectionStale(guard, capturedGeneration)) {
            return;
          }

          const producerSamples = getTransportStreamSamples(
            producerStatsReport,
            true
          );
          const producerResult = accumulateTransportStreams(
            producerAccumulatorRef.current,
            producerSamples,
            now
          );

          producerStats = {
            bytesReceived: 0,
            bytesSent: producerResult.totalBytes,
            packetsReceived: 0,
            packetsSent: producerResult.totalPackets,
            packetsLost: 0,
            rtt: getTransportRtt(producerStatsReport),
            jitter: 0,
            timestamp: now
          };
          currentBitrateSent = producerResult.bitrate;
        } catch {
          if (!isCollectionStale(guard, capturedGeneration)) {
            producerTransportRef.current = null;
          }
        }
      }

      if (consumerTransportRef.current) {
        try {
          const consumerStatsReport =
            await consumerTransportRef.current.getStats();

          if (isCollectionStale(guard, capturedGeneration)) {
            return;
          }

          const consumerSamples = getTransportStreamSamples(
            consumerStatsReport,
            false
          );
          const consumerResult = accumulateTransportStreams(
            consumerAccumulatorRef.current,
            consumerSamples,
            now
          );

          consumerStats = {
            bytesReceived: consumerResult.totalBytes,
            bytesSent: 0,
            packetsReceived: consumerResult.totalPackets,
            packetsSent: 0,
            packetsLost: consumerResult.totalPacketsLost,
            rtt: getTransportRtt(consumerStatsReport),
            jitter: consumerResult.jitter,
            timestamp: now
          };
          currentBitrateReceived = consumerResult.bitrate;
        } catch {
          if (!isCollectionStale(guard, capturedGeneration)) {
            consumerTransportRef.current = null;
          }
        }
      }

      let screenShareStatsResult: ScreenShareStats | null = null;

      if (
        screenShareProducerRef.current &&
        !screenShareProducerRef.current.closed
      ) {
        try {
          const screenShareReport =
            await screenShareProducerRef.current.getStats();

          if (isCollectionStale(guard, capturedGeneration)) {
            return;
          }

          const parsed = parseScreenShareStats(screenShareReport);

          if (parsed) {
            let screenShareBitrate = 0;
            const prev = previousScreenShareStatsRef.current;

            if (prev && parsed.bytesSent > prev.bytesSent) {
              const timeDelta = (parsed.timestamp - prev.timestamp) / 1000;

              if (timeDelta > 0) {
                screenShareBitrate =
                  (parsed.bytesSent - prev.bytesSent) / timeDelta;
              }
            }

            const layerBytesSent = new Map<string, number>();
            const layers = parsed.layers.map((layer) => {
              let layerBitrate = 0;

              if (prev) {
                const previousBytesSent = prev.layerBytesSent.get(layer.id);
                const timeDelta = (parsed.timestamp - prev.timestamp) / 1000;

                if (
                  previousBytesSent !== undefined &&
                  layer.bytesSent > previousBytesSent &&
                  timeDelta > 0
                ) {
                  layerBitrate =
                    (layer.bytesSent - previousBytesSent) / timeDelta;
                }
              }

              layerBytesSent.set(layer.id, layer.bytesSent);

              return {
                ...layer,
                bitrate: layerBitrate
              };
            });

            previousScreenShareStatsRef.current = {
              bytesSent: parsed.bytesSent,
              layerBytesSent,
              timestamp: parsed.timestamp
            };

            screenShareStatsResult = {
              ...parsed,
              layers,
              bitrate: screenShareBitrate
            };
          }
        } catch {
          if (!isCollectionStale(guard, capturedGeneration)) {
            screenShareProducerRef.current = null;
            previousScreenShareStatsRef.current = null;
          }
        }
      } else {
        previousScreenShareStatsRef.current = null;
      }

      if (isCollectionStale(guard, capturedGeneration)) {
        return;
      }

      if (!producerTransportRef.current && !consumerTransportRef.current) {
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }

        voiceLogger.info('stats: monitoring stopped', {
          reason: 'all transports closed'
        });
        return;
      }

      setStats({
        producer: producerStats,
        consumer: consumerStats,
        screenShare: screenShareStatsResult,
        totalBytesReceived: consumerAccumulatorRef.current.totalBytes,
        totalBytesSent: producerAccumulatorRef.current.totalBytes,
        currentBitrateSent,
        currentBitrateReceived
      });
    } catch (error) {
      if (!isCollectionStale(guard, capturedGeneration)) {
        voiceLogger.error('stats: collection failed', error);
      }
    } finally {
      finishCollection(guard, capturedGeneration);
    }
  }, [parseScreenShareStats]);

  const applyPolling = useCallback(() => {
    const hasTransport =
      !!producerTransportRef.current || !!consumerTransportRef.current;
    const shouldPoll = hasTransport && subscriberCountRef.current > 0;

    if (shouldPoll === !!intervalRef.current) return;

    if (!shouldPoll) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }

      return;
    }

    collectStats();
    intervalRef.current = setInterval(collectStats, intervalMsRef.current);
  }, [collectStats]);

  // polling only runs while something is displaying the numbers: getStats on
  // three transports every second is real battery on a laptop
  const subscribe = useCallback(() => {
    subscriberCountRef.current += 1;
    applyPolling();

    return () => {
      subscriberCountRef.current = Math.max(0, subscriberCountRef.current - 1);
      applyPolling();
    };
  }, [applyPolling]);

  const startMonitoring = useCallback(
    (
      producerTransport?: Transport | null,
      consumerTransport?: Transport | null,
      intervalMs: number = 1000
    ) => {
      const nextProducerTransport = producerTransport || null;
      const nextConsumerTransport = consumerTransport || null;

      const transportsChanged =
        producerTransportRef.current !== nextProducerTransport ||
        consumerTransportRef.current !== nextConsumerTransport;

      // a real transport replacement invalidates any in-flight collection
      if (transportsChanged) {
        bumpCollectionGeneration(collectionGuardRef.current);
      }

      // a replaced transport starts a fresh baseline, a reused one keeps it
      if (producerTransportRef.current !== nextProducerTransport) {
        producerAccumulatorRef.current = createTransportAccumulator();
      }

      if (consumerTransportRef.current !== nextConsumerTransport) {
        consumerAccumulatorRef.current = createTransportAccumulator();
      }

      producerTransportRef.current = nextProducerTransport;
      consumerTransportRef.current = nextConsumerTransport;
      intervalMsRef.current = intervalMs;

      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }

      applyPolling();
    },
    [applyPolling]
  );

  const setScreenShareProducer = useCallback(
    (producer: Producer<AppData> | null | undefined) => {
      screenShareProducerRef.current = producer || null;

      if (!producer) {
        previousScreenShareStatsRef.current = null;

        setStats((prev) => ({
          ...prev,
          screenShare: null
        }));
      }
    },
    []
  );

  const stopMonitoring = useCallback(() => {
    bumpCollectionGeneration(collectionGuardRef.current);

    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    producerTransportRef.current = null;
    consumerTransportRef.current = null;
    screenShareProducerRef.current = null;
    producerAccumulatorRef.current = createTransportAccumulator();
    consumerAccumulatorRef.current = createTransportAccumulator();

    voiceLogger.info('stats: monitoring stopped', {
      reason: 'session teardown'
    });
  }, []);

  const resetStats = useCallback(() => {
    bumpCollectionGeneration(collectionGuardRef.current);

    setStats({
      producer: null,
      consumer: null,
      screenShare: null,
      totalBytesReceived: 0,
      totalBytesSent: 0,
      currentBitrateSent: 0,
      currentBitrateReceived: 0
    });

    producerAccumulatorRef.current = createTransportAccumulator();
    consumerAccumulatorRef.current = createTransportAccumulator();

    previousScreenShareStatsRef.current = null;

    voiceLogger.info('stats: reset');
  }, []);

  const printStats = useCallback(() => {
    voiceLogger.info('stats: current', { stats });
  }, [stats]);

  useEffect(() => {
    window.sharkordDebug = {
      ...window.sharkordDebug,
      printVoiceStats: printStats
    };

    return () => {
      delete window.sharkordDebug?.printVoiceStats;
    };
  }, [printStats]);

  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, []);

  return {
    stats,
    startMonitoring,
    stopMonitoring,
    subscribe,
    resetStats,
    setScreenShareProducer
  };
};

export {
  accumulateTransportStreams,
  beginCollection,
  bumpCollectionGeneration,
  createCollectionGuard,
  createTransportAccumulator,
  finishCollection,
  getTransportStreamSamples,
  isCollectionStale,
  useTransportStats
};
