#!/usr/bin/env bash
# Probe OS, CPU arch, NVIDIA GPU, ffmpeg, and Python/PyTorch/Demucs status
# for the beatmap-generate skill.

set -u

OS="$(uname -s)"
ARCH="$(uname -m)"
VENV="${DEMUCS_VENV:-$HOME/.cache/demucs-venv}"

echo "=== System ==="
echo "OS:   $OS"
echo "Arch: $ARCH"

case "$ARCH" in
  aarch64|arm64|armv7l|armv8*)
    echo "Arch class: ARM (Linux ARM -> default to CPU PyTorch)"
    ;;
  x86_64|amd64)
    echo "Arch class: x86_64 (ask user if repeated generation -> check NVIDIA GPU)"
    ;;
  *)
    echo "Arch class: other ($ARCH -> default to CPU PyTorch)"
    ;;
esac

echo ""
echo "=== NVIDIA GPU ==="
if command -v nvidia-smi >/dev/null 2>&1; then
  GPU_INFO="$(nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv,noheader 2>/dev/null)"
  if [ $? -eq 0 ] && [ -n "$GPU_INFO" ]; then
    echo "$GPU_INFO"
    CUDA_VER="$(nvidia-smi 2>/dev/null | sed -n 's/.*CUDA Version: \([0-9.]*\).*/\1/p' | head -n 1)"
    echo "NVIDIA GPU: detected (driver CUDA: ${CUDA_VER:-unknown})"
  else
    echo "NVIDIA GPU: nvidia-smi present but no active GPU detected"
  fi
else
  echo "NVIDIA GPU: not found"
fi

echo ""
echo "=== CLI Tools ==="
for cmd in ffmpeg ffprobe python3; do
  if command -v "$cmd" >/dev/null 2>&1; then
    echo "$cmd: $(command -v "$cmd")"
  else
    echo "$cmd: MISSING"
  fi
done

echo ""
echo "=== Python Environment ==="
PY="python3"
if [ -x "$VENV/bin/python" ]; then
  PY="$VENV/bin/python"
  echo "Venv: $VENV (found)"
else
  echo "Venv: $VENV (not created yet; inspecting system python3)"
fi

"$PY" - <<'EOF'
import importlib.util

for mod in ["numpy", "scipy", "librosa", "soundfile", "torch", "demucs"]:
    spec = importlib.util.find_spec(mod)
    if spec is None:
        print(f"  {mod:10s}: MISSING")
    elif mod == "torch":
        import torch
        print(f"  {mod:10s}: {torch.__version__} (cuda_available={torch.cuda.is_available()})")
    else:
        print(f"  {mod:10s}: OK")
EOF
