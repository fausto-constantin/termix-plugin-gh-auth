ARG TERMIX_BASE_IMAGE=ghcr.io/termix-ssh/termix:latest
FROM ${TERMIX_BASE_IMAGE}

# Termix's upstream entrypoint starts the core launcher as root and launches
# each plugin under its own runtime user. Keep that entrypoint and user model.
USER root

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl git \
    && install -d -m 0755 /etc/apt/keyrings \
    && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg -o /etc/apt/keyrings/githubcli-archive-keyring.gpg \
    && chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg \
    && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" > /etc/apt/sources.list.d/github-cli.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends gh \
    && rm -rf /var/lib/apt/lists/*

# Intentionally do not replace CMD, ENTRYPOINT, VOLUME, or the Termix runtime.
