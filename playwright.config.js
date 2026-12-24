import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir:'./e2e',
  workers:1,
  use:{baseURL:'http://127.0.0.1:5178',channel:'chrome',trace:'retain-on-failure'},
  projects:[
    {name:'desktop',use:{...devices['Desktop Chrome'],channel:'chrome'}},
    {name:'mobile',use:{...devices['Pixel 7'],channel:'chrome'}}
  ],
  webServer:process.env.PLAYWRIGHT_EXTERNAL_SERVER?undefined:{command:'node node_modules/vite/bin/vite.js apps/web --config apps/web/vite.config.js --host 127.0.0.1 --port 5178 --strictPort',url:'http://127.0.0.1:5178',reuseExistingServer:false,timeout:60000}
});
