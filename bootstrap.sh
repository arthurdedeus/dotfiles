#!/usr/bin/env bash
set -euo pipefail

DOTFILES_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# ── Symlink map (source:target) ─────────────────────────────────────────────
SYMLINKS=(
  # zsh
  "zsh/zshrc:$HOME/.zshrc"
  "zsh/zprofile:$HOME/.zprofile"
  "zsh/zshenv:$HOME/.zshenv"

  # git
  "git/ignore:$HOME/.config/git/ignore"

  # claude
  "claude/CLAUDE.md:$HOME/.claude/CLAUDE.md"
  "claude/AGENTS.md:$HOME/.pi/agent/AGENTS.md"
  "claude/settings.json:$HOME/.claude/settings.json"
  "skills:$HOME/.claude/skills"
  "claude/knowledge:$HOME/.claude/knowledge"
  "claude/agents:$HOME/.claude/agents"
  "claude/plans:$HOME/.claude/plans"

  # shared skills
  "skills/build-it:$HOME/.agents/skills/build-it"
  "skills/build-it:$HOME/.gemini/config/skills/build-it"
  "skills/check-thread:$HOME/.agents/skills/check-thread"
  "skills/check-thread:$HOME/.codex/skills/check-thread"
  "skills/check-thread:$HOME/.gemini/skills/check-thread"
  "skills/check-thread:$HOME/.cursor/skills/check-thread"
  "skills/check-thread:$HOME/.copilot/skills/check-thread"
  "skills/check-thread:$HOME/.config/opencode/skills/check-thread"
  "skills/write-words-good:$HOME/.agents/skills/write-words-good"
  "skills/write-words-good:$HOME/.codex/skills/write-words-good"
  "skills/write-words-good:$HOME/.gemini/skills/write-words-good"
  "skills/write-words-good:$HOME/.cursor/skills/write-words-good"
  "skills/write-words-good:$HOME/.copilot/skills/write-words-good"
  "skills/write-words-good:$HOME/.config/opencode/skills/write-words-good"
  "skills/posthog-html-deck:$HOME/.agents/skills/posthog-html-deck"
  "skills/posthog-html-deck:$HOME/.codex/skills/posthog-html-deck"
  "skills/posthog-html-deck:$HOME/.gemini/skills/posthog-html-deck"
  "skills/posthog-html-deck:$HOME/.cursor/skills/posthog-html-deck"
  "skills/posthog-html-deck:$HOME/.copilot/skills/posthog-html-deck"
  "skills/posthog-html-deck:$HOME/.config/opencode/skills/posthog-html-deck"

  # zed
  "zed/settings.json:$HOME/.config/zed/settings.json"

  # gh
  "gh/config.yml:$HOME/.config/gh/config.yml"

  # direnv
  "direnv/direnv.toml:$HOME/.config/direnv/direnv.toml"
)

# ── Helpers ──────────────────────────────────────────────────────────────────
info()  { printf "\033[1;34m▸\033[0m %s\n" "$1"; }
ok()    { printf "\033[1;32m✓\033[0m %s\n" "$1"; }
warn()  { printf "\033[1;33m!\033[0m %s\n" "$1"; }
error() { printf "\033[1;31m✗\033[0m %s\n" "$1"; }

link_file() {
  local src="$1" dst="$2"
  mkdir -p "$(dirname "$dst")"

  if [ -L "$dst" ]; then
    local current_target
    current_target="$(readlink "$dst")"
    if [ "$current_target" = "$src" ]; then
      return 0
    fi
    rm "$dst"
  elif [ -e "$dst" ]; then
    local action="${LINK_ACTION:-}"
    if [ -z "$action" ]; then
      warn "$dst already exists"
      printf "  [s]kip, [o]verwrite, [b]ackup, [S]kip all, [O]verwrite all, [B]ackup all? "
      if [ -t 0 ]; then
        read -r action </dev/tty
      else
        action="B"
        printf "B (no terminal)\n"
      fi
    fi
    case "$action" in
      o|O) [ "$action" = "O" ] && export LINK_ACTION="o"; rm -rf "$dst" ;;
      b|B) [ "$action" = "B" ] && export LINK_ACTION="b"; mv "$dst" "$dst.backup"; warn "backed up $dst → $dst.backup" ;;
      s|S) [ "$action" = "S" ] && export LINK_ACTION="s"; warn "skipped $dst"; return 0 ;;
      *)   warn "skipped $dst"; return 0 ;;
    esac
  fi

  ln -s "$src" "$dst"
  ok "linked $dst → $src"
}

# ── 1. Homebrew ──────────────────────────────────────────────────────────────
load_brew() {
  local brew_bin
  for brew_bin in /opt/homebrew/bin/brew /home/linuxbrew/.linuxbrew/bin/brew; do
    if [ -x "$brew_bin" ]; then
      eval "$("$brew_bin" shellenv)"
      return 0
    fi
  done
  return 1
}

if ! command -v brew &>/dev/null && ! load_brew; then
  info "Installing Homebrew…"
  NONINTERACTIVE=1 /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  load_brew
else
  ok "Homebrew already installed"
fi

# ── 2. Brewfile ──────────────────────────────────────────────────────────────
info "Installing packages from Brewfile…"
brew bundle --file="$DOTFILES_DIR/Brewfile" || warn "Some Brewfile dependencies failed (may need sudo). Continuing…"

# ── 3. Oh My Zsh ────────────────────────────────────────────────────────────
if [ ! -d "$HOME/.oh-my-zsh" ]; then
  info "Installing Oh My Zsh…"
  sh -c "$(curl -fsSL https://raw.githubusercontent.com/ohmyzsh/ohmyzsh/master/tools/install.sh)" "" --unattended
else
  ok "Oh My Zsh already installed"
fi

# ── 4. Zsh plugins ──────────────────────────────────────────────────────────
ZSH_CUSTOM="${ZSH_CUSTOM:-$HOME/.oh-my-zsh/custom}"
declare -A PLUGINS=(
  [zsh-autosuggestions]="https://github.com/zsh-users/zsh-autosuggestions"
  [zsh-syntax-highlighting]="https://github.com/zsh-users/zsh-syntax-highlighting"
  [fast-syntax-highlighting]="https://github.com/zdharma-continuum/fast-syntax-highlighting"
  [zsh-autocomplete]="https://github.com/marlonrichert/zsh-autocomplete"
)
for plugin in "${!PLUGINS[@]}"; do
  dest="$ZSH_CUSTOM/plugins/$plugin"
  if [ ! -d "$dest" ]; then
    info "Cloning $plugin…"
    git clone --depth=1 "${PLUGINS[$plugin]}" "$dest"
  else
    ok "$plugin already installed"
  fi
done

# ── 5. Symlinks ──────────────────────────────────────────────────────────────
info "Creating symlinks…"
for entry in "${SYMLINKS[@]}"; do
  src="$DOTFILES_DIR/${entry%%:*}"
  dst="${entry#*:}"
  link_file "$src" "$dst"
done

echo ""
ok "All done! Open a new terminal to pick up changes."
