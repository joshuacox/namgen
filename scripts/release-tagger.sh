#!/usr/bin/env bash
# ==============================================================================
# namgen Release & Version Tagger
# ==============================================================================
# Usage:
#   ./scripts/release-tagger.sh patch      # e.g. 2.0.0 -> 2.0.1 (no confirm)
#   ./scripts/release-tagger.sh minor      # e.g. 2.0.0 -> 2.1.0 (prompts for confirmation)
#   ./scripts/release-tagger.sh major      # e.g. 2.0.0 -> 3.0.0 (prompts for confirmation)
#   ./scripts/release-tagger.sh 2.1.0      # Explicit version
#   ./scripts/release-tagger.sh --push     # Also push commit and tag to origin
#   ./scripts/release-tagger.sh -y         # Skip confirmation prompt for minor/major
#   ./scripts/release-tagger.sh --skip-tests # Skip pre-release JS tests
# ==============================================================================

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${REPO_ROOT}"

if [ -n "$(git status --porcelain)" ]; then
  echo "Error: Working tree has uncommitted changes. Commit or stash them before running release-tagger.sh." >&2
  exit 1
fi

VERSION_FILE="${REPO_ROOT}/VERSION"

if [ ! -f "${VERSION_FILE}" ]; then
  CURRENT_VERSION=$(node -p "require('./package.json').version")
  echo "${CURRENT_VERSION}" > "${VERSION_FILE}"
else
  CURRENT_VERSION=$(cat "${VERSION_FILE}" | tr -d "[:space:]")
fi

TARGET_ARG="patch"
PUSH_FLAG=false
YES_FLAG=false
SKIP_TESTS=false

while [ $# -gt 0 ]; do
  case "$1" in
    --push|-p)
      PUSH_FLAG=true
      shift
      ;;
    --yes|-y)
      YES_FLAG=true
      shift
      ;;
    --skip-tests)
      SKIP_TESTS=true
      shift
      ;;
    --help|-h)
      sed -n '2,13p' "$0"
      exit 0
      ;;
    *)
      TARGET_ARG="$1"
      shift
      ;;
  esac
done

IFS="." read -r MAJOR MINOR PATCH <<< "${CURRENT_VERSION}"
PATCH="${PATCH%%-*}"

case "${TARGET_ARG}" in
  patch)
    NEW_PATCH=$((PATCH + 1))
    NEW_VERSION="${MAJOR}.${MINOR}.${NEW_PATCH}"
    ;;
  minor)
    NEW_MINOR=$((MINOR + 1))
    NEW_VERSION="${MAJOR}.${NEW_MINOR}.0"
    ;;
  major)
    NEW_MAJOR=$((MAJOR + 1))
    NEW_VERSION="${NEW_MAJOR}.0.0"
    ;;
  v*)
    NEW_VERSION="${TARGET_ARG#v}"
    ;;
  *)
    if [[ "${TARGET_ARG}" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
      NEW_VERSION="${TARGET_ARG}"
    else
      echo "Error: Unknown argument \"${TARGET_ARG}\"." >&2
      echo "Usage: $0 [patch|minor|major|<version>] [--push] [--yes] [--skip-tests]" >&2
      exit 1
    fi
    ;;
esac

if [[ ! "${NEW_VERSION}" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
  echo "Error: Invalid version \"${NEW_VERSION}\" (expected X.Y.Z semver)." >&2
  exit 1
fi

IFS="." read -r NEW_MAJ NEW_MIN NEW_PAT <<< "${NEW_VERSION}"
NEW_PAT="${NEW_PAT%%-*}"

RELEASE_TYPE="patch"
if [ "${TARGET_ARG}" == "major" ] || [ "${NEW_MAJ:-0}" -gt "${MAJOR:-0}" ]; then
  RELEASE_TYPE="major"
elif [ "${TARGET_ARG}" == "minor" ] || [ "${NEW_MIN:-0}" -gt "${MINOR:-0}" ]; then
  RELEASE_TYPE="minor"
fi

TAG_NAME="v${NEW_VERSION}"

echo "============================================================"
echo " namgen Release Tagger"
echo " Current Version: ${CURRENT_VERSION}"
echo " New Version:     ${NEW_VERSION} (${TAG_NAME}) [${RELEASE_TYPE}]"
echo "============================================================"

if git rev-parse "${TAG_NAME}" >/dev/null 2>&1; then
  echo "Error: Tag ${TAG_NAME} already exists in git!" >&2
  exit 1
fi

if [ "${RELEASE_TYPE}" == "major" ] || [ "${RELEASE_TYPE}" == "minor" ]; then
  if [ "${YES_FLAG}" != true ]; then
    echo ""
    echo "⚠️  Attention: You are about to initiate a ${RELEASE_TYPE^^} release (${CURRENT_VERSION} -> ${NEW_VERSION})."
    read -r -p "Are you sure you want to proceed with this ${RELEASE_TYPE} release? [y/N]: " CONFIRMATION

    if [[ ! "${CONFIRMATION}" =~ ^[yY]([eE][sS])?$ ]]; then
      echo "Release aborted by user."
      exit 1
    fi
    echo ""
  fi
fi

if [ "${SKIP_TESTS}" != true ]; then
  echo ">> Running pre-release tests (pnpm run test:js)..."
  pnpm run test:js
fi

echo ">> Updating VERSION file..."
echo "${NEW_VERSION}" > "${VERSION_FILE}"

echo ">> Updating monorepo package.json files..."
PKG_FILES=(
  "package.json"
  "packages/namgen.js/package.json"
  "apps/web/package.json"
  "apps/githubio/package.json"
  "apps/electron/package.json"
)

for pkg in "${PKG_FILES[@]}"; do
  if [ -f "${pkg}" ]; then
    node -e '
      const fs = require("fs");
      const [p, ver] = process.argv.slice(1);
      const json = JSON.parse(fs.readFileSync(p, "utf8"));
      json.version = ver;
      fs.writeFileSync(p, JSON.stringify(json, null, 2) + "\n");
    ' -- "${pkg}" "${NEW_VERSION}"
  fi
done

echo ">> Staging and creating git commit..."
STAGE_FILES=("VERSION")
for pkg in "${PKG_FILES[@]}"; do
  if [ -e "${pkg}" ]; then
    STAGE_FILES+=("${pkg}")
  fi
done

git add -- "${STAGE_FILES[@]}"
git commit -m "chore(release): bump version to ${NEW_VERSION}"

echo ">> Creating git tag ${TAG_NAME}..."
git tag -a "${TAG_NAME}" -m "Release ${TAG_NAME}"

echo "============================================================"
echo " Successfully created release ${TAG_NAME}!"
echo " Commit: $(git rev-parse --short HEAD)"
echo " Tag:    ${TAG_NAME}"
echo "============================================================"

if [ "${PUSH_FLAG}" = true ]; then
  echo ">> Pushing HEAD and tag to origin..."
  git push origin HEAD
  git push origin "${TAG_NAME}"
  echo ">> Pushed! GitHub Actions workflows (Release namgen & Build Desktop Apps (Electron)) will now trigger on tag ${TAG_NAME}."
else
  echo ""
  echo "To trigger GitHub Actions release & Electron desktop builds, push branch and tag:"
  echo "  git push origin HEAD"
  echo "  git push origin ${TAG_NAME}"
  echo ""
  echo "Or re-run this script with --push:"
  echo "  ./scripts/release-tagger.sh [patch|minor|major] --push"
fi
