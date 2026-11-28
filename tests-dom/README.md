DOM tests (jsdom). Not part of `npm test`; jsdom and esbuild are installed outside package.json:
  mkdir -p /tmp/domtest && cd /tmp/domtest && npm init -y && npm i jsdom esbuild
  DOMTEST_MODULES=/tmp/domtest/node_modules node tests-dom/builder-lock.dom.mjs
