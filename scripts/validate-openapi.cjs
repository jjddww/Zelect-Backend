const fs = require('node:fs');
const path = require('node:path');
const SwaggerParser = require('@apidevtools/swagger-parser');

async function main() {
  const root = path.resolve(__dirname, '..');
  const document = await SwaggerParser.validate(path.join(root, 'src/docs/openapi.yaml'));
  const app = fs.readFileSync(path.join(root, 'src/app.ts'), 'utf8');
  const imports = new Map(
    [...app.matchAll(/import (\w+) from '(\.\/modules\/[^']+)'/g)].map((match) => [
      match[1],
      match[2],
    ]),
  );
  const actual = new Set();
  for (const mount of app.matchAll(/app\.use\('([^']+)', (\w+)\)/g)) {
    const modulePath = imports.get(mount[2]);
    if (!modulePath) continue;
    const route = fs.readFileSync(path.join(root, 'src', `${modulePath}.ts`), 'utf8');
    for (const match of route.matchAll(/router\.(get|post|put|patch|delete)\('([^']+)'/g)) {
      const endpoint = `${mount[1]}${match[2]}`
        .replace(/\/$/, '')
        .replace(/:(\w+)/g, '{$1}');
      actual.add(`${match[1]} ${endpoint}`);
    }
  }
  const documented = new Set();
  const operationIds = new Set();
  for (const [endpoint, item] of Object.entries(document.paths)) {
    for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
      if (!item[method]) continue;
      documented.add(`${method} ${endpoint}`);
      const operationId = item[method].operationId;
      if (!operationId || operationIds.has(operationId)) {
        throw new Error(`Missing or duplicate operationId: ${method} ${endpoint}`);
      }
      operationIds.add(operationId);
    }
  }
  const missing = [...actual].filter((route) => !documented.has(route));
  const extra = [...documented].filter((route) => !actual.has(route));
  if (missing.length || extra.length) {
    throw new Error(`Route mismatch: ${JSON.stringify({ missing, extra })}`);
  }
  console.log(`OpenAPI valid. All ${actual.size} API operations are documented.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
