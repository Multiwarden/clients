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
#
# Bitwarden releases the extension and the desktop app separately, and hotfixes for each on their own
# branch. A sync to one of them therefore keeps fixes that only the other one had, and the version of
# either app never conflicts and never goes down.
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

# Files that hold the version of app $1 (browser or desktop).
version_files() {
  case "$1" in
    browser) echo apps/browser/package.json apps/browser/src/manifest.json apps/browser/src/manifest.v3.json ;;
    desktop) echo apps/desktop/package.json apps/desktop/src/package.json apps/desktop/src/package-lock.json ;;
  esac
  echo package-lock.json
}

# Bitwarden's version of app $2 in commit or tree $1.
app_version() {
  git show "$1:apps/$2/package.json" | sed -n 's/^  "version": "\(.*\)",$/\1/p'
}

# A commit with upstream's tree $1, minus the removed paths, with browser version $2 and desktop
# version $3.
filtered_commit() {
  local index tree app from to file mode blob range
  index="$(mktemp)"
  rm -f "$index"
  GIT_INDEX_FILE="$index" git read-tree "$1"
  if [ "${#patterns[@]}" -gt 0 ]; then
    GIT_INDEX_FILE="$index" git rm -r -q -f --cached --ignore-unmatch -- "${patterns[@]}" > /dev/null
  fi
  for app in browser desktop; do
    from="$(app_version "$1" "$app")"
    to="$2"
    [ "$app" = desktop ] && to="$3"
    [ "$from" = "$to" ] && continue
    for file in $(version_files "$app"); do
      # The version is at the top of each app's own files, and below its name in the shared lock file.
      range="1,12"
      [ "$file" = package-lock.json ] && range="/\"name\": \"@bitwarden\/$app\"/,+4"
      mode="$(GIT_INDEX_FILE="$index" git ls-files -s -- "$file" | cut -d' ' -f1)"
      blob="$(GIT_INDEX_FILE="$index" git show ":$file" \
        | sed "$range s/\"version\": \"$from\"/\"version\": \"$to\"/" \
        | git hash-object -w --stdin)"
      GIT_INDEX_FILE="$index" git update-index --cacheinfo "$mode,$blob,$file"
    done
  done
  tree="$(GIT_INDEX_FILE="$index" git write-tree)"
  rm -f "$index"
  git -c user.name=multiwarden -c user.email=multiwarden@localhost \
    commit-tree "$tree" -m "upstream $1 (filtered)"
}

# The highest of two versions.
highest() {
  printf '%s\n%s\n' "$1" "$2" | sort -V | tail -n 1
}

# When <new> has an older version of either app than <last>, it comes from the other app's hotfix
# branch and can miss fixes that <last> has. Those are kept; where both changed the same lines, <new>
# wins.
source="$new"
for app in browser desktop; do
  last_version="$(app_version "$last" "$app")"
  if [ "$(highest "$last_version" "$(app_version "$new" "$app")")" != "$(app_version "$new" "$app")" ]; then
    source="$(git merge-tree --write-tree --no-messages -X theirs "$last" "$new" | head -n 1)" || true
    if ! git cat-file -e "$source^{tree}" 2> /dev/null; then
      echo "upstream-merge: could not combine $last and $new" >&2
      exit 2
    fi
    break
  fi
done

our_browser="$(app_version HEAD browser)"
our_desktop="$(app_version HEAD desktop)"
base="$(filtered_commit "$last" "$our_browser" "$our_desktop")"
theirs="$(filtered_commit "$source" \
  "$(highest "$our_browser" "$(app_version "$new" browser)")" \
  "$(highest "$our_desktop" "$(app_version "$new" desktop)")")"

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
