// Chỉ nạp trong tiến trình đo coverage. Các bài dùng vm thường không truyền tên tệp cho TypeScript.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createRequire } = require('node:module');

if (process.env.NODE_V8_COVERAGE && process.env.NODE_TEST_CONTEXT) {
  const local = createRequire(path.resolve('package.json'));
  const ts = local('typescript');
  const sources = new Map();
  const cache = {};
  const read = fs.readFileSync;
  fs.readFileSync = function (file, ...args) {
    const text = read(file, ...args);
    if (typeof file === 'string' && typeof text === 'string' && /[\\/]src[\\/].+\.tsx?$/.test(file)) {
      const filename = path.resolve(file);
      const relative = path.relative(path.resolve(__dirname, '..'), filename).replaceAll('\\', '/');
      if (/^handigo-(backend|web)\/src\//.test(relative)) {
        sources.set(text, sources.has(text) && sources.get(text) !== filename ? null : filename);
      }
    }
    return text;
  };

  function transpileModule(text, options = {}) {
    const filename = sources.get(text);
    const compiler = options.compilerOptions;
    if (!filename || !compiler || compiler.sourceMap || compiler.inlineSourceMap) {
      return ts.transpileModule(text, options);
    }
    const result = ts.transpileModule(text, { ...options, fileName: options.fileName || filename,
      compilerOptions: { ...compiler, sourceMap: true, inlineSources: true } });
    if (!result.sourceMapText) return result;
    const url = pathToFileURL(filename).href;
    const data = JSON.parse(result.sourceMapText);
    data.sources = [url];
    result.outputText = result.outputText.replace(/\/\/# sourceMappingURL=.*$/, '').trimEnd() + '\n//# sourceURL=' + url + '\n';
    cache[url] = { data, lineLengths: result.outputText.split('\n').map(line => line.length) };
    return result;
  }
  require.cache[local.resolve('typescript')].exports = new Proxy(ts, {
    get(target, key) { return key === 'transpileModule' ? transpileModule : target[key]; },
  });
  const directory = process.env.NODE_V8_COVERAGE;
  process.on('exit', () => {
    if (Object.keys(cache).length) fs.writeFileSync(path.join(directory, 'maps-' + process.pid + '.json'),
      JSON.stringify({ result: [], 'source-map-cache': cache }));
  });
}
