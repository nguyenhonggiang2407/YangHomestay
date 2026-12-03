#!/usr/bin/env bash
# Isolated GitHub runner SDK; only android-sdk-license packages are installed.
# Review https://developer.android.com/studio/terms before enabling this workflow.
set -euo pipefail
: "${RUNNER_TEMP:?GitHub runner temporary directory required}"
: "${GITHUB_ENV:?GitHub environment file required}"

sdk_dir="$RUNNER_TEMP/yang-android-sdk"
archive="$RUNNER_TEMP/yang-android-commandline.zip"
unpacked="$RUNNER_TEMP/yang-android-commandline"
mkdir -p "$sdk_dir/cmdline-tools" "$unpacked"
curl --fail --location --retry 2 --output "$archive" \
  https://dl.google.com/android/repository/commandlinetools-linux-15859902_latest.zip
printf '%s  %s\n' \
  4e4c464f145a7512b57d088ac6c278c03c9eea610886b35a5e0804e74eedf583 "$archive" | sha256sum --check --strict
unzip -q "$archive" -d "$unpacked"
mv "$unpacked/cmdline-tools" "$sdk_dir/cmdline-tools/latest"
printf 'y\n' | "$sdk_dir/cmdline-tools/latest/bin/sdkmanager" \
  --sdk_root="$sdk_dir" 'platforms;android-36' 'build-tools;35.0.0' \
  > "$RUNNER_TEMP/yang-android-sdk-install.log" 2>&1 || {
    tail -n 60 "$RUNNER_TEMP/yang-android-sdk-install.log"
    exit 1
  }
printf 'ANDROID_HOME=%s\n' "$sdk_dir" >> "$GITHUB_ENV"
printf 'ANDROID_SDK_ROOT=%s\n' "$sdk_dir" >> "$GITHUB_ENV"
