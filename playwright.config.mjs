import {defineConfig} from '@playwright/test';
const baseURL='http://127.0.0.1:4430';
export default defineConfig({
  testDir:'./tests/browser',workers:1,timeout:120000,expect:{timeout:20000},reporter:'list',
  use:{baseURL,channel:process.env.BROWSER_CHANNEL||undefined,viewport:{width:1360,height:900},video:'on'},
  webServer:{command:'npm start',url:baseURL+'/api/v1/ready',env:{PORT:'4430',DEMO_MODE:'1',PROPERTYSPHERE_EPHEMERAL:'1'},timeout:90000},
});
