import { setSelectedDmChannelId } from '@/features/app/actions';
import { setDmsOpen } from '@/features/server/actions';
import {
  useActiveCall,
  useIncomingCall,
  useOutgoingCall
} from '@/features/server/calls/hooks';
import { useOwnVoiceState, useVoice } from '@/features/server/voice/hooks';
import { memo, useEffect, useRef } from 'react';
import { IncomingCallModal } from './incoming-call-modal';
import { OutgoingCallModal } from './outgoing-call-modal';

const CallManager = memo(() => {
  const incomingCall = useIncomingCall();
  const outgoingCall = useOutgoingCall();
  const activeCall = useActiveCall();
  const { join, toggleWebcam } = useVoice();
  const ownVoiceState = useOwnVoiceState();

  const webcamEnabledRef = useRef(ownVoiceState.webcamEnabled);
  const joinRef = useRef(join);
  const toggleWebcamRef = useRef(toggleWebcam);

  webcamEnabledRef.current = ownVoiceState.webcamEnabled;
  joinRef.current = join;
  toggleWebcamRef.current = toggleWebcam;

  const activeChannelId = activeCall?.channelId;
  const activeCallType = activeCall?.type;

  useEffect(() => {
    if (activeChannelId === undefined) return;

    setDmsOpen(true);
    setSelectedDmChannelId(activeChannelId);
  }, [activeChannelId]);

  useEffect(() => {
    if (activeChannelId === undefined) return;

    let cancelled = false;

    const run = async () => {
      const joined = await joinRef.current(activeChannelId);

      if (!joined || cancelled) return;

      if (activeCallType === 'video' && !webcamEnabledRef.current) {
        await toggleWebcamRef.current();
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [activeChannelId, activeCallType]);

  return (
    <>
      {incomingCall && (
        <IncomingCallModal
          key={`incoming-${incomingCall.channelId}`}
          call={incomingCall}
        />
      )}
      {outgoingCall && (
        <OutgoingCallModal
          key={`outgoing-${outgoingCall.channelId}-${outgoingCall.startedAt}`}
          call={outgoingCall}
        />
      )}
    </>
  );
});

export { CallManager };
