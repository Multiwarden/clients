#!/usr/bin/env bash
# Multiwarden: merges upstream's changes between two upstream commits into the checked-out branch.
#
#   multiwarden/scripts/upstream-merge.sh <last-synced-upstream-commit> <new-upstream-commit>
#
# Multiwarden's history starts from a snapshot of upstream, so upstream's commits are not
# ancestors of ours. Instead of applying a patch (which `git apply` drops entirely when a single
# file cannot be applied), this runs a real 3-way merge with `git merge-tree`:
#   base   = upstream at <last>, without the paths in multiwarden/upstream-removed-paths
#   theirs = upstream at <new>,  without those paths
#   ours   = HEAD
# Every upstream change lands; files that both sides changed get conflict markers.
# The desktop app's version is the exception, because Bitwarden can release a desktop version that
# is not in the browser release we sync to: ours never conflicts, and never goes down.
# The result is staged (not committed). Conflicted paths are written to the file named by
# $CONFLICTS_FILE (default /tmp/conflicts.txt), one per line.
# Exit code: 0 clean, 1 conflicts, anything else an error.
set -euo pipefail

last="$1"
new="$2"
conflicts_file="${CONFLICTS_FILE:-/tmp/conflicts.txt}"
root="$(git rev-parse --show-toplevel)"
cd "$root"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "upstream-merge: the working tree has uncommitted changes" >&2
  exit 2
fi

patterns=()
while read -r path; do
  patterns+=("$path")
done < <(grep -v '^#' multiwarden/upstream-removed-paths | grep -v '^[[:space:]]*$')

desktop_files=(
  apps/desktop/package.json
  apps/desktop/src/package.json
  apps/desktop/src/package-lock.json
  package-lock.json
)

# Bitwarden's desktop version in commit $1.
desktop_version() {
  git show "$1:apps/desktop/package.json" | sed -n 's/^  "version": "\(.*\)",$/\1/p'
}

# A commit with upstream's tree at $1, minus the removed paths, with desktop version $2.
filtered_commit() {
  local index tree from file mode blob
  index="$(mktemp)"
  rm -f "$index"
  GIT_INDEX_FILE="$index" git read-tree "$1"
  if [ "${#patterns[@]}" -gt 0 ]; then
    GIT_INDEX_FILE="$index" git rm -r -q -f --cached --ignore-unmatch -- "${patterns[@]}" > /dev/null
  fi
  from="$(desktop_version "$1")"
  if [ "$from" != "$2" ]; then
    for file in "${desktop_files[@]}"; do
      mode="$(git ls-tree "$1" -- "$file" | cut -d' ' -f1)"
      blob="$(git show "$1:$file" \
        | sed "/\"name\": \"@bitwarden\/desktop\"/,+4 s/\"version\": \"$from\"/\"version\": \"$2\"/" \
        | git hash-object -w --stdin)"
      GIT_INDEX_FILE="$index" git update-index --cacheinfo "$mode,$blob,$file"
    done
  fi
  tree="$(GIT_INDEX_FILE="$index" git write-tree)"
  rm -f "$index"
  git -c user.name=multiwarden -c user.email=multiwarden@localhost \
    commit-tree "$tree" -m "upstream $1 (filtered)"
}

our_desktop="$(desktop_version HEAD)"
new_desktop="$(printf '%s\n%s\n' "$our_desktop" "$(desktop_version "$new")" | sort -V | tail -n 1)"
base="$(filtered_commit "$last" "$our_desktop")"
theirs="$(filtered_commit "$new" "$new_desktop")"

set +e
git merge-tree --write-tree --name-only --no-messages --merge-base="$base" HEAD "$theirs" \
  > /tmp/merge-tree.out
status=$?
set -e
if [ "$status" -gt 1 ]; then
  echo "upstream-merge: git merge-tree failed" >&2
  cat /tmp/merge-tree.out >&2
  exit "$status"
fi

tree="$(head -n 1 /tmp/merge-tree.out)"
tail -n +2 /tmp/merge-tree.out | sed '/^$/d' | sort -u > "$conflicts_file"

# Bring the merged tree (conflict markers included) into the index and the working tree.
git read-tree -m -u HEAD "$tree"

if [ "$status" -eq 1 ]; then
  echo "upstream-merge: $(wc -l < "$conflicts_file") file(s) with conflicts:"
  sed 's/^/  /' "$conflicts_file"
  exit 1
fi
echo "upstream-merge: merged cleanly"
