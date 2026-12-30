"""Local artwork embedded in the print HTML and the authorized document digest."""
import base64
from pathlib import Path


def asset_uri(filename):
    asset = Path(__file__).resolve().parent.parent / 'pdf_assets' / filename.lower()
    if not asset.exists():
        return ''
    data = asset.read_bytes()
    encoded = base64.b64encode(data).decode('ascii')
    if data[:4] == b'\x89PNG':
        mime = 'image/png'
    elif data[:3] == b'\xff\xd8\xff':
        mime = 'image/jpeg'
    elif data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        mime = 'image/webp'
    else:
        mime = 'application/octet-stream'
    return f'data:{mime};base64,{encoded}'


def print_assets(*, original=False):
    # Earlier authorizations must match their original bytes, including file types.
    return {
        'ctu': asset_uri('ctu_logo.png' if original else 'ctu_seal.jpg'),
        'bagong': asset_uri('bagong_pilipinas.png' if original else 'bagong_pilipinas.webp'),
        'footer': asset_uri('report_footer.png' if original else 'ctu_footer.png'),
    }
