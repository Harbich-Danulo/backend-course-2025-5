const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { program } = require('commander');
const superagent = require('superagent');

program
  .requiredOption('-H, --host <address>', 'адреса сервера')
  .requiredOption('-p, --port <number>', 'порт сервера')
  .requiredOption('-c, --cache <path>', 'шлях до директорії кешу');

program.parse(process.argv);
const options = program.opts();

async function initCache() {
  console.log(`[System] Перевірка директорії кешу: ${options.cache}...`);
  try {
    await fs.mkdir(options.cache, { recursive: true });
    console.log(`[System] Директорія кешу готова.`);
  } catch (err) {
    console.error("[Error] Не вдалося створити директорію кешу:", err);
    process.exit(1);
  }
}

const server = http.createServer(async (req, res) => {
  console.log(`[Request] Отримано запит: ${req.method} ${req.url}`);

  const statusCode = req.url.slice(1); 
  const cacheFilePath = path.join(options.cache, `${statusCode}.jpg`);

  if (!/^\d+$/.test(statusCode)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    return res.end('Not Found');
  }

  try {
    if (req.method === 'GET') {
      try {
        const data = await fs.readFile(cacheFilePath);
        console.log(`[Cache] Файл ${statusCode}.jpg знайдено в кеші.`);
        res.writeHead(200, { 'Content-Type': 'image/jpeg' }); 
        return res.end(data);
      } catch (err) {
        console.log(`[Cache] Файл ${statusCode}.jpg відсутній. Запит до http.cat...`);
        try {
          const response = await superagent.get(`https://http.cat/${statusCode}`);
          const image = response.body;
          
          await fs.writeFile(cacheFilePath, image); 
          console.log(`[External] Зображення ${statusCode} збережено в кеш.`);
          
          res.writeHead(200, { 'Content-Type': 'image/jpeg' }); 
          return res.end(image);
        } catch (fetchErr) {
          console.error(`[External] Помилка отримання з http.cat: ${fetchErr.message}`);
          res.writeHead(404, { 'Content-Type': 'text/plain' }); 
          return res.end('Not Found');
        }
      }
    } 
    
    else if (req.method === 'PUT') {
      let body = [];
      req.on('data', chunk => body.push(chunk));
      req.on('end', async () => {
        try {
          const buffer = Buffer.concat(body);
          await fs.writeFile(cacheFilePath, buffer);
          console.log(`[Storage] Файл ${statusCode}.jpg успішно оновлено/створено.`);
          res.writeHead(201, { 'Content-Type': 'text/plain' });
          res.end('Created');
        } catch (writeErr) {
          res.writeHead(500);
          res.end('Error writing file');
        }
      });
    } 
    
    else if (req.method === 'DELETE') {
      try {
        await fs.unlink(cacheFilePath);
        console.log(`[Storage] Файл ${statusCode}.jpg видалено.`);
        res.writeHead(200, { 'Content-Type': 'text/plain' }); 
        res.end('Deleted');
      } catch (err) {
        console.log(`[Error] Файл ${statusCode}.jpg не знайдено для видалення.`);
        res.writeHead(404, { 'Content-Type': 'text/plain' }); 
        res.end('Not Found');
      }
    } 
    
    else {
      console.log(`[Security] Метод ${req.method} не дозволений.`);
      res.writeHead(405, { 'Content-Type': 'text/plain' }); 
      res.end('Method Not Allowed');
    }
  } catch (globalErr) {
    console.error("[Critical Error]", globalErr);
    res.writeHead(500);
    res.end('Internal Server Error');
  }
});

initCache().then(() => {
  server.listen(options.port, options.host, () => {
    console.log(`\n=== Сервер запущено ===`);
    console.log(`Адреса: http://${options.host}:${options.port}`);
    console.log(`Кеш: ${path.resolve(options.cache)}`);
    console.log(`=======================\n`);
  });
});