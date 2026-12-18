const { Queue } = require('bullmq');
const env = require('../config/env');
const { createWorkerConnection } = require('../config/redis');
const {
  REMINDER_QUEUE_NAME,
  REMINDER_JOB_NAME,
  REMINDER_SCHEDULER_ID,
} = require('./reminder.constants');

/**
 * Registers (or updates) the idempotent daily cron scheduler. Calling this on
 * every deployment is safe: the scheduler id is stable, so no duplicates form.
 */
async function registerDailySchedule(queue) {
  return queue.upsertJobScheduler(
    REMINDER_SCHEDULER_ID,
    { pattern: env.reminderCron, tz: env.reminderTimezone },
    {
      name: REMINDER_JOB_NAME,
      data: {},
      opts: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 50,
        removeOnFail: 100,
      },
    }
  );
}

if (require.main === module) {
  (async () => {
    const connection = createWorkerConnection();
    const queue = new Queue(REMINDER_QUEUE_NAME, { connection });

    try {
      const scheduler = await registerDailySchedule(queue);
      console.log(
        `[reminders] Scheduler "${REMINDER_SCHEDULER_ID}" registered (${env.reminderCron}, ${env.reminderTimezone}), id=${scheduler.id}.`
      );
    } finally {
      await queue.close();
      await connection.quit().catch(() => {});
    }
  })().catch((err) => {
    console.error('Failed to schedule reminders:', err);
    process.exit(1);
  });
}

module.exports = { registerDailySchedule };
