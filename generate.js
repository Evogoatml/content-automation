require('dotenv').config();

const CLIENT_ID = process.env.ADOBE_CLIENT_ID;
const CLIENT_SECRET = process.env.ADOBE_CLIENT_SECRET;

if (!CLIENT_ID || !CLIENT_SECRET || CLIENT_ID === 'your_client_id_here') {
  console.error('❌ Error: Add your Adobe credentials to .env file');
  process.exit(1);
}

const fs = require('fs');
const path = require('path');
const OUTPUT_DIR = path.join(__dirname, 'outputs');

const POLL_ATTEMPTS = 30;
const POLL_DELAY_MS = 2000;
const REQUEST_DELAY_MS = 3000;
const RETRY_ATTEMPTS = 3;
const RETRY_BACKOFF_MS = 1000;

const ERROR_TRANSIENT_CODES = new Set([
  'TooManyRequests',
  'ServiceUnavailable',
  'InternalServerError',
]);

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function assertEnv() {
  if (!CLIENT_ID || !CLIENT_SECRET || CLIENT_ID === 'your_client_id_here') {
    throw new Error('Missing Adobe credentials in .env');
  }
}

function assertObject(value, label) {
  if (!value || typeof value !== 'object') {
    throw new Error(`Invalid ${label}: expected object`);
  }
}

function assertString(value, label) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Invalid ${label}: expected non-empty string`);
  }
}

async function requestWithRetry(url, options, attempt = 1) {
  let lastError;
  for (let i = 0; i < RETRY_ATTEMPTS; i++) {
    try {
      const response = await fetch(url, options);
      if (response.ok) {
        return response;
      }
      const body = await response.text();
      let detail = body;
      try { detail = (JSON.parse(body)).error?.message || detail; } catch {}
      const transient = response.status === 429 ||
        response.status >= 500 ||
        (typeof detail === 'string' && ERROR_TRANSIENT_CODES.has(detail));
      if (!transient || i + 1 >= RETRY_ATTEMPTS) {
        throw new Error(`HTTP ${response.status}: ${detail}`);
      }
      const wait = RETRY_BACKOFF_MS * 2 ** i;
      console.warn(`Transient error (${response.status}). Retrying in ${wait}ms...`);
      await sleep(wait);
    } catch (error) {
      lastError = error;
      if (i + 1 >= RETRY_ATTEMPTS) {
        throw lastError;
      }
      const wait = RETRY_BACKOFF_MS * 2 ** i;
      console.warn(`Request failed (${error.message}). Retrying in ${wait}ms...`);
      await sleep(wait);
    }
  }
  throw lastError;
}

async function getToken() {
  console.log('🔑 Getting access token...');
  assertEnv();
  const response = await requestWithRetry(
    'https://ims-na1.adobelogin.com/ims/token/v3',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        scope: 'openid,AdobeID,session,additional_info,read_organizations,firefly_api,ff_apis',
      }),
    }
  );

  const data = await response.json();
  assertString(data.access_token, 'access_token');
  return data.access_token;
}

async function generateImage(token, prompt, filename) {
  console.log(`🎨 Generating: ${prompt.slice(0, 50)}...`);
  assertString(prompt, 'prompt');
  assertString(filename, 'filename');

  const response = await requestWithRetry(
    'https://firefly-api.adobe.io/v3/images/generate-async',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'x-api-key': CLIENT_ID,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt,
        numVariations: 1,
        size: { width: 1080, height: 1920 },
        contentClass: 'photo',
      }),
    }
  );

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('Invalid JSON response from generate endpoint');
  }
  assertObject(result, 'generate result');
  assertString(result.statusUrl, 'statusUrl');

  for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
    await sleep(POLL_DELAY_MS);
    const statusRes = await requestWithRetry(result.statusUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        'x-api-key': CLIENT_ID,
      },
    });
    let statusData;
    try {
      statusData = await statusRes.json();
    } catch {
      throw new Error('Invalid JSON response from status endpoint');
    }
    assertObject(statusData, 'status result');
    if (!['succeeded', 'failed'].includes(statusData.status)) {
      continue;
    }
    if (statusData.status === 'failed') {
      throw new Error('Image generation failed');
    }
    const outputs = statusData.result?.outputs;
    if (!Array.isArray(outputs) || outputs.length === 0) {
      throw new Error('No image outputs in generation result');
    }
    const imageUrl = outputs[0].image?.url;
    if (typeof imageUrl !== 'string' || imageUrl.length === 0) {
      throw new Error('Missing image URL in generation output');
    }
    await downloadImage(imageUrl, filename);
    createCaption(filename);
    return filename;
  }

  throw new Error('Timeout waiting for image');
}

async function downloadImage(url, filename) {
  const response = await requestWithRetry(url, {});
  const buffer = Buffer.from(await response.arrayBuffer());
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUTPUT_DIR, filename), buffer);
  console.log(`\n✅ Saved: ${filename}`);
}

function getTrendingPrompt() {
  const styles = [
    'cinematic sunset over mountains',
    'minimal aesthetic interior design',
    'neon cyberpunk cityscape',
    'cozy coffee shop vibes',
    'luxury fashion editorial',
    'tropical beach paradise',
    'moody forest landscape',
    'modern architecture geometric',
    'vintage film aesthetic',
    'futuristic technology concept',
  ];
  const hashtags = ['#trending', '#viral', '#aesthetic', '#mood', '#vibes'];
  const style = styles[Math.floor(Math.random() * styles.length)];
  const hashtag = hashtags[Math.floor(Math.random() * hashtags.length)];
  return `${style}, professional photography, 8k, highly detailed, ${hashtag}`;
}

function createCaption(imageFile) {
  const captions = [
    "New drop incoming 🔥 What do you think?",
    "Mood for the week ✨",
    "This aesthetic hits different",
    "Saving this for later 💾",
    "Weekend vibes activated",
  ];
  const caption = captions[Math.floor(Math.random() * captions.length)];
  const hashtags = '#trending #viral #aesthetic #mood #vibes';
  const captionPath = path.join(OUTPUT_DIR, `${imageFile}.txt`);
  fs.writeFileSync(captionPath, `${caption}\n\n${hashtags}`);
  console.log(`📝 Caption created: ${imageFile}.txt`);
}

async function main() {
  console.log('🚀 Content Automation Starting...\n');
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const token = await getToken();
  const timestamp = Date.now();

  for (let i = 1; i <= 3; i++) {
    const prompt = getTrendingPrompt();
    const filename = `content_${timestamp}_${i}.jpg`;
    try {
      await generateImage(token, prompt, filename);
    } catch (error) {
      console.error(`❌ Failed to generate image ${i}:`, error.message);
    }
    if (i < 3) {
      await sleep(REQUEST_DELAY_MS);
    }
  }

  console.log('\n✨ Done! Check ./outputs folder');
}

main().catch(error => {
  console.error('Fatal error:', error.message);
  process.exitCode = 1;
});
