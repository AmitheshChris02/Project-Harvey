import type { RequestHandler } from 'express';
import { handle } from '../controllers/submission.controller';
import { originatorScope } from '../services/submission.service';
import type { AuthenticatedUser } from '../types';
import { subscribeToWorkflow } from './workflow-notifier';

export const streamWorkflow: RequestHandler = async (req, res, next) => {
  let heartbeat: NodeJS.Timeout | undefined;
  let expiration: NodeJS.Timeout | undefined;
  let unsubscribe: (() => void) | undefined;
  const close = () => {
    if (heartbeat) clearInterval(heartbeat);
    if (expiration) clearTimeout(expiration);
    unsubscribe?.();
  };
  res.on('close', close);

  try {
    const user = (req as typeof req & { user: AuthenticatedUser & { exp?: number } }).user;
    const scope = await originatorScope(user);
    unsubscribe = await subscribeToWorkflow((change) => {
      if (res.writableEnded || res.destroyed || change.channelId !== scope.channelId ||
          change.originatorParticipantId !== scope.originatorParticipantId) return;
      const data = JSON.stringify({
        subjectId: change.id, revision: change.revision, status: change.status,
      });
      if (!res.write(`event: submission.updated\ndata: ${data}\n\n`)) res.end();
    }, () => { if (!res.writableEnded) res.end(); });

    if (res.destroyed || res.writableEnded) return close();
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    res.write(': connected\n\n');
    if (user.exp) expiration = setTimeout(() => res.end(), Math.max(0, user.exp * 1000 - Date.now()));
    heartbeat = setInterval(() => {
      if (!res.write(': heartbeat\n\n')) res.end();
    }, 15_000);
  } catch (error) {
    close();
    if (!res.destroyed && !res.writableEnded) handle(error, res, next);
  }
};
