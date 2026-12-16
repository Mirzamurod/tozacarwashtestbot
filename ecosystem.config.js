// PM2 sozlamasi: pm2 start ecosystem.config.js
module.exports = {
  apps: [
    {
      name: 'carwash-bot',
      script: 'dist/main.js',
      cwd: __dirname, // .env shu papkadan o'qiladi
      // Telegram long polling — faqat BITTA nusxa ishlashi shart (ikkitasi 409 Conflict beradi)
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      restart_delay: 5000,
      max_restarts: 50,
      max_memory_restart: '400M',
      kill_timeout: 10000, // to'xtatishda bot va bazani toza yopishga vaqt
      time: true,
      env: {
        NODE_ENV: 'production',
        TZ: 'Asia/Tashkent',
      },
    },
  ],
};
