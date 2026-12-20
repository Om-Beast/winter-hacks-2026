import { runtime, tableName } from '../src/db.ts';
import { ensureTable, seed } from './table.ts';

// On AWS the table must already exist (sam deploy creates it), so this never creates one there.
if (runtime().mode === 'local') await ensureTable();
console.log((await seed()) ? `Added sample data to ${tableName()} (${runtime().label}).` : `${tableName()} already has data; left unchanged.`);
