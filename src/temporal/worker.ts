import { Worker, NativeConnection } from '@temporalio/worker';
import * as activities from './activities';

let activeWorker: Worker | null = null;

export async function runWorker(): Promise<Worker> {
  const address = process.env.TEMPORAL_ADDRESS || 'localhost:7233';
  const taskQueue = process.env.TEMPORAL_TASK_QUEUE || 'hotel-offer-tasks';

  const connection = await NativeConnection.connect({ address });
  const worker = await Worker.create({
    connection,
    namespace: 'default',
    taskQueue,
    workflowsPath: require.resolve('./workflows'),
    activities,
  });

  activeWorker = worker;

  worker.run().catch((err) => {
    console.error('Temporal worker error:', err);
  });

  return worker;
}

export function getActiveWorker(): Worker | null {
  return activeWorker;
}

if (require.main === module) {
  runWorker().catch((err) => {
    console.error('Failed to start worker:', err);
    process.exit(1);
  });

  const stop = () => {
    if (activeWorker) activeWorker.shutdown();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
