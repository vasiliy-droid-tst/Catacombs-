#!/bin/bash
# Shows the game in the browser of this PC, and of phones on the same Wi-Fi. Stop with Ctrl+C.
cd "$(dirname "$0")"; echo "This PC:  http://localhost:8500"; echo "Phone:    http://$(hostname -I | awk '{print $1}'):8500"; exec python3 -m http.server 8500
