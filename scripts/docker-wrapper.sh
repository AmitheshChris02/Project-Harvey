#!/bin/bash
# Docker wrapper to use the correct socket path on this system

export DOCKER_HOST=unix:///Users/compshar/.docker/run/docker.sock

# If docker-credential-desktop is missing, use the system one
if [[ ! -f /usr/local/bin/docker-credential-desktop ]]; then
    export PATH="/usr/local/bin:$PATH"
fi

# Run docker with all arguments
exec docker "$@"
