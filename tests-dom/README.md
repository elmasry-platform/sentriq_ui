DOM tests (jsdom). Not part of `npm test`.
Needs, resolved like this:
- react, react-dom, lucide-react: from the repo's own node_modules (run `npm ci` in the repo first). They are already in package.json.
- jsdom and esbuild: installed OUTSIDE package.json, local only:
    mkdir -p /tmp/domtest && cd /tmp/domtest && npm init -y && npm i jsdom esbuild
Run (from the repo root):
    DOMTEST_MODULES=/tmp/domtest/node_modules node tests-dom/builder-lock.dom.mjs
