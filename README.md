# Content Automation Bootstrap

 Generates Adobe Firefly images on a schedule and writes matching captions to `outputs/`.

## Quick Start

1. **Install deps**
   ```bash
   npm install
   ```
2. **Add your Adobe credentials to `.env`**
   - Get them from: https://developer.adobe.com/console
   - Create project → Add API → Firefly Services
   - `.env` values: `ADOBE_CLIENT_ID`, `ADOBE_CLIENT_SECRET`
3. **Run once**
   ```bash
   node generate.js
   ```
4. **Run on schedule (every 6 hours)**
   ```bash
   node scheduler.js
   ```

## Scripts

- `npm start` — runs `node generate.js`
- `npm run schedule` — runs `node scheduler.js`
- `npm run check` — syntax checks on all JS files

## Notes

- Outputs land in `./outputs`.
- Captions are auto-generated alongside each image.
- Requires Node >= 18.
