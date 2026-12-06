import { defineConfig } from '@playwright/test';
import crypto from 'node:crypto';

process.env.NODE_ENV='test';
process.env.TEST_DB_NAME='lucid_e2e';
process.env.TEST_DB_HOST='localhost';
process.env.STORAGE_DRIVER='local';
process.env.LUCID_E2E_PASSWORD ||= crypto.randomBytes(24).toString('base64url');
process.env.SEED_DEMO_PASSWORD=process.env.LUCID_E2E_PASSWORD;
process.env.CORS_ORIGIN='http://127.0.0.1:5174';
process.env.VITE_API_PROXY_TARGET='http://127.0.0.1:4101';

export default defineConfig({
  testDir:'./e2e',fullyParallel:false,workers:1,retries:0,timeout:90000,
  expect:{timeout:15000},forbidOnly:Boolean(process.env.CI),
  reporter:[['list'],['html',{open:'never'}],['json',{outputFile:'../test-results/e2e-results.json'}]],
  use:{baseURL:'http://127.0.0.1:5174',browserName:process.env.PLAYWRIGHT_BROWSER||'chromium',viewport:{width:1440,height:900},trace:'retain-on-failure',screenshot:'only-on-failure',video:'retain-on-failure'},
  webServer:[
    {command:'node ../scripts/e2e-server.mjs',url:'http://127.0.0.1:4101/api/v1/ready',timeout:120000,reuseExistingServer:false},
    {command:'npm run dev -- --host 127.0.0.1 --port 5174',url:'http://127.0.0.1:5174',timeout:60000,reuseExistingServer:false},
  ],
});
