"""Build the local owner-review ZIP from a production build and explicit runtime files."""
from hashlib import sha256
from pathlib import Path
import re
from zipfile import ZipFile, ZIP_DEFLATED


ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / 'backend/.venv/p7-release'
TARGET = ROOT / 'release/SPA-P7-review.zip'


def collect():
    files = {}

    def add(path, source=None):
        location = (source or ROOT / path).resolve(strict=True)
        if not location.is_relative_to(ROOT) or not location.is_file():
            raise ValueError(path)
        files[path] = location.read_bytes()

    for name in ['manage.py', 'requirements.txt']:
        add('backend/' + name)
    for name in ['__init__', 'asgi', 'settings', 'urls', 'wsgi']:
        add(f'backend/config/{name}.py')
    for name in ['__init__', 'admin', 'apps', 'models', 'serializers', 'signatories',
                 'print_assets', 'signature_images', 'actions', 'director', 'subject_files', 'teams', 'overlaps', 'review', 'urls', 'views']:
        add(f'backend/core/{name}.py')
    for migration in sorted((ROOT / 'backend/core/migrations').glob('*.py')):
        add('backend/core/migrations/' + migration.name)
    add('backend/core/program-print.css')
    add('backend/core/program-fit.js')
    add('backend/core/templates/core/teacher_schedule.html')
    # Only runtime artwork and code. Uploaded signatures and school data stay out of the ZIP.
    for name in ('ctu_logo.png', 'bagong_pilipinas.png', 'report_footer.png',
                 'ctu_seal.jpg', 'bagong_pilipinas.webp', 'ctu_footer.png'):
        add('backend/pdf_assets/' + name)
    for extension in ('html', 'css', 'js'):
        add('backend/core/program-by-section.' + extension)

    add('frontend/index.html', BUILD / 'index.html')
    refs = re.findall(r'(?:href|src)="/([^"]+)"', files['frontend/index.html'].decode())
    if not all(any(r.endswith(suffix) for r in refs) for suffix in ('.js', '.css')):
        raise ValueError('Missing production build references')
    for ref in refs:
        if not re.fullmatch(r'(?:assets/[\w.-]+\.(?:js|css)|favicon\.svg)', ref):
            raise ValueError(ref)
        add('frontend/' + ref, BUILD / ref)
    guides = ROOT / 'docs/release'
    add('README.md', guides / 'README.md')
    files['README.md'] = files['README.md'].replace(b'](', b'](docs/')
    add('backend/.env.example', guides / 'backend.env.example')
    for title in ('Installation', 'Operations', 'User_Guide', 'Acceptance',
                  'SRS', 'ERD', 'UI_UX', 'PDF_Output'):
        add('docs/' + title + '.md', guides / (title + '.md'))
    return files


def main():
    files = collect()
    TARGET.parent.mkdir(exist_ok=True)
    manifest = ''.join(f'{sha256(data).hexdigest()}  {path}\n' for path, data in sorted(files.items()))
    files['MANIFEST.sha256'] = manifest.encode()
    with ZipFile(TARGET, 'w', compression=ZIP_DEFLATED) as archive:
        for path, data in sorted(files.items()):
            archive.writestr('SPA/' + path, data)
    with ZipFile(TARGET) as archive:
        if archive.testzip() or set(archive.namelist()) != {'SPA/' + name for name in files}:
            raise ValueError('ZIP verification failed')
        for path, data in files.items():
            if archive.read('SPA/' + path) != data:
                raise ValueError(path)
    digest = sha256(TARGET.read_bytes()).hexdigest()
    TARGET.with_suffix('.sha256').write_text(f'{digest}  {TARGET.name}\n', encoding='ascii')
    print(TARGET.name, len(files), 'files', TARGET.stat().st_size, 'bytes', digest)


if __name__ == '__main__':
    main()
