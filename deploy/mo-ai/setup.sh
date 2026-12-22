#!/usr/bin/env bash
# Bootstrap an Ubuntu 22.04/24.04 NVIDIA GPU VM for the MO vLLM stack.
# Run as a user with sudo. Review before running.
set -euo pipefail

if ! command -v nvidia-smi >/dev/null 2>&1; then
  echo "NVIDIA driver not found. Install it first, reboot, then re-run:" >&2
  echo "  sudo apt-get update && sudo apt-get install -y ubuntu-drivers-common" >&2
  echo "  sudo ubuntu-drivers autoinstall && sudo reboot" >&2
  exit 1
fi

echo "==> GPU detected:"
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader

if ! command -v docker >/dev/null 2>&1; then
  echo "==> Installing Docker..."
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
fi

if ! dpkg -s nvidia-container-toolkit >/dev/null 2>&1; then
  echo "==> Installing NVIDIA Container Toolkit..."
  curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey \
    | sudo gpg --dearmor -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg
  curl -s -L https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list \
    | sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#g' \
    | sudo tee /etc/apt/sources.list.d/nvidia-container-toolkit.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y nvidia-container-toolkit
  sudo nvidia-ctk runtime configure --runtime=docker
  sudo systemctl restart docker
fi

echo "==> Verifying Docker GPU access..."
docker run --rm --gpus all nvidia/cuda:12.4.1-base-ubuntu22.04 nvidia-smi >/dev/null
echo "Docker GPU access OK."

if [ ! -f .env ]; then
  cp .env.example .env
  KEY="$(openssl rand -hex 32)"
  sed -i "s/^MO_AI_API_KEY=.*/MO_AI_API_KEY=${KEY}/" .env
  echo "==> Created .env with a generated MO_AI_API_KEY. Edit MO_AI_DOMAIN before starting."
else
  echo "==> .env already exists; leaving it unchanged."
fi

echo ""
echo "Next steps:"
echo "  1. Edit deploy/mo-ai/.env and set MO_AI_DOMAIN=mo-ai.yourdomain.com"
echo "  2. Point DNS A/AAAA for that hostname to this VM"
echo "  3. docker compose up -d"
echo "  4. docker compose logs -f vllm"
