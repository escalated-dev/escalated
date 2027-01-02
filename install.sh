#!/bin/sh
# Run from the application root. A piped shell must leave the terminal for Node.
install_escalated() (
    set -eu
    command -v node >/dev/null || { echo 'Escalated requires Node.js 22+.' >&2; exit 1; }
    node -e 'if (Number(process.versions.node.split(".")[0]) < 22) process.exit(1)' ||
        { echo 'Escalated requires Node.js 22+.' >&2; exit 1; }
    # A fixed commit keeps the file behind the digest unchanged. Update both with installer/pin.mjs.
    url='https://raw.githubusercontent.com/escalated-dev/escalated/7daeaccc554d50ab1d713829425d555a7e000d80/installer/escalated.mjs'
    expected='ecf8661a6930997581affd0d45cd8997ce94ef410d4df65c3400483186515589'
    dir=$(mktemp -d)
    file="$dir/escalated.mjs"
    trap 'rm -f "$file"; rmdir "$dir"' EXIT
    trap 'exit 1' HUP INT TERM
    curl -fsSL "$url" > "$file"
    actual=$(node -e 'console.log(require("node:crypto").createHash("sha256").update(require("node:fs").readFileSync(process.argv[1])).digest("hex"))' "$file")
    if [ "$actual" != "$expected" ]; then
        echo 'Escalated installer checksum mismatch. Download the launcher again.' >&2
        exit 1
    fi
    if [ -t 1 ] && [ ! -t 0 ] && ( : < /dev/tty ) 2>/dev/null; then
        node "$file" "$@" < /dev/tty
    else
        node "$file" "$@"
    fi
)
install_escalated "$@"
