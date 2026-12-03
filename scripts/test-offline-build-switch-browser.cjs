// Serve two real Vite builds on one origin using an isolated browser context.
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {readFile, readdir} = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const [localDir, integrationDir] = process.argv.slice(2);
assert(localDir && integrationDir, 'Pass the Local and Integration Web build directories.');
const types = {'.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript',
  '.css':'text/css', '.json':'application/json', '.webmanifest':'application/manifest+json',
  '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp'};

async function entry(dir) {
  const html = await readFile(path.join(dir, 'index.html'), 'utf8');
  return html.match(/<script[^>]+src="([^"]+)"/)[1];
}

async function checkApi(page, base) {
  const label = page.getByText(`服务地址：${base}`, {exact:true});
  await label.waitFor();
}

async function startLocal(context, origin) {
  const page = await context.newPage();
  await page.goto(origin + '/auth/login');
  await checkApi(page, 'http://127.0.0.1:8000');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  return page;
}

async function update(page) {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const getCandidate = () => registration.installing || registration.waiting;
    if (!getCandidate()) await registration.update();
    const candidate = getCandidate();
    if (!candidate) return 'unchanged';
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Worker update did not settle.')), 20000);
      const check = () => {
        if (['installed', 'activated', 'redundant'].includes(candidate.state)) {
          clearTimeout(timer);
          candidate.removeEventListener('statechange', check);
          resolve(candidate.state);
        }
      };
      candidate.addEventListener('statechange', check);
      check();
    });
  });
}

async function checkOffline(page, origin, expectedEntry, base) {
  // The page server aborts all requests in this phase, including static resource requests.
  await page.goto(origin + '/');
  assert.equal(await page.locator('script[type=module]').getAttribute('src'), expectedEntry,
    'Offline navigation must start from the same build as the active application.');
  assert(await page.evaluate(() => Array.from(document.styleSheets).some(sheet =>
    sheet.href?.includes('/assets/') && sheet.cssRules.length > 0)), 'The build stylesheet must load offline.');
  await page.goto(origin + '/auth/login?offline=1');
  await checkApi(page, base);
  await page.goto(origin + '/cases');
  await page.getByText('离线样例', {exact:true}).first().waitFor();
  await page.getByText('综合测评').first().waitFor();
}

(async () => {
  const localEntry = await entry(localDir);
  const integrationEntry = await entry(integrationDir);
  assert.notEqual(localEntry, integrationEntry);
  const guideChunk = (await readdir(path.join(integrationDir, 'assets')))
    .find(name => /^GuideView-.*\.js$/.test(name));
  assert(guideChunk);

  let root = localDir;
  let unavailable = false;
  let missingChunk = false;
  let missingRequests = 0;
  let stalledNavigations = 0;
  const server = createServer(async (request, response) => {
    if (unavailable) return request.socket.destroy();
    const {pathname, searchParams} = new URL(request.url, 'http://127.0.0.1');
    if (searchParams.get('probe') === 'dev') {
      return response.writeHead(200, {'Content-Type': 'text/html', 'X-CampusWeave-Dev': '1'})
        .end('<h1>Development server response</h1>');
    }
    if (searchParams.get('probe') === 'stalled') {
      stalledNavigations++;
      return; // Keep the connection open without sending even response headers.
    }
    if (missingChunk && pathname === '/assets/' + guideChunk) {
      missingRequests++;
      return response.writeHead(404).end();
    }
    const relative = path.extname(pathname) ? pathname.slice(1) : 'index.html';
    try {
      const file = path.resolve(root, decodeURIComponent(relative));
      const fromRoot = path.relative(root, file);
      if (fromRoot === '..' || fromRoot.startsWith('..' + path.sep) || path.isAbsolute(fromRoot)) {
        return response.writeHead(404).end();
      }
      const body = await readFile(file);
      response.writeHead(200, {'Content-Type': types[path.extname(relative)] || 'application/octet-stream',
        'Cache-Control': 'no-store'});
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || 'msedge'});
    let context = await browser.newContext();
    let page = await startLocal(context, origin);
    root = integrationDir;
    const state = await update(page);
    const candidate = state === 'installed' ? context.serviceWorkers().at(-1) : undefined;
    await page.close();
    if (candidate) {
      await candidate.evaluate(() => new Promise((resolve, reject) => {
        const deadline = Date.now() + 10000;
        const timer = setInterval(() => {
          if (self.registration.active?.state === 'activated' && !self.registration.waiting) {
            clearInterval(timer);
            resolve();
          } else if (Date.now() > deadline) {
            clearInterval(timer);
            reject(new Error('Worker did not activate after closing the old tab.'));
          }
        }, 20);
      }));
    }
    page = await context.newPage();
    await page.goto(origin + '/auth/login');
    await checkApi(page, 'https://8.155.129.14');
    console.log('PASS Local and Integration both loaded online at the same origin.');

    await page.goto(origin + '/auth/login?probe=dev');
    await page.getByRole('heading', {name:'Development server response'}).waitFor();
    console.log('PASS a responsive development server can still supply the navigation.');

    const start = performance.now();
    const budget = 6000;
    await page.goto(origin + '/auth/login?probe=stalled', {timeout:budget});
    await page.getByText('服务地址：https://8.155.129.14', {exact:true})
      .waitFor({timeout:Math.max(1, budget - (performance.now() - start))});
    assert.equal(await page.locator('script[type=module]').getAttribute('src'), integrationEntry);
    assert(stalledNavigations > 0, 'The server must receive a navigation request and withhold its response.');
    const elapsed = Math.round(performance.now() - start);
    assert(elapsed < budget, 'The cached application must start within the navigation budget.');
    console.log(`PASS a server that never responds falls back to the active Integration cache in ${elapsed} ms.`);

    unavailable = true;
    await checkOffline(page, origin, integrationEntry, 'https://8.155.129.14');
    console.log('PASS an unreachable server falls back to the Integration entry, assets and demo.');
    await context.close();

    unavailable = false;
    root = localDir;
    context = await browser.newContext();
    page = await startLocal(context, origin);
    root = integrationDir;
    missingChunk = true;
    assert.equal(await update(page), 'redundant');
    assert(missingRequests > 0, 'The worker must attempt the missing lazy chunk before activation.');
    await page.goto(origin + '/auth/login');
    await checkApi(page, 'http://127.0.0.1:8000');
    unavailable = true;
    await checkOffline(page, origin, localEntry, 'http://127.0.0.1:8000');
    console.log('PASS an incomplete Integration build leaves the complete Local build usable.');
  } finally {
    await browser?.close();
    server.closeAllConnections();
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
