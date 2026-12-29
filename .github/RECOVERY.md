# davidhjalmarlindberg.com recovery

From a new machine with Git and repository access, use a fresh directory.

    git clone https://github.com/davidhjlindbergab/davidhjalmarlindberg.com.git
    cd davidhjalmarlindberg.com
    bash .github/verify.sh

Use Node 24. Check the static entry point, JavaScript and release feeds. Preview locally with python3 -m http.server 8000 --bind 127.0.0.1 and inspect navigation and download links. Keep CNAME, DNS settings, Pages configuration and the original release archives available. Copy externally hosted downloads separately. Check the target domain before approving publication.

## Release and rollback

Record the verified commit and archive checksums. Review CI on the target OS before approving a release. Retain the previous artifact and a dated backup of mutable data. Rehearse restoring a known good tag in a separate checkout. Use a reviewed revert for code changes. Check schema compatibility before rolling back services. Never overwrite live data during a drill.
