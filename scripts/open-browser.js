const { exec } = require('child_process');
const http = require('http');

const URLS = [
  { label: 'Frontend',      url: 'http://localhost:5174',          checkUrl: 'http://localhost:5174' },
  { label: 'Swagger UI',    url: 'http://localhost:3001/api-docs', checkUrl: 'http://localhost:3001/api-docs' },
  { label: 'Prisma Studio', url: 'http://localhost:5555',          checkUrl: 'http://localhost:5555' },
];

function isReady(url) {
  return new Promise((resolve) => {
    http.get(url, (res) => {
      resolve(res.statusCode < 500);
    }).on('error', () => resolve(false));
  });
}

async function waitAndOpen({ label, url, checkUrl }) {
  process.stdout.write(`[BROWSER] Waiting for ${label}...`);
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const ready = await isReady(checkUrl);
    if (ready) {
      console.log(` ready! Opening ${url}`);
      exec(`start "" "${url}"`);
      return;
    }
    process.stdout.write('.');
  }
  console.log(`\n[BROWSER] Timed out waiting for ${label} — open manually: ${url}`);
}

// Open all three in parallel (each polls independently)
Promise.all(URLS.map(waitAndOpen));
