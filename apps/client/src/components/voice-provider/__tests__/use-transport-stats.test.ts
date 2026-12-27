import { describe, expect, test } from 'bun:test';
import {
  accumulateTransportStreams,
  beginCollection,
  bumpCollectionGeneration,
  createCollectionGuard,
  createTransportAccumulator,
  finishCollection,
  getTransportStreamSamples,
  isCollectionStale,
  type TransportStreamSample
} from '../hooks/use-transport-stats';

const sample = (
  id: string,
  bytes: number,
  packets: number,
  packetsLost = 0,
  jitter = 0
): TransportStreamSample => ({
  id,
  bytes,
  packets,
  packetsLost,
  jitter
});

describe('transport stats baseline', () => {
  test('records the opening stream ids without adding lifetime counters', () => {
    const accumulator = createTransportAccumulator();
    const result = accumulateTransportStreams(
      accumulator,
      [sample('OT01', 1000, 10)],
      1000
    );

    expect(result.totalBytes).toBe(0);
    expect(result.totalPackets).toBe(0);
    expect(result.totalPacketsLost).toBe(0);
    expect(result.bitrate).toBe(0);
    expect(accumulator.baselineReady).toBe(true);
    expect(accumulator.streams.get('OT01')?.bytes).toBe(1000);
    expect(accumulator.streams.get('OT01')?.packets).toBe(10);
  });

  test('grows only from the baseline on the next tick', () => {
    const accumulator = createTransportAccumulator();

    accumulateTransportStreams(accumulator, [sample('OT01', 1000, 10)], 1000);

    const result = accumulateTransportStreams(
      accumulator,
      [sample('OT01', 3000, 30)],
      2000
    );

    expect(result.bytesDelta).toBe(2000);
    expect(result.packetsDelta).toBe(20);
    expect(result.bitrate).toBe(2000);
    expect(result.totalBytes).toBe(2000);
    expect(result.totalPackets).toBe(20);
  });
});

describe('transport stats steady state', () => {
  test('keeps byte, packet and bitrate totals monotonic across ticks', () => {
    const accumulator = createTransportAccumulator();

    accumulateTransportStreams(accumulator, [sample('OT01', 1000, 10)], 1000);

    const first = accumulateTransportStreams(
      accumulator,
      [sample('OT01', 3000, 30)],
      2000
    );
    const second = accumulateTransportStreams(
      accumulator,
      [sample('OT01', 4000, 40)],
      3000
    );

    expect(first.totalBytes).toBe(2000);
    expect(first.totalPackets).toBe(20);
    expect(first.bitrate).toBe(2000);
    expect(second.totalBytes).toBe(3000);
    expect(second.totalPackets).toBe(30);
    expect(second.bitrate).toBe(1000);
  });
});

describe('transport stats producer replacement', () => {
  test('keeps totals monotonic when an outbound stream is replaced', () => {
    const accumulator = createTransportAccumulator();

    accumulateTransportStreams(accumulator, [sample('OT01', 1000, 10)], 1000);

    const before = accumulateTransportStreams(
      accumulator,
      [sample('OT01', 2000, 20)],
      2000
    );

    expect(before.totalBytes).toBe(1000);
    expect(before.totalPackets).toBe(10);

    const after = accumulateTransportStreams(
      accumulator,
      [sample('OT02', 500, 5)],
      3000
    );

    expect(after.bytesDelta).toBe(500);
    expect(after.packetsDelta).toBe(5);
    expect(after.totalBytes).toBe(1500);
    expect(after.totalPackets).toBe(15);
    expect(after.bitrate).toBe(500);
    expect(accumulator.streams.has('OT01')).toBe(false);
    expect(accumulator.streams.has('OT02')).toBe(true);
  });
});

describe('transport stats producer closure', () => {
  test('keeps the microphone rate when simulcast video and screen audio close', () => {
    const accumulator = createTransportAccumulator();
    const baseline = [
      sample('OTV0', 100, 10),
      sample('OTV1', 200, 20),
      sample('OTV2', 300, 30),
      sample('OTSA', 400, 40),
      sample('OTMIC', 500, 50)
    ];

    accumulateTransportStreams(accumulator, baseline, 1000);

    const grown = baseline.map((stream) =>
      sample(stream.id, stream.bytes + 100, stream.packets + 10)
    );
    const first = accumulateTransportStreams(accumulator, grown, 2000);

    expect(first.totalBytes).toBe(500);
    expect(first.totalPackets).toBe(50);
    expect(first.bitrate).toBe(500);

    const second = accumulateTransportStreams(
      accumulator,
      [sample('OTMIC', 700, 70)],
      3000
    );

    expect(second.bytesDelta).toBe(100);
    expect(second.packetsDelta).toBe(10);
    expect(second.totalBytes).toBe(600);
    expect(second.totalPackets).toBe(60);
    expect(second.bitrate).toBe(100);
    expect(accumulator.streams.size).toBe(1);
    expect(accumulator.streams.has('OTMIC')).toBe(true);
  });
});

describe('transport stats inbound replacement', () => {
  test('keeps received totals and packet loss monotonic when an inbound stream vanishes', () => {
    const accumulator = createTransportAccumulator();

    accumulateTransportStreams(
      accumulator,
      [sample('IT01', 1000, 10), sample('IT02', 2000, 20, 2)],
      1000
    );

    const first = accumulateTransportStreams(
      accumulator,
      [sample('IT01', 1500, 15, 1), sample('IT02', 2500, 25, 3)],
      2000
    );

    expect(first.totalBytes).toBe(1000);
    expect(first.totalPackets).toBe(10);
    expect(first.totalPacketsLost).toBe(2);
    expect(first.bitrate).toBe(1000);

    const second = accumulateTransportStreams(
      accumulator,
      [sample('IT03', 500, 5, 0)],
      3000
    );

    expect(second.bytesDelta).toBe(500);
    expect(second.packetsDelta).toBe(5);
    expect(second.totalBytes).toBe(1500);
    expect(second.totalPackets).toBe(15);
    expect(second.totalPacketsLost).toBe(2);
    expect(second.bitrate).toBe(500);
    expect(accumulator.streams.has('IT01')).toBe(false);
    expect(accumulator.streams.has('IT02')).toBe(false);
    expect(accumulator.streams.has('IT03')).toBe(true);
  });
});

describe('transport stats reset', () => {
  test('a fresh accumulator clears maps and re-arms the baseline', () => {
    const accumulator = createTransportAccumulator();

    accumulateTransportStreams(accumulator, [sample('OT01', 1000, 10)], 1000);
    accumulateTransportStreams(accumulator, [sample('OT01', 2000, 20)], 2000);

    expect(accumulator.totalBytes).toBe(1000);
    expect(accumulator.streams.size).toBe(1);

    const reset = createTransportAccumulator();

    expect(reset.streams.size).toBe(0);
    expect(reset.baselineReady).toBe(false);
    expect(reset.totalBytes).toBe(0);
    expect(reset.totalPackets).toBe(0);
    expect(reset.totalPacketsLost).toBe(0);
    expect(reset.lastTimestamp).toBeNull();

    const first = accumulateTransportStreams(
      reset,
      [sample('OT02', 5000, 50)],
      3000
    );

    expect(first.totalBytes).toBe(0);
    expect(first.totalPackets).toBe(0);
    expect(first.bitrate).toBe(0);
    expect(reset.streams.get('OT02')?.bytes).toBe(5000);
  });
});

describe('transport stats report parsing', () => {
  test('reads outbound and inbound stream ids separately', () => {
    const report = new Map([
      [
        'OT01',
        {
          id: 'OT01',
          type: 'outbound-rtp',
          bytesSent: 100,
          packetsSent: 10
        }
      ],
      [
        'IT01',
        {
          id: 'IT01',
          type: 'inbound-rtp',
          bytesReceived: 200,
          packetsReceived: 20,
          packetsLost: 1,
          jitter: 0.5
        }
      ],
      [
        'CP01',
        {
          id: 'CP01',
          type: 'candidate-pair',
          state: 'succeeded',
          currentRoundTripTime: 0.02
        }
      ]
    ]) as unknown as RTCStatsReport;

    expect(getTransportStreamSamples(report, true)).toEqual([
      sample('OT01', 100, 10)
    ]);
    expect(getTransportStreamSamples(report, false)).toEqual([
      sample('IT01', 200, 20, 1, 0.5)
    ]);
  });
});

describe('transport stats inbound loss clamping', () => {
  test('a new inbound stream with negative packetsLost keeps totals monotonic', () => {
    const accumulator = createTransportAccumulator();

    accumulateTransportStreams(
      accumulator,
      [sample('IT01', 1000, 10, 2)],
      1000
    );

    const first = accumulateTransportStreams(
      accumulator,
      [sample('IT01', 1500, 15, 3)],
      2000
    );

    expect(first.totalPacketsLost).toBe(1);

    const second = accumulateTransportStreams(
      accumulator,
      [sample('IT02', 500, 5, -3)],
      3000
    );

    expect(second.packetsLostDelta).toBe(0);
    expect(second.totalPacketsLost).toBe(1);
    expect(accumulator.totalPacketsLost).toBe(1);
    expect(accumulator.totalPacketsLost).toBeGreaterThanOrEqual(0);
  });

  test('a negative packetsLost on the first post-baseline stream stays non-negative', () => {
    const accumulator = createTransportAccumulator();

    accumulateTransportStreams(
      accumulator,
      [sample('IT01', 1000, 10, 0)],
      1000
    );

    const result = accumulateTransportStreams(
      accumulator,
      [sample('IT02', 500, 5, -3)],
      2000
    );

    expect(result.packetsLostDelta).toBe(0);
    expect(result.totalPacketsLost).toBe(0);
  });
});

describe('transport stats timestamp guards', () => {
  test('equal or backward timestamps return zero bitrate without corrupting totals', () => {
    const accumulator = createTransportAccumulator();

    accumulateTransportStreams(accumulator, [sample('OT01', 1000, 10)], 1000);

    const equal = accumulateTransportStreams(
      accumulator,
      [sample('OT01', 2000, 20)],
      1000
    );

    expect(equal.bitrate).toBe(0);
    expect(equal.totalBytes).toBe(1000);
    expect(equal.totalPackets).toBe(10);

    const backward = accumulateTransportStreams(
      accumulator,
      [sample('OT01', 3000, 30)],
      900
    );

    expect(backward.bitrate).toBe(0);
    expect(backward.totalBytes).toBe(2000);
    expect(backward.totalPackets).toBe(20);
  });

  test('non-finite now returns zero bitrate and preserves the prior lastTimestamp', () => {
    const accumulator = createTransportAccumulator();

    accumulateTransportStreams(accumulator, [sample('OT01', 1000, 10)], 1000);

    const nan = accumulateTransportStreams(
      accumulator,
      [sample('OT01', 2000, 20)],
      Number.NaN
    );

    expect(nan.bitrate).toBe(0);
    expect(accumulator.lastTimestamp).toBe(1000);

    const infinity = accumulateTransportStreams(
      accumulator,
      [sample('OT01', 3000, 30)],
      Number.POSITIVE_INFINITY
    );

    expect(infinity.bitrate).toBe(0);
    expect(accumulator.lastTimestamp).toBe(1000);

    const next = accumulateTransportStreams(
      accumulator,
      [sample('OT01', 4000, 40)],
      2000
    );

    expect(next.bitrate).toBe(1000);
    expect(next.totalBytes).toBe(3000);
  });

  test('subnormal time delta clamps an overflowing bitrate to zero', () => {
    const accumulator = createTransportAccumulator();

    accumulateTransportStreams(accumulator, [sample('OT01', 0, 0)], 1000);

    const result = accumulateTransportStreams(
      accumulator,
      [sample('OT01', 1e308, 0)],
      1000.0000001
    );

    expect(result.bitrate).toBe(0);
    expect(result.totalBytes).toBe(1e308);
    expect(Number.isFinite(result.bitrate)).toBe(true);
  });

  test('non-finite byte and packet deltas clamp to zero', () => {
    const accumulator = createTransportAccumulator();

    accumulateTransportStreams(accumulator, [sample('OT01', 0, 0)], 1000);

    const result = accumulateTransportStreams(
      accumulator,
      [sample('OT01', Number.NaN, Number.NaN)],
      2000
    );

    expect(result.bytesDelta).toBe(0);
    expect(result.packetsDelta).toBe(0);
    expect(result.bitrate).toBe(0);
    expect(result.totalBytes).toBe(0);
    expect(result.totalPackets).toBe(0);
  });
});

describe('transport stats collection guard', () => {
  test('overlapping collections skip while one is active', () => {
    const guard = createCollectionGuard();

    const first = beginCollection(guard);

    if (first === null) {
      throw new Error('expected a collection slot');
    }

    expect(first).toBe(0);
    expect(beginCollection(guard)).toBeNull();

    finishCollection(guard, first);

    expect(beginCollection(guard)).toBe(0);
  });

  test('a generation bump makes in-flight runs stale and allows a fresh run', () => {
    const guard = createCollectionGuard();
    const captured = beginCollection(guard);

    if (captured === null) {
      throw new Error('expected a collection slot');
    }

    expect(captured).toBe(0);

    bumpCollectionGeneration(guard);

    expect(isCollectionStale(guard, captured)).toBe(true);
    expect(beginCollection(guard)).toBe(1);

    // the stale run must not unlock the newer generation's active collection
    finishCollection(guard, captured);

    expect(beginCollection(guard)).toBeNull();

    finishCollection(guard, 1);

    expect(beginCollection(guard)).toBe(1);
  });
});
