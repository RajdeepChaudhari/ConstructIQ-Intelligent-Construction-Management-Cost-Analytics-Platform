import { Queue, Worker } from 'bullmq';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { receivedValue } from './finance.js';

export const kinds = ['stock', 'budget', 'receivable', 'milestone', 'expense', 'labour', 'purchase', 'supplier', 'report'];
const preferences = z.object(Object.fromEntries(kinds.map(k => [k, z.boolean().optional()]))).strict();
export const connection = () => {
  const url = new URL(process.env.REDIS_URL || 'redis://localhost:6379');
  return { host: url.hostname, port: Number(url.port || 6379), ...(url.password ? { password: decodeURIComponent(url.password) } : {}), ...(url.username ? { username: decodeURIComponent(url.username) } : {}), maxRetriesPerRequest: null };
};
export const makeQueue = () => new Queue('constructiq-checks', { connection: connection() });

export function installNotifications(app, protect, prisma) {
  app.get('/api/notifications', protect, async (req, res) => {
    const userId = req.auth.sub;
    const [items, unread, user] = await Promise.all([
      prisma.notification.findMany({ where: { userId, resolvedAt: null }, orderBy: { createdAt: 'desc' }, take: 100 }),
      prisma.notification.count({ where: { userId, readAt: null, resolvedAt: null } }),
      prisma.user.findUnique({ where: { id: userId }, select: { notificationPreferences: true } }),
    ]);
    res.json({ items, unread, preferences: Object.fromEntries(kinds.map(k => [k, user?.notificationPreferences?.[k] !== false])) });
  });
  app.patch('/api/notifications/preferences', protect, async (req, res) => {
    const value = preferences.parse(req.body);
    await prisma.user.update({ where: { id: req.auth.sub }, data: { notificationPreferences: value } });
    res.json(value);
  });
  app.post('/api/notifications/read', protect, async (req, res) => {
    const { id } = z.object({ id: z.string().optional() }).parse(req.body || {});
    const result = await prisma.notification.updateMany({ where: { userId: req.auth.sub, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
    res.json({ updated: result.count });
  });
}

export function attachNotifications(server, prisma, origin) {
  const io = new Server(server, { cors: { origin, credentials: true }, transports: ['websocket', 'polling'] });
  io.use(async (socket, next) => {
    try {
      const claims = jwt.verify(socket.handshake.auth?.token, process.env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
      const user = await prisma.user.findUnique({ where: { id: claims.sub }, select: { id: true, organizationId: true } });
      if (!user || user.organizationId !== claims.organizationId) throw Error();
      socket.data.userId = user.id;
      socket.data.expires = claims.exp * 1000;
      next();
    } catch { next(Error('Unauthorized')); }
  });
  io.on('connection', socket => {
    let last = '';
    const tick = async () => {
      if (Date.now() >= socket.data.expires) return socket.disconnect(true);
      try {
        const latest = await prisma.notification.findFirst({ where: { userId: socket.data.userId, resolvedAt: null }, orderBy: { updatedAt: 'desc' }, select: { id: true, updatedAt: true } });
        const signature = latest ? `${latest.id}:${latest.updatedAt.toISOString()}` : 'empty';
        if (signature !== last) { last = signature; socket.emit('notifications:changed'); }
      } catch (error) { console.error('Notification refresh failed:', error.message); }
    };
    void tick();
    const timer = setInterval(tick, 15000);
    socket.on('disconnect', () => clearInterval(timer));
  });
  return io;
}

export async function checkNotifications(prisma) {
  const now = new Date();
  const users = await prisma.user.findMany({ select: { id: true, organizationId: true, role: true, notificationPreferences: true } });
  for (const user of users) {
    const org = user.organizationId;
    const scoped = ['PROJECT_MANAGER', 'SUPERVISOR'].includes(user.role);
    const projectWhere = { organizationId: org, ...(scoped ? { members: { some: { userId: user.id } } } : {}) };
    const projectIds = (await prisma.project.findMany({ where: projectWhere, select: { id: true, name: true, budgetPaise: true, status: true } }));
    const ids = projectIds.map(p => p.id), alerts = [];
    const add = (kind, key, title, message, path) => { if (user.notificationPreferences?.[kind] !== false) alerts.push({ kind, key, title, message, path }); };
    if (['OWNER', 'ACCOUNTANT', 'PROJECT_MANAGER'].includes(user.role)) {
      const expenses = await prisma.expense.findMany({ where: { organizationId: org, status: 'APPROVED', projectId: { in: ids } }, select: { projectId: true, amountPaise: true } });
      for (const p of projectIds) {
        const spent = expenses.filter(e => e.projectId === p.id).reduce((a,e) => a + e.amountPaise, 0n);
        if (p.status === 'ACTIVE' && p.budgetPaise > 0n && spent * 100n >= p.budgetPaise * 85n)
          add('budget', `budget:${p.id}`, `${p.name} budget ${spent >= p.budgetPaise ? 'exceeded' : 'near limit'}`, 'Review approved spending and remaining work.', `/projects/${p.id}`);
      }
      const overdue = await prisma.invoice.findMany({ where: { organizationId: org, dueDate: { lt: now }, ...(scoped ? { projectId: { in: ids } } : {}) }, select: { id: true, number: true, totalPaise: true, paidPaise: true } });
      for (const i of overdue) if (i.paidPaise < i.totalPaise) add('receivable', `invoice:${i.id}`, `Invoice ${i.number} is overdue`, 'A client balance remains outstanding.', '/invoices');
    }
    if (['OWNER', 'ACCOUNTANT'].includes(user.role)) {
      const pending = await prisma.expense.findMany({ where: { organizationId: org, status: 'PENDING' }, select: { id: true, description: true } });
      for (const e of pending) add('expense', `expense:${e.id}`, 'Expense awaiting approval', e.description, '/expenses');
      const orders=await prisma.purchaseOrder.findMany({where:{organizationId:org},include:{items:true,payments:true}});
      for(const o of orders){
        if(receivedValue(o.items)>o.payments.reduce((a,p)=>a+p.amountPaise,0n))add('supplier','supplier:'+o.id,'Supplier balance outstanding','Review received goods and payments for '+o.number,'/purchase-orders');
      }
      const workers = await prisma.worker.findMany({ where: { organizationId: org }, select: { id: true, name: true } });
      const [due, paid] = await Promise.all([
        prisma.attendance.groupBy({ by: ['workerId'], where: { organizationId: org }, _sum: { payablePaise: true } }),
        prisma.workerPayment.groupBy({ by: ['workerId'], where: { organizationId: org }, _sum: { amountPaise: true } }),
      ]);
      for (const w of workers) {
        const balance = (due.find(x => x.workerId === w.id)?._sum.payablePaise || 0n) - (paid.find(x => x.workerId === w.id)?._sum.amountPaise || 0n);
        if (balance > 0n) add('labour', `worker:${w.id}`, 'Labour payment outstanding', `${w.name} has unpaid recorded wages.`, '/workforce');
      }
    }
    if(user.role==='OWNER'){
      const pending=await prisma.purchaseOrder.findMany({where:{organizationId:org,status:'PENDING_APPROVAL'},select:{id:true,number:true}});
      for(const o of pending)add('purchase','purchase:'+o.id,'Purchase awaiting approval',o.number,'/purchase-orders');
    }
    if (['OWNER', 'STORE_MANAGER', 'ACCOUNTANT'].includes(user.role)) {
      const materials = await prisma.material.findMany({ where: { organizationId: org }, include: { movements: true } });
      for (const m of materials) {
        const stock = m.movements.reduce((a,x) => a + (['RECEIPT','ADJUSTMENT'].includes(x.type) ? 1 : -1) * Number(x.quantity), 0);
        if (stock <= Number(m.minimumStock)) add('stock', `stock:${m.id}`, `Low stock: ${m.name}`, `${stock} ${m.unit} remains.`, '/inventory');
      }
    }
    const milestones = await prisma.milestone.findMany({ where: { projectId: { in: ids }, targetDate: { lt: now }, status: { not: 'COMPLETED' } }, select: { id: true, title: true, projectId: true } });
    for (const m of milestones) add('milestone', `milestone:${m.id}`, 'Milestone overdue', m.title, `/projects/${m.projectId}`);
    const keys = alerts.map(a => a.key);
    await prisma.$transaction(async tx => {
      await tx.notification.updateMany({ where: { userId: user.id, resolvedAt: null, kind: { not: 'report' }, key: { notIn: keys } }, data: { resolvedAt: now } });
      for (const alert of alerts) {
        const previous = await tx.notification.findUnique({ where: { userId_key: { userId: user.id, key: alert.key } } });
        if (!previous) await tx.notification.create({ data: { userId: user.id, ...alert } });
        else if (previous.resolvedAt) await tx.notification.update({ where: { id: previous.id }, data: { ...alert, resolvedAt: null, readAt: null } });
        else if (previous.title !== alert.title || previous.message !== alert.message) await tx.notification.update({ where: { id: previous.id }, data: alert });
      }
    });
  }
}

export function startWorker(prisma) {
  const queue = makeQueue();
  const worker = new Worker('constructiq-checks', async job => {
    if (job.name !== 'scan') throw Error('Unknown job');
    await checkNotifications(prisma);
  }, { connection: connection(), concurrency: 1 });
  worker.on('failed', (job, error) => console.error('Notification job failed', job?.id, error.message));
  return { queue, worker };
}
