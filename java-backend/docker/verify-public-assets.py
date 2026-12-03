"""Read-only check of the actual HTTP resources shipped in the demo container."""
from collections import deque
from html.parser import HTMLParser
import re
import sys
import urllib.parse
import urllib.request


class PageAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.references = []

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        if tag == 'script' and attributes.get('src'):
            self.references.append(attributes['src'])
        if tag == 'link' and 'stylesheet' in attributes.get('rel', '').split():
            self.references.append(attributes['href'])


def verify(base):
    origin = urllib.parse.urlsplit(base)
    assert origin.scheme == 'http' and origin.hostname in ('127.0.0.1', 'localhost'), \
        'Use the local disposable container, not production.'
    base = base.rstrip('/')
    pending = deque((path, None) for path in (
        '/customer/index.html', '/customer/homestays.html', '/customer/unit-detail.html',
        # These libraries are loaded on demand, rather than through static ES imports.
        '/assets/js/vendor/gsap.min.js', '/assets/js/vendor/ScrollTrigger.min.js',
        '/assets/fonts/BeVietnamPro-OFL.txt', '/assets/fonts/Lora-OFL.txt',
        '/assets/js/vendor/NOTICE.txt',
    ))
    checked = set()
    counts = {'html': 0, 'css': 0, 'js': 0, 'woff2': 0, 'txt': 0}

    def enqueue(reference, parent):
        url = urllib.parse.urlsplit(urllib.parse.urljoin(base + parent, reference))
        if (url.scheme, url.netloc) != (origin.scheme, origin.netloc):
            return  # External resources and data URLs are outside this container check.
        assert url.path.startswith(('/assets/', '/customer/')), url.path
        pending.append((url.path, parent))

    while pending:
        path, parent = pending.popleft()
        if path in checked:
            continue
        checked.add(path)
        with urllib.request.urlopen(base + path, timeout=10) as response:
            assert response.status == 200, (path, response.status, parent)
            payload = response.read()
            content_type = response.headers.get_content_type()
        assert payload, ('empty resource', path)
        extension = path.rsplit('.', 1)[-1]
        counts[extension] = counts.get(extension, 0) + 1
        if extension in ('woff', 'woff2'):
            assert payload[:4] == (b'wOF2' if extension == 'woff2' else b'wOFF'), path
            continue
        if extension not in ('html', 'css', 'js', 'txt'):
            continue
        source = payload.decode('utf-8')
        if extension == 'html':
            assert content_type == 'text/html' and 'YangHomestay' in source, path
            parser = PageAssets()
            parser.feed(source)
            for reference in parser.references:
                enqueue(reference, path)
        elif extension == 'css':
            assert content_type == 'text/css' and '{' in source, path
            for reference in re.findall(r'url\(\s*[\'"]?([^\'"\s)]+)', source):
                enqueue(reference, path)
        elif extension == 'js':
            assert content_type in ('text/javascript', 'application/javascript'), (path, content_type)
            # Static relative imports in the small native animation/component modules.
            for reference in re.findall(
                    r'(?:\bfrom\s*|\bimport\s*)[\'"](\.{1,2}/[^\'"\n]+)[\'"]', source):
                enqueue(reference, path)
        elif path.endswith('OFL.txt'):
            assert 'SIL OPEN FONT LICENSE' in source, path
        else:
            assert 'GreenSock' in source and 'https://gsap.com/standard-license' in source, path

    for kind in ('html', 'css', 'js', 'woff2', 'txt'):
        assert counts[kind] > 0, ('missing asset category', kind)
    assert '/assets/css/immersive.css' in checked
    assert '/assets/js/animations/core.js' in checked
    print(f'PASS: {len(checked)} public resources, HTML-linked styles/scripts, '
          f'ES modules, CSS fonts and original license notices: {counts}')


if __name__ == '__main__':
    verify(sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:18080')
