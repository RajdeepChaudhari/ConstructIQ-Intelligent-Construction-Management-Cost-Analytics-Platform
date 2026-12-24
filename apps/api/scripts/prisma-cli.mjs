import '../src/env.js';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const cli=require.resolve('prisma/build/index.js');
const result=spawnSync(process.execPath,[cli,...process.argv.slice(2)],{stdio:'inherit',env:process.env});
if(result.error)throw result.error;
process.exit(result.status??1);
