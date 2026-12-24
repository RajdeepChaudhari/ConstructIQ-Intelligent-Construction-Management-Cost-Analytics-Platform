import { test,expect } from '@playwright/test';
test.beforeEach(async({page})=>{
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    let data=[];
    if(path.endsWith('/auth/login'))data={token:'test-token',user:{name:'Test Owner',role:'OWNER',organization:'Test Business'}};
    else if(path.endsWith('/auth/register'))data={token:'test-token',user:{name:'Test Owner',role:'OWNER',organization:'Test Business'}};
    else if(path.endsWith('/notifications'))data={items:[],unread:0,preferences:{}};
    else if(path.endsWith('/dashboard'))data={summary:{activeProjects:0},projects:[],recentExpenses:[]};
    else if(path.endsWith('/dashboard/portfolio'))data={projects:[],months:[],categories:[],outstandingPaise:'0',note:'Test data'};
    else if(path.endsWith('/analytics/insights'))data={summary:{projects_analyzed:0,approved_expenses_paise:'0',recorded_margin_paise:'0',open_findings:0,receivables_paise:'0'},findings:[],limits:[],cost_forecasts:[],material_demand:[],as_of:'2026-12-24'};
    await route.fulfill({json:data});
  });
});
test('registration stays open without an authenticated session',async({page})=>{
  const privateRequests=[];
  page.on('request',r=>{if(r.url().includes('/api/')&&!r.url().includes('/api/auth/register'))privateRequests.push(r.url());});
  await page.goto('/');
  await page.getByRole('link',{name:'Create a workspace'}).click();
  await expect(page.getByRole('heading',{name:'Create your workspace'})).toBeVisible();
  await page.waitForTimeout(1000);
  expect(privateRequests).toEqual([]);
  await page.getByLabel('Your name').fill('Test Owner');
  await page.getByLabel('Business name').fill('Test Business');
  await page.getByLabel('Email').fill('test@example.com');
  await page.getByLabel('Password').fill('Test-password-123!');
  await page.getByRole('button',{name:'Create account'}).click();
  await expect(page.getByRole('heading',{name:'Create your first project'})).toBeVisible();
});
test('sign in and open analytics',async({page,isMobile})=>{
  await page.goto('/login');
  await page.getByLabel('Email').fill('owner@example.com');
  await page.getByLabel('Password').fill('test-password-123');
  await page.getByRole('button',{name:'Sign in'}).click();
  await expect(page.getByText('BUSINESS OVERVIEW')).toBeVisible();
  if(isMobile)await page.getByRole('button',{name:'Open menu'}).click();
  await page.getByRole('link',{name:'AI Analytics',exact:true}).click();
  await expect(page.getByRole('heading',{name:'AI Analytics'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Cost forecasts'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Business assistant'})).toBeVisible();
});
