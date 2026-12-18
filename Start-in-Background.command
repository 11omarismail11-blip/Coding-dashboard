#!/bin/bash
# Starts Liquid Glass Command Center with no window. Stop it from the power button in the app.
exec /bin/bash "$(dirname "$0")/Start-Command-Center.command" --background "$@"
