# Security Policy

## Supported versions

Security fixes are provided for the latest Cognivoy release on the `1.5.x`
line and for the current `main` branch. Older releases may receive a fix only
when the maintainer determines that a backport is practical.

| Version | Supported |
| --- | --- |
| Latest `1.5.x` release | Yes |
| Current `main` | Yes |
| Earlier releases | No |

## Reporting a vulnerability

Use GitHub's private vulnerability reporting feature for this repository. If
that option is not visible, email **chenchunrun@live.com** with the subject
`Cognivoy security report`. Do not open a public issue or include credentials,
personal data, access tokens, or working exploit payloads in public discussions.

Include the affected version or commit, deployment mode, impact, reproduction
conditions, and any suggested remediation. You should receive an acknowledgement
within 3 business days and an initial assessment within 7 business days. Timing
for a fix and coordinated disclosure depends on severity and upstream
dependencies.

## Build and release controls

Pin workflow actions to full commit hashes and review each update against its
upstream repository. Dependabot waits seven days for routine updates. Security
updates remain eligible immediately.

Release jobs check that the event commit matches the tag and is reachable from
`origin/main`. Only the public release job uses the `pypi` environment. It
downloads the checked wheel from the same run and has no repository checkout.
The build job cannot mint publishing tokens. Docker images use the lowercased
repository path under GHCR to keep distinct repositories separate.

## Dependency audits

CI audits the locked default Python dependencies and a fresh installation of
the server requirements. It also audits all supported extras. The web checks cover
production packages and the complete build toolchain. A failed audit remains
visible even when the next dependency set is checked.

All install manifests that include [pypdf](https://github.com/advisories/GHSA-vxwm-8m4v-3m2w)
require at least 7.2.0. The web lockfile must resolve es-toolkit 1.53.1 or later,
parse5 8.1.1 or later and postcss-selector-parser 7.1.8 or later, including
nested copies. The regression tests in `tests/security/` check these floors.

### Pillow ImageMath (CVE-2026-137940)

As of 2026-12-26, the [Pillow advisory](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9)
lists no patched release. Both the application and document libraries use
Pillow 13.0.0. Integer division or modulo in ImageMath on untrusted pixel data
can terminate a worker. Keep user-controlled images out of ImageMath operations.

`python scripts/check_pillow_boundary.py` checks the application and CLI for
direct imports, attribute references and literal module lookups involving
`PIL.ImageMath` or `PIL._imagingmath`. This source check cannot cover computed
imports, arbitrary Python programs or code inside third-party dependencies.
Audit those separately. Keep the finding visible in `pip-audit` and upgrade
all supported install paths once a fixed release is available.

### Optional and development dependencies

GraphRAG is temporarily disabled because compatible releases still require
affected LiteLLM and orjson versions. Its compatibility extra is empty.
Existing indexes retain their original provider identity. Recreate existing
environments to remove previously installed packages.

Local LlamaIndex vector/hybrid retrieval and Docling parsing are temporarily
disabled, including installation extras and runtime entry points. The standard
lockfile no longer contains NLTK, Accelerate, LlamaIndex, or Docling. Keyword
retrieval remains available and existing knowledge-base data is preserved.
See [local engine availability](OPTIONAL_CAPABILITIES.md#local-engine-availability). Recreate
existing environments to remove previously installed optional packages.

### Starlette: patched dependency required

As of 2026-09-08, the supported server dependency set requires FastAPI
`>=0.141.1` and Starlette `>=1.3.1,<2.0.0`. The compatible FastAPI release no
longer imposes the old Starlette 0.52 ceiling. The five Starlette audit
exceptions have been removed; the following application-level controls remain
as defense in depth:

- `PYSEC-2026-161` and `PYSEC-2026-248`: Cognivoy's outermost ASGI middleware
  validates the raw path and Host header before Starlette reconstructs a URL.
  Security decisions and access metrics use `scope["path"]`, not
  `request.url.path`.
- `PYSEC-2026-249`: the same middleware rejects URL-encoded bodies over 1 MiB,
  including chunked bodies whose declared length is absent or false.
- `PYSEC-2026-2280`: Cognivoy registers FastAPI route functions and does not
  register Starlette `HTTPEndpoint` subclasses.
- `PYSEC-2026-2281`: Cognivoy does not mount Starlette `StaticFiles`; generated
  outputs are served by authenticated, path-validated API handlers.

The controls live in `cognivoy/api/security_middleware.py` and are covered by
`tests/api/test_request_security_middleware.py` and
`tests/api/test_starlette_advisory_mitigations.py`. Starlette's
[upstream form-parser advisory](https://github.com/Kludex/starlette/security/advisories/GHSA-82w8-qh3p-5jfq)
identifies 1.3.1 as the fixed version; the earlier URL, method-dispatch, and
Windows StaticFiles advisories are fixed by earlier 1.x releases.

### Model-free retrieval

The default installation and all supported extras exclude NLTK and banks.
The compatibility extra for LlamaIndex is empty. Keep existing environments
separate from clean installations when checking the lockfile. Older packages
can remain installed after an upgrade.

`tests/security/test_nltk_advisory_boundary.py` rejects direct NLTK imports
and literal NLTK plugin targets in the application and CLI.

The local `rag-lightrag` extra remains disabled because its RAG-Anything/MinerU
dependency chain requires vulnerable Transformers and Gradio versions. Use the
isolated `lightrag-server` integration until the upstream chain accepts patched
releases.
