
FROM node:24.2.0-slim AS base

# Set working directory
WORKDIR /app

# Install essential dependencies
RUN apt-get update && apt-get install -y \
    curl \
    gnupg \
    apt-transport-https \
    ca-certificates \
    git \
    build-essential

# Install Go
ENV GO_VERSION=1.22.3
RUN curl -OL https://go.dev/dl/go${GO_VERSION}.linux-amd64.tar.gz \
  && tar -C /usr/local -xzf go${GO_VERSION}.linux-amd64.tar.gz \
  && rm go${GO_VERSION}.linux-amd64.tar.gz
ENV PATH=$PATH:/usr/local/go/bin:/root/go/bin
ENV GOPATH=/root/go
ENV HOME=/root

# Install Kubernetes and Google Cloud CLI tools
RUN curl -fsSL https://pkgs.k8s.io/core:/stable:/v1.32/deb/Release.key | gpg --dearmor -o /etc/apt/keyrings/kubernetes-apt-keyring.gpg && \
    chmod 644 /etc/apt/keyrings/kubernetes-apt-keyring.gpg && \
    echo 'deb [signed-by=/etc/apt/keyrings/kubernetes-apt-keyring.gpg] https://pkgs.k8s.io/core:/stable:/v1.32/deb/ /' | tee /etc/apt/sources.list.d/kubernetes.list && \
    curl https://packages.cloud.google.com/apt/doc/apt-key.gpg | gpg --dearmor -o /usr/share/keyrings/cloud.google.gpg && \
    echo "deb [signed-by=/usr/share/keyrings/cloud.google.gpg] https://packages.cloud.google.com/apt cloud-sdk main" | tee -a /etc/apt/sources.list.d/google-cloud-sdk.list && \
    apt-get update && \
    apt-get install -y kubectl google-cloud-cli google-cloud-cli-gke-gcloud-auth-plugin awscli

# Install MCP Grafana binary (Go)
RUN go install github.com/grafana/mcp-grafana/cmd/mcp-grafana@latest

# Back to Next.js app
WORKDIR /app

# Copy and install Node dependencies
COPY package*.json ./
RUN npm ci || npm install

# Install MCP server
RUN npm install -g @hyorimitsu/amazon-cloudwatch-logs-mcp-server

# Copy app source code
COPY . .

ARG GOOGLE_API_KEY

ENV GOOGLE_API_KEY=$GOOGLE_API_KEY

# Build Next.js app
RUN npm run build

# === Production stage: run ===
FROM node:24.2.0-slim AS production

WORKDIR /app

# Copy Go runtime and built binary (optional if MCP binary is used at runtime)
ENV PATH=$PATH:/usr/local/go/bin:/root/go/bin
COPY --from=base /usr/local/go /usr/local/go
COPY --from=base /root/go /root/go

# Install MCP server
RUN npm install -g @hyorimitsu/amazon-cloudwatch-logs-mcp-server

# Copy app artifacts and files
COPY --from=base /app/.next ./.next
COPY --from=base /app/public ./public
COPY --from=base /app/styles ./styles
COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/package.json ./package.json
COPY --from=base /app/app ./app
COPY --from=base /app/utils ./utils
COPY --from=base /app/tsconfig.json ./tsconfig.json


# Set HOME explicitly (used by app to resolve paths like $HOME/go/bin/mcp-grafana)
ENV HOME=/root

EXPOSE 3002
CMD ["npm", "start"]
