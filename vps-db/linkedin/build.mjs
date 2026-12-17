// Writes what the server needs: release.json (the service's files) and compose.yml, which names that release by its SHA-256.
// A new server start waits for one upload and takes only a body with exactly that hash, so no key is needed to deliver it:
//   node build.mjs, deploy compose.yml as project orbit-linkedin, then
//   curl --data-binary @release.json https://n8n.srv2003019.hstgr.cloud/orbit-linkedin/release
// The database login and the shared dashboard key come from the direct API's settings file that is already on the server.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const files = ['worker.sql', 'queue.mjs', 'keys.mjs', 'service.mjs'];
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const { dependencies } = JSON.parse(read('./package.json'));
const release = JSON.stringify({ ...Object.fromEntries(files.map(name => [name, read(name)])), 'package.json': JSON.stringify({ type: 'module', private: true, dependencies }) });
const sha = createHash('sha256').update(release).digest('hex');
writeFileSync(new URL('./release.json', import.meta.url), release);

const compose = `services:
  worker:
    image: node:24-alpine
    user: node
    init: true
    restart: unless-stopped
    mem_limit: 256m
    pids_limit: 128
    security_opt: ["no-new-privileges:true"]
    cap_drop: [ALL]
    env_file: [/docker/orbit-direct-api/.env]
    environment:
      NPM_CONFIG_UPDATE_NOTIFIER: "false"
      RELEASE_SHA: ${sha}
    networks: [orbit]
    labels:
      traefik.enable: "true"
      traefik.docker.network: n8n_default
      traefik.http.routers.orbit-linkedin.rule: "Host(\`n8n.srv2003019.hstgr.cloud\`) && PathPrefix(\`/orbit-linkedin/\`)"
      traefik.http.routers.orbit-linkedin.priority: "200"
      traefik.http.routers.orbit-linkedin.entrypoints: websecure
      traefik.http.routers.orbit-linkedin.tls: "true"
      traefik.http.routers.orbit-linkedin.middlewares: orbit-linkedin-strip
      traefik.http.middlewares.orbit-linkedin-strip.stripprefix.prefixes: /orbit-linkedin
      traefik.http.services.orbit-linkedin.loadbalancer.server.port: "8080"
    command:
      - /bin/sh
      - -c
      - |
        set -eu
        app=/home/node/release-$$RELEASE_SHA
        mkdir -p "$$app"
        cd "$$app"
        if [ ! -f ready ]; then
        node --input-type=commonjs <<'ORBIT_RECEIVE'
        const { createServer } = require('node:http');
        const { createHash } = require('node:crypto');
        const { writeFileSync } = require('node:fs');
        const server = createServer({ requestTimeout: 20000 }, async (req, res) => {
          if (req.method !== 'POST' || req.url !== '/release') return res.writeHead(404).end();
          const chunks = []; let size = 0;
          for await (const chunk of req) { size += chunk.length; if (size > 300000) return req.destroy(); chunks.push(chunk); }
          const body = Buffer.concat(chunks);
          if (createHash('sha256').update(body).digest('hex') !== process.env.RELEASE_SHA) return res.writeHead(422).end();
          for (const [name, text] of Object.entries(JSON.parse(body))) writeFileSync(name, text);
          res.writeHead(201, { Connection: 'close' }).end('stored');
          server.close();
        });
        server.listen(8080, '0.0.0.0', () => console.log('waiting for the release'));
        ORBIT_RECEIVE
        npm install --no-audit --no-fund
        touch ready
        fi
        exec node service.mjs
networks:
  orbit:
    external: true
    name: n8n_default
`;
writeFileSync(new URL('./compose.yml', import.meta.url), compose);
console.log(sha);
