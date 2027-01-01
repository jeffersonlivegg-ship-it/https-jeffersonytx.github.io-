// JeffersonYTx — backend para os 3 vídeos mais recentes via RSS público do YouTube
// Não precisa de chave de API nem de cadastro no Google Cloud.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const CHANNEL_ID = 'UCiiLysN31pmMoBn_yHX1oCA';
const RSS_URL = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + CHANNEL_ID;
const CACHE_MS = 5 * 60 * 1000;
let cached = null;
let cachedAt = 0;

function decodeXml(value='') {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .trim();
}
function tagValue(block, tag) {
  const re = new RegExp('<(?:[\\w.-]+:)?' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?' + tag + '\\s*>', 'i');
  const match = block.match(re);
  return match ? decodeXml(match[1]) : '';
}
async function fetchLatestVideos(force=false) {
  if (!force && cached && Date.now() - cachedAt < CACHE_MS) return cached;

  const response = await fetch(RSS_URL, {
    signal: AbortSignal.timeout(15000),
    headers: {'User-Agent':'JeffersonYTxWebsite/1.0 (+public YouTube RSS reader)', 'Accept':'application/atom+xml, application/xml, text/xml'}
  });
  if (!response.ok) {
    const error = new Error('Não foi possível consultar o feed público do YouTube (HTTP ' + response.status + '). Tente novamente mais tarde.');
    error.status = 502;
    throw error;
  }
  const xml = await response.text();
  const entries = [...xml.matchAll(/<(?:[\w.-]+:)?entry(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?entry\s*>/gi)];
  const videos = entries.slice(0, 3).map(match => {
    const block = match[1];
    const videoId = tagValue(block, 'videoId');
    const title = tagValue(block, 'title');
    const publishedAt = tagValue(block, 'published');
    if (!videoId) return null;
    return {
      videoId,
      title: title || 'Vídeo do JeffersonYTx',
      thumbnail: 'https://i.ytimg.com/vi/' + encodeURIComponent(videoId) + '/hqdefault.jpg',
      publishedAt
    };
  }).filter(Boolean);

  cached = {channelId:CHANNEL_ID, videos, updatedAt:new Date().toISOString(), source:'YouTube public RSS'};
  cachedAt = Date.now();
  return cached;
}

function send(res, status, body, contentType='application/json; charset=utf-8') {
  if (res.headersSent) return;
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {'Content-Type':contentType, 'Cache-Control':'no-store'});
  res.end(payload);
}

const mime = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8', '.jpg':'image/jpeg',
  '.jpeg':'image/jpeg', '.png':'image/png', '.webp':'image/webp',
  '.svg':'image/svg+xml', '.txt':'text/plain; charset=utf-8'
};
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/latest-videos' && req.method === 'GET') {
    try {
      const result = await fetchLatestVideos(url.searchParams.get('refresh') === '1');
      return send(res, 200, result);
    } catch (error) {
      return send(res, error.status || 502, {message:error.message});
    }
  }
  let pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const filePath = path.resolve(ROOT, '.' + pathname);
  if (!filePath.startsWith(ROOT + path.sep) && filePath !== path.join(ROOT, 'index.html')) {
    return send(res, 403, 'Forbidden', 'text/plain; charset=utf-8');
  }
  fs.readFile(filePath, (err, contents) => {
    if (err) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    res.writeHead(200, {'Content-Type':mime[path.extname(filePath).toLowerCase()] || 'application/octet-stream'});
    res.end(contents);
  });
});
server.listen(PORT, () => {
  console.log('JeffersonYTx no ar: http://localhost:' + PORT);
});
