const { Worker } = require('bullmq');
const env = require('../config/env');
const { createWorkerConnection } = require('../config/redis');
const { pool } = require('../config/db');
const remindersService = require('../services/reminders.service');
const { REMINDER_QUEUE_NAME } = require('../jobs/reminder.constants');

/**
 * Builds the BullMQ processor. Keeping it separate from the Worker instance
 * makes the reminder pass directly testable without a Redis connection.
 */
function buildProcessor() {
  return async function processDailyReminder(job) {
    const date = job && job.data && job.data.date ? job.data.date : undefined;
    const summary = await remindersService.runDailyReminders(date);
    console.log(
      `[reminders] ${summary.date}: logged ${summary.userCount} reminder(s).`
    );
    return summary;
  };
}

function createWorker(connection = createWorkerConnection()) {
  const worker = new Worker(REMINDER_QUEUE_NAME, buildProcessor(), {
    connection,
    concurrency: 1,
  });

  worker.on('completed', (job) => {
    console.log(`[reminders] job ${job.id} completed.`);
  });
  worker.on('failed', (job, err) => {
    console.error(`[reminders] job ${job && job.id} failed: ${err.message}`);
  });
  worker.on('error', (err) => {
    console.error(`[reminders] worker error: ${err.message}`);
  });

  return worker;
}

if (require.main === module) {
  const worker = createWorker();
  console.log(
    `[reminders] Worker listening on "${REMINDER_QUEUE_NAME}" (cron ${env.reminderCron}, timezone ${env.reminderTimezone}).`
  );

  async function shutdown(signal) {
    console.log(`Received ${signal}. Closing reminder worker...`);
    try {
      await worker.close();
      await pool.end();
      console.log('Reminder worker closed.');
      process.exit(0);
    } catch (err) {
      console.error('Error closing reminder worker:', err);
      process.exit(1);
    }
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = { buildProcessor, createWorker };
