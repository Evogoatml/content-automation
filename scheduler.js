const cron = require('node-cron');
const { exec } = require('child_process');
const path = require('path');

process.on('SIGINT', () => {
  console.log('\n🛑 Scheduler shutting down...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n🛑 Scheduler shutting down...');
  process.exit(0);
});

console.log('⏰ Scheduler started. Will run every 6 hours.');

const runGenerate = () => {
  console.log('Running generation...');
  const child = exec('node generate.js', { cwd: __dirname });
  child.stdout.on('data', data => console.log(data.toString().trim()));
  child.stderr.on('data', data => console.error(data.toString().trim()));
  child.on('close', code => {
    if (code !== 0) {
      console.error(`generate.js exited with code ${code}`);
    }
  });
};

runGenerate();
cron.schedule('0 */6 * * *', runGenerate);
