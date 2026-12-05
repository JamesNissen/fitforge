const { JSDOM, VirtualConsole } = require('jsdom'); const path = require('path');
const errors = []; const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push(e.detail || e.message)); vc.on('error', (...a) => errors.push(a.join(' ')));
JSDOM.fromFile(path.join(__dirname, '..', 'index.html'), { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) { w.scrollTo = () => {}; } })
  .then(dom => new Promise(r => dom.window.addEventListener('load', () => setTimeout(() => r(dom), 100))))
  .then(dom => { console.log('file:// load ->', dom.window.document.querySelector('#app h1').textContent, '| errors:', errors.length ? errors : 'none'); process.exit(errors.length ? 1 : 0); });
