#!/bin/sh
# Run from the application root. A piped shell must leave the terminal for Node.
install_escalated() (
    set -eu
    command -v node >/dev/null || { echo 'Escalated requires Node.js 22+.' >&2; exit 1; }
    node -e 'if (Number(process.versions.node.split(".")[0]) < 22) process.exit(1)' ||
        { echo 'Escalated requires Node.js 22+.' >&2; exit 1; }
    # A fixed commit keeps the file behind the digest unchanged. Update both with installer/pin.mjs.
    url='https://raw.githubusercontent.com/escalated-dev/escalated/08955655ae4316ead40dcf6f305b38e3ac638488/installer/escalated.mjs'
    expected='e8c0ae5d912635ed86ec2fbf74862deeb561e778140d4d26ce9ddcc8ef33b419'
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
