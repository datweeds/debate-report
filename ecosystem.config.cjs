module.exports = {
  apps: [
    {
      name: 'debate-report',
      script: 'node_modules/.bin/next',
      args: 'start',
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3004,
      },
    },
    {
      // Video Studio: writes scripts and makes videos in the background (scripts/video/worker.ts).
      // Start once with: npx pm2 start ecosystem.config.cjs --only video-worker
      name: 'video-worker',
      script: 'scripts/video/worker.sh',
      interpreter: 'bash',
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      watch: false,
      kill_timeout: 15000,
      max_memory_restart: '600M',
      env: { NODE_ENV: 'production' },
    },
  ],
};
