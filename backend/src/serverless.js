import { connectLambda } from '@netlify/blobs';
import serverless from 'serverless-http';
import { createApp } from './app.js';

const app = createApp();
const serverlessHandler = serverless(app, {
  binary: ['image/*', 'multipart/form-data', 'application/octet-stream'],
});

export async function handler(event, context) {
  context.callbackWaitsForEmptyEventLoop = false;
  connectLambda(event);

  if (event.path && event.path.startsWith('/.netlify/functions/api')) {
    const stripped = event.path.slice('/.netlify/functions/api'.length) || '/';
    event.path =
      stripped.startsWith('/api/') || stripped.startsWith('/uploads/')
        ? stripped
        : `/api${stripped.startsWith('/') ? '' : '/'}${stripped}`;
  }

  return serverlessHandler(event, context);
}
