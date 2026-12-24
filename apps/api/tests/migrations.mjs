import { PGlite } from '@electric-sql/pglite';
import { readFileSync,readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const migrated=new PGlite(), expected=new PGlite();
try{
  const root='apps/api/prisma/migrations';
  for(const dir of readdirSync(root,{withFileTypes:true}).filter(d=>d.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))){
    await migrated.exec(readFileSync(root+'/'+dir.name+'/migration.sql','utf8'));
    console.log('Applied',dir.name,'to in-memory PostgreSQL');
  }
  const sql=execFileSync(process.execPath,['node_modules/prisma/build/index.js','migrate','diff','--from-empty','--to-schema-datamodel','apps/api/prisma/schema.prisma','--script'],{encoding:'utf8',maxBuffer:10_000_000});
  await expected.exec(sql);
  const columns=`SELECT table_name,column_name,data_type,is_nullable,character_maximum_length,numeric_precision,numeric_scale
    FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position`;
  const normalize=rows=>rows.map(r=>JSON.stringify(r)).sort();
  assert.deepEqual(normalize((await migrated.query(columns)).rows),normalize((await expected.query(columns)).rows),'Migration columns differ from Prisma schema');
  const indexes=`SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname`;
  assert.deepEqual(normalize((await migrated.query(indexes)).rows),normalize((await expected.query(indexes)).rows),'Migration indexes differ from Prisma schema');
  const constraints=`SELECT conname,pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public' ORDER BY conname`;
  assert.deepEqual(normalize((await migrated.query(constraints)).rows),normalize((await expected.query(constraints)).rows),'Migration constraints differ from Prisma schema');
  const enums=`SELECT t.typname, array_agg(e.enumlabel ORDER BY e.enumsortorder)::text AS labels FROM pg_type t JOIN pg_enum e ON e.enumtypid=t.oid GROUP BY t.typname ORDER BY t.typname`;
  assert.deepEqual(normalize((await migrated.query(enums)).rows),normalize((await expected.query(enums)).rows),'Migration enums differ from Prisma schema');
  console.log('Migration schema matches Prisma-generated columns, indexes and constraints.');
}finally{await migrated.close();await expected.close();}
