#!/bin/bash
set -e
GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; RESET='\033[0m'; BOLD='\033[1m'

echo -e "${CYAN}${BOLD}"
echo "  ╔══════════════════════════════════════════╗"
echo "  ║   🔐  FaceAuth Pro  –  Setup & Launch   ║"
echo "  ╚══════════════════════════════════════════╝"
echo -e "${RESET}"

# Python
python3 --version &>/dev/null || { echo "❌ Python 3 not found"; exit 1; }
echo -e "${GREEN}✔ $(python3 --version)${RESET}"

# venv
[ ! -d "venv" ] && python3 -m venv venv && echo -e "${GREEN}✔ Virtual environment created${RESET}"
source venv/bin/activate
echo -e "${GREEN}✔ venv activated${RESET}"

# packages
echo "Installing packages…"
pip install --upgrade pip -q
pip install -r requirements.txt -q
echo -e "${GREEN}✔ Packages installed${RESET}"

# MongoDB check
if command -v mongod &>/dev/null; then
  echo -e "${GREEN}✔ mongod found${RESET}"
else
  echo -e "${YELLOW}⚠  mongod not found. Install: https://www.mongodb.com/try/download/community${RESET}"
fi

echo ""
echo -e "${GREEN}${BOLD}  🚀  Starting server…${RESET}"
echo -e "  🌐  ${CYAN}http://localhost:5000${RESET}"
echo -e "  📋  ${CYAN}http://localhost:5000/api${RESET}"
echo ""
python3 app.py
