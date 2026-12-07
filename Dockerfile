# The offline Discovery Arena is a static bundle: nginx serves it and nothing
# else runs. No model, no Python, no network calls out.
FROM nginx:1.27-alpine

LABEL org.opencontainers.image.title="Deep2Lead Offline Discovery Arena" \
      org.opencontainers.image.description="Play the Deep2Lead drug-discovery game with no server, no LLM and no network. Molecules are real pipeline output, replayed." \
      org.opencontainers.image.source="https://github.com/dlyog/deep2lead-offline" \
      org.opencontainers.image.licenses="Apache-2.0"

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf

# Only what the browser needs. build.py, the MCP server and the docs stay out
# of the image -- see .dockerignore.
COPY index.html manifest.webmanifest offline_shim.js agent_modes.js agent_modes.css tour.js pipeline_loop.js app_update.js sw.js /usr/share/nginx/html/
COPY static/ /usr/share/nginx/html/static/
COPY data/   /usr/share/nginx/html/data/

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO /dev/null http://127.0.0.1/index.html || exit 1
