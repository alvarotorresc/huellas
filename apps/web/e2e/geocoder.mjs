// Stands in for the public geocoder while the journeys run: publishing asks which
// town a loss happened in, and nothing outside this machine should be asked.
import { createServer } from 'node:http';

createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ muni: 'Sevilla', poblacion: 'Sevilla' }));
}).listen(Number(process.argv[2]), '127.0.0.1');
