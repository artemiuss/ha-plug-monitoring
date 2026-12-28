# Contributing

For a bug report, include Home Assistant Core and frontend versions, browser, card versions, units and a small example with fictional meters. Replace private names and addresses with fictional examples. Follow [the security policy](SECURITY.md) for sensitive issues.

## Local tests

Use the latest patch of Python 3.14. CI runs the following commands in separate environments for Home Assistant Core 2026.11.3 and 2026.12.3. Install Node.js 22 or newer for the discovery test.

```sh
python3.14 -m venv /tmp/ha-plug-monitoring-tests
/tmp/ha-plug-monitoring-tests/bin/python -m pip install homeassistant==2026.12.3
TZ=UTC /tmp/ha-plug-monitoring-tests/bin/python -B tests/test_cards.py
```

For the other version, use a fresh environment with `homeassistant==2026.11.3`. Tests run on synthetic inputs and do not connect to a household instance.

## Offline setup tests

Use Node.js 22 or newer along with the activated Python environment above. The browser runs offline with sample data.

~~~sh
python -B tools/build_setup.py
npm install --no-save --ignore-scripts --no-fund --no-audit playwright@1.66.1
./node_modules/.bin/playwright install --only-shell chromium
python -B tests/test_setup.py
node tests/card.cjs
~~~

## Pull requests

1. Start a branch from `main` and keep the change focused.
2. Add a regression case and update the examples or documentation if behavior changes.
3. Run the checks above. Describe the expected behavior, the result and any remaining manual checks.

## Maintainer releases

1. Add a `## vX.Y.Z` heading and release notes to [the changelog](CHANGELOG.md).
2. Wait for CI to pass on the intended `main` commit. Create a new tag such as `v0.3.0` on that commit and push the tag.
3. The tag workflow reruns the tests and publishes the tested files and `SHA256SUMS.txt`. Confirm that the published files match the checksums. If a published release needs a correction, issue a new version.

Release publishing runs only on version tag pushes. Pull requests and manual test runs have read-only repository permissions.
