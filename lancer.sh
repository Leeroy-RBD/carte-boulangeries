#!/bin/sh
# Lance la carte sur http://localhost:8000
cd "$(dirname "$0")/site" && echo "Carte disponible sur http://localhost:8000 (Ctrl+C pour arrêter)" && (sleep 1; open http://localhost:8000) & cd "$(dirname "$0")/site" && python3 -m http.server 8000
