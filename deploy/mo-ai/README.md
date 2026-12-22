# MO self-hosted AI (gpt-oss-20b on vLLM)

Runs **`openai/gpt-oss-20b`** behind vLLM with an OpenAI-compatible API, fronted by Caddy (automatic HTTPS + bearer-token auth). Busmo's `/api/ask-mo` uses it when `MO_AI_BASE_URL` is set (see `src/ai/openai-compatible.ts`).

## What you need

- A dedicated Ubuntu 22.04/24.04 VM with **1× 24 GB NVIDIA GPU** (RTX 4090, L4, A10G). For `gpt-oss-120b`, use a single 80 GB GPU (H100/A100) or 2× 48 GB and change the model.
- ~80 GB disk (model weights are ~13 GB; leave room for Docker images + HF cache).
- NVIDIA driver + CUDA-compatible runtime, Docker, and the NVIDIA Container Toolkit.
- A DNS `A`/`AAAA` record for your hostname (e.g. `mo-ai.busmo.io`) pointing at the VM.
- Ports **80/443** open to the internet (Caddy TLS); keep **8000** closed (vLLM is private to the Docker network).

## 1. Provision the VM

Install NVIDIA driver + container toolkit (Ubuntu):

```bash
# NVIDIA driver (pick the version your provider recommends)
sudo apt-get update
sudo apt-get install -y ubuntu-drivers-common
sudo ubuntu-drivers autoinstall
sudo reboot

# After reboot, confirm GPU:
nvidia-smi
```

Install Docker + NVIDIA Container Toolkit:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
# re-login, then:

curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey \
  | sudo gpg --dearmor -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg
curl -s -L https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list \
  | sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#g' \
  | sudo tee /etc/apt/sources.list.d/nvidia-container-toolkit.list
sudo apt-get update && sudo apt-get install -y nvidia-container-toolkit
sudo nvidia-ctk runtime configure --runtime=docker
sudo systemctl restart docker

# Confirm Docker sees the GPU:
docker run --rm --gpus all nvidia/cuda:12.4.1-base-ubuntu22.04 nvidia-smi
```

## 2. Deploy

```bash
git clone <your-repo> /opt/mo-sell && cd /opt/mo-sell/deploy/mo-ai
# or copy this deploy/mo-ai folder to the VM

cp .env.example .env
# Edit .env:
#   MO_AI_API_KEY=$(openssl rand -hex 32)
#   MO_AI_DOMAIN=mo-ai.busmo.io

docker compose up -d
docker compose logs -f vllm
```

The first boot downloads ~13 GB of weights into the `hf-cache` volume; later restarts reuse it. `start_period` gives it 5 minutes to load before health checks count.

## 3. Verify

```bash
# From the VM (vLLM is private, so go through Caddy on localhost with the Host header
# or use the public hostname once DNS has propagated):
curl -sS https://mo-ai.busmo.io/healthz

curl -sS https://mo-ai.busmo.io/v1/chat/completions \
  -H "Authorization: Bearer $MO_AI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "openai/gpt-oss-20b",
    "messages": [{"role":"user","content":"Reply with exactly: OK"}],
    "reasoning_effort": "low",
    "max_tokens": 32,
    "stream": false
  }'
```

Expect `{"choices":[{"message":{"content":"OK", ...}}], ...}`. (gpt-oss may include a `reasoning`/`reasoning_content` field; Busmo ignores it and uses `content`.)

## 4. Point Busmo at it

Set these in Vercel (Production + Preview as appropriate):

```env
MO_AI_BASE_URL=https://mo-ai.busmo.io/v1
MO_AI_API_KEY=<same value as MO_AI_API_KEY on the VM>
MO_AI_MODEL=openai/gpt-oss-20b
MO_AI_REASONING_EFFORT=low
AI_HEALTH_TOKEN=<random secret for the health probe>

# Keep Mistral configured — it stays the automatic fallback and handles
# image inputs + voice transcription (gpt-oss-20b is text-only).
MISTRAL_API_KEY=<existing>
```

Then redeploy and check:

```bash
curl -sS https://busmo.io/api/ai/health -H "x-ai-health-token: <AI_HEALTH_TOKEN>"
```

You want `"selfHosted":{"configured":true,...,"probe":{"ok":true,...}}`.

## 5. Ops

```bash
docker compose ps                 # status
docker compose logs -f vllm       # model logs
docker compose logs -f caddy      # access logs
docker compose pull && docker compose up -d   # upgrade vLLM/Caddy
docker compose down               # stop (keeps model cache volume)
```

Resource notes for a 24 GB card running `gpt-oss-20b` (MXFP4, ~13 GB weights):
- `--max-model-len 16384` keeps KV cache within 24 GB; raise only if you confirm headroom.
- `--enable-prefix-caching` matters for MO: the system prompt is large/static, so repeated turns reuse KV cache.
- If you OOM, lower `VLLM_MAX_MODEL_LEN` (e.g. 12288) or `VLLM_GPU_MEMORY_UTILIZATION` (e.g. 0.88).

## Upgrading to gpt-oss-120b

Same stack, bigger GPU (1× 80 GB H100/A100). In `.env`:

```env
MO_AI_MODEL=openai/gpt-oss-120b
VLLM_MAX_MODEL_LEN=32768
```

No Busmo code changes required — only the env var / VM size.

## Security checklist

- [ ] `MO_AI_API_KEY` is a long random secret; same value in VM `.env` and Vercel.
- [ ] Port 8000 is NOT exposed publicly (compose uses `expose`, not `ports`).
- [ ] DNS points to the VM; Caddy serves HTTPS only.
- [ ] `AI_HEALTH_TOKEN` set in Vercel so `/api/ai/health` is not public.
- [ ] Mistral key kept for fallback/vision/STT.
- [ ] VM firewall allows only 22 (your IP), 80, 443.
