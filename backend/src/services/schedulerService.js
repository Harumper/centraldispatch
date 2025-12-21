import cron from 'node-cron';
import { checkAllDynHosts } from './dynhostService.js';

let dynHostTask = null;

/**
 * Initialize all scheduled tasks
 */
export function initScheduler() {
  console.log('Initializing scheduler...');

  // DynHost check - runs every minute
  // The actual interval per config is checked inside checkAllDynHosts
  dynHostTask = cron.schedule('* * * * *', async () => {
    try {
      const results = await checkAllDynHosts();

      // Log only if there were updates or errors
      const updates = results.filter(r => r.changed);
      const errors = results.filter(r => r.error);

      if (updates.length > 0) {
        console.log(`DynHost: ${updates.length} update(s) applied`);
      }
      if (errors.length > 0) {
        console.warn(`DynHost: ${errors.length} error(s)`);
      }
    } catch (error) {
      console.error('DynHost scheduler error:', error);
    }
  });

  console.log('Scheduler initialized: DynHost check every minute');
}

/**
 * Stop all scheduled tasks
 */
export function stopScheduler() {
  if (dynHostTask) {
    dynHostTask.stop();
    dynHostTask = null;
  }
  console.log('Scheduler stopped');
}

/**
 * Get scheduler status
 */
export function getSchedulerStatus() {
  return {
    dynHost: {
      running: dynHostTask !== null,
      schedule: '* * * * *',
      description: 'DynHost IP check every minute'
    }
  };
}

export default {
  initScheduler,
  stopScheduler,
  getSchedulerStatus
};
