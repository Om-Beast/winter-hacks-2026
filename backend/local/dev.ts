import { build } from 'vite';
import { startDynamoDB } from './dynamodb.ts';

const { endpoint } = await startDynamoDB(Number(process.env.DDB_PORT ?? 8000));
process.env.DYNAMODB_ENDPOINT = endpoint;
process.env.WEB_DIR = 'dist/web';
await build({ root: 'web', logLevel: 'warn' });

// Imported late: the database client reads DYNAMODB_ENDPOINT when it loads.
const { ensureTable, seed } = await import('./table.ts');
const { startServer } = await import('./server.ts');
await ensureTable();
await seed();
const { url } = await startServer(Number(process.env.PORT ?? 3000));
console.log(`\nBlanketRun is running at ${url}\nDatabase: DynamoDB Local at ${endpoint} (in memory, not AWS). Press Ctrl+C to stop.`);
process.once('SIGINT', () => process.exit(0));
process.once('SIGTERM', () => process.exit(0));
