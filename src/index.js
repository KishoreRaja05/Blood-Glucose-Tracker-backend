const app = require('./app');
const env = require('./config/env');

app.listen(env.port, () => {
  console.log(`Sweety API server listening on http://localhost:${env.port}`);
});
