'use strict';

const IS_SERVERLESS = Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);

async function runNotificationTask(fn) {
  if (IS_SERVERLESS || process.env.NODE_ENV === 'test') {
    try {
      return await fn();
    } catch (err) {
      console.error('[DY-Planner Notif Error]', err?.message || err);
      return null;
    }
  }
  setImmediate(() => {
    Promise.resolve()
      .then(fn)
      .catch((err) => console.error('[DY-Planner Notif Async Error]', err?.message || err));
  });
  return { queued: true };
}

module.exports = { runNotificationTask };
