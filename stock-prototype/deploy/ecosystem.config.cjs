module.exports = {
  apps: [
    {
      name: 'prototype-stock',
      script: 'node_modules/.bin/next',
      args: 'start',
      cwd: '/home/aowdtxtk/prototype-stock.aowdtech.com',
      interpreter: 'none',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '500M',
      restart_delay: 3000,
      max_restarts: 5,
      env_production: {
        NODE_ENV: 'production',
        PORT: 3100,
      },
      error_file: '/home/aowdtxtk/logs/prototype-stock-error.log',
      out_file: '/home/aowdtxtk/logs/prototype-stock-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
    },
  ],
}
