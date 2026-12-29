import { t } from '../../utils/trpc';
import { acceptCallRoute } from './accept';
import { cancelCallRoute } from './cancel';
import { declineCallRoute } from './decline';
import { endCallRoute } from './end';
import {
  onCallAcceptedRoute,
  onCallCancelledRoute,
  onCallDeclinedRoute,
  onCallEndedRoute,
  onCallRingingRoute
} from './events';
import { startCallRoute } from './start';

export const callsRouter = t.router({
  start: startCallRoute,
  accept: acceptCallRoute,
  decline: declineCallRoute,
  cancel: cancelCallRoute,
  end: endCallRoute,
  onRinging: onCallRingingRoute,
  onAccepted: onCallAcceptedRoute,
  onDeclined: onCallDeclinedRoute,
  onCancelled: onCallCancelledRoute,
  onEnded: onCallEndedRoute
});
