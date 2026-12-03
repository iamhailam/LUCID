import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from '../backend/node_modules/pg/lib/index.js';
import { getMigrationDbConfig, runMigrations } from '../backend/src/db/migrate.js';
import { runSeed } from '../backend/src/db/seed.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config=getMigrationDbConfig('test');
if(process.env.NODE_ENV!=='test' || config.database!=='lucid_e2e' || !['localhost','127.0.0.1','::1'].includes(config.host)) throw new Error('E2E only runs on local lucid_e2e.');
const owner=new pg.Client({...config,database:'postgres'});await owner.connect();
try{
  await owner.query('DROP DATABASE IF EXISTS lucid_e2e WITH (FORCE)');
  await owner.query('CREATE DATABASE lucid_e2e');
}finally{await owner.end();}
await runMigrations({target:'test'});await runSeed({target:'test'});
execFileSync(process.execPath,[path.join(repoRoot,'backend/src/db/seedDemoOps.js')],{cwd:repoRoot,env:process.env,stdio:'pipe'});
const {createApp}=await import('../backend/src/app.js');
const {closePool}=await import('../backend/src/config/db.js');
const server=createApp().listen(4101,'127.0.0.1',()=>console.log('[E2E] local lucid_e2e API ready on 4101'));
const stop=()=>server.close(async()=>{await closePool();process.exit(0);});
process.on('SIGINT',stop);process.on('SIGTERM',stop);
