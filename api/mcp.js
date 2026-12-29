import { handleMcpHttpRequest } from '../dist/http-server.js';

export default async function handler(req, res) {
  return handleMcpHttpRequest(req, res);
}
