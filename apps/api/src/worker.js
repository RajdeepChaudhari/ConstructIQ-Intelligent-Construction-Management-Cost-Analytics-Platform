import './env.js';
import prisma from './db.js';
import { startWorker } from './notifications.js';
import { startReportWorker } from './report-jobs.js';
const { queue, worker } = startWorker(prisma);
const reports=startReportWorker(prisma);
await queue.upsertJobScheduler('business-checks', { every: 15 * 60 * 1000 }, { name: 'scan', data: {}, opts: { attempts: 3, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 20, removeOnFail: 50 } });
async function stop() { await reports.close(); await worker.close(); await queue.close(); await prisma.$disconnect(); process.exit(0); }
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
