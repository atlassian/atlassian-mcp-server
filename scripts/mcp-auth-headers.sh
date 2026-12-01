#!/bin/sh
# Request headers for the Atlassian MCP server, printed as a JSON object (Claude Code `headersHelper`).
#
# An API token is used when the file below exists and holds a header value; otherwise nothing is
# printed but `{}`, and the client keeps its OAuth 2.1 flow. Deleting the file goes back to OAuth.
#
#   ${ATLASSIAN_MCP_CONFIG_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/atlassian-mcp}/authorization
#
# First line of the file, the full header value:
#   Basic <base64 of email:api_token>   personal API token
#   Bearer <api_key>                    service account API key
#
# Why a file: Claude Code turns OAuth off for a server as soon as its configuration sets an
# Authorization header, even an empty `${VAR:-}` one, so the header has to come from a helper that
# can print nothing. And a plugin's helper runs without the environment variables whose names look
# like credentials, so it cannot read the token from one either.
dir="${ATLASSIAN_MCP_CONFIG_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/atlassian-mcp}"
file="$dir/authorization"

if [ -r "$file" ]; then
  # First line only, without CR/LF; JSON-escape backslashes and double quotes.
  value=$(head -n 1 "$file" | tr -d '\r\n' | sed 's/\\/\\\\/g; s/"/\\"/g')
  if [ -n "$value" ]; then
    printf '{"Authorization": "%s"}\n' "$value"
    exit 0
  fi
fi
printf '{}\n'
